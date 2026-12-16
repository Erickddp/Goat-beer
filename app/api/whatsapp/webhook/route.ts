import { NextResponse, after } from "next/server";
import { createHmac } from "node:crypto";
import { hasDatabase } from "@/lib/db";
import { config, siteUrl } from "@/lib/config";
import { safeEqual } from "@/lib/security";
import { opsDigest } from "@/lib/orders/repo";
import { weeklyReport } from "@/lib/reports/weekly";
import { dailyDigestText, stockAlertText, weeklyReportText } from "@/lib/notify/messages";
import { htmlToWhatsApp, sendWhatsAppText } from "@/lib/notify/whatsapp";
import { HELP_TEXT, parseCommand, samePhone } from "@/lib/notify/whatsapp-commands";
import { reportError } from "@/lib/observability/report";

/**
 * Webhook de la WhatsApp Cloud API (Meta).
 * GET: verificación al registrar la URL en Meta (WHATSAPP_VERIFY_TOKEN).
 * POST: mensajes entrantes, firmados con la clave secreta de la app (WHATSAPP_APP_SECRET).
 *
 * Solo atiende al dueño (WHATSAPP_BUSINESS_TO): "hoy", "semana", "inventario". La respuesta es texto libre,
 * que WhatsApp permite porque el dueño acaba de escribir (y no se cobra). A los demás no se les contesta por ahora.
 */
export function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const token = config.whatsappVerifyToken();
  if (p.get("hub.mode") === "subscribe" && token && safeEqual(p.get("hub.verify_token") ?? "", token)) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("No autorizado.", { status: 403 });
}

interface IncomingMessage {
  from: string;
  type: string;
  text?: { body?: string };
}
interface WebhookBody {
  entry?: { changes?: { value?: { messages?: IncomingMessage[] } }[] }[];
}

const MAX_BODY = 262_144;

export async function POST(request: Request) {
  const secret = config.whatsappAppSecret();
  if (!secret) return NextResponse.json({ ok: false }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return NextResponse.json({ ok: false }, { status: 413 });

  const raw = await request.text();
  const expected = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  if (!safeEqual(request.headers.get("x-hub-signature-256") ?? "", expected)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(raw) as WebhookBody;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const owners = config.whatsappBusinessTo();
  const messages = (body.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.messages ?? []));
  for (const m of messages) {
    if (!owners.some((o) => samePhone(o, m.from)) || m.type !== "text" || !m.text?.body) continue;
    const text = m.text.body;
    // Meta reintenta si no contestamos rápido: se responde 200 y el trabajo sigue después.
    after(() => answer(m.from, text));
  }
  return NextResponse.json({ ok: true });
}

async function answer(to: string, text: string) {
  try {
    const reply = await buildReply(text);
    await sendWhatsAppText(to, reply);
  } catch (err) {
    await reportError({ source: "job", scope: "whatsapp-webhook", error: err });
    await sendWhatsAppText(to, "No pude sacar ese dato ahorita. Revísalo en el panel: " + `${siteUrl()}/admin`).catch(() => {});
  }
}

async function buildReply(text: string): Promise<string> {
  const cmd = parseCommand(text);
  if (cmd === "ayuda") return HELP_TEXT;
  if (!hasDatabase()) return "La tienda todavía no tiene base de datos conectada.";
  const adminUrl = `${siteUrl()}/admin`;

  if (cmd === "semana") return htmlToWhatsApp(weeklyReportText(await weeklyReport(), adminUrl));

  const d = await opsDigest(12);
  if (cmd === "inventario") {
    if (d.lowStock.length === 0) return "📦 Todo el inventario está bien. Nada por reponer.";
    return htmlToWhatsApp(stockAlertText(d.lowStock.map((l) => ({ ...l, products: [] })), adminUrl));
  }
  const digest = dailyDigestText({
    ...d,
    stuck: d.stuck.map((s) => ({
      number: s.id.replace(/-/g, "").slice(0, 6).toUpperCase(),
      name: s.customer_name,
      hours: Math.floor((Date.now() - new Date(s.paid_at).getTime()) / 3_600_000),
    })),
    adminUrl,
  });
  return digest ? htmlToWhatsApp(digest) : "💤 Sin ventas en las últimas 24 h y nada pendiente por entregar.";
}
