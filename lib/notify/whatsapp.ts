import "server-only";
/**
 * WhatsApp Business Cloud API (Meta): confirmación al comprador en cuanto paga y en cada cambio de estado.
 * Listo para cuando el cliente active su número. Sin variables, no hace nada.
 *
 *   WHATSAPP_TOKEN            token permanente del usuario del sistema (Meta Business)
 *   WHATSAPP_PHONE_NUMBER_ID  id del número del negocio
 *   WHATSAPP_API_VERSION      opcional (por defecto v21.0)
 *   WHATSAPP_TEMPLATE_LANG    opcional (por defecto es_MX)
 *   WHATSAPP_TEMPLATE_LANG_EN opcional (por defecto en_US): pedidos hechos en /en. Misma plantilla, traducida en Meta.
 *
 * Los mensajes que inicia el negocio requieren PLANTILLAS aprobadas por Meta. Crear estas tres
 * (categoría "Utilidad") con el texto de docs/plan/automatizacion-ventas.md:
 *   goat_pedido_recibido  {{1}} nombre, {{2}} número, {{3}} total, {{4}} enlace
 *   goat_pago_confirmado  {{1}} nombre, {{2}} total, {{3}} número, {{4}} enlace
 *   goat_pedido_estado    {{1}} número, {{2}} estado, {{3}} enlace
 *
 * Aviso AL NEGOCIO (sustituye a Telegram si el dueño prefiere WhatsApp), con WHATSAPP_BUSINESS_TO:
 *   goat_aviso_pedido     {{1}} tipo (Pedido nuevo / Pedido PAGADO), {{2}} número, {{3}} cliente y teléfono,
 *                         {{4}} productos, {{5}} total y pago, {{6}} entrega, {{7}} enlace al panel
 *   goat_reporte          {{1}} título, {{2}} resumen en una línea, {{3}} enlace al panel
 *                         (resumen diario, reporte semanal, inventario, reseñas, errores y respaldos)
 */
import { config } from "../config.ts";
import { deliveryLinePlain, mxn, statusName, type MessageOrder } from "./messages.ts";

type Event = "order.created" | "order.paid" | "order.status_changed";

export function templateFor(event: Event, o: MessageOrder): { name: string; params: string[] } {
  switch (event) {
    case "order.created":
      return { name: "goat_pedido_recibido", params: [o.firstName, o.number, mxn(o.totalCents, o.locale), o.trackingUrl] };
    case "order.paid":
      return { name: "goat_pago_confirmado", params: [o.firstName, mxn(o.totalCents, o.locale), o.number, o.trackingUrl] };
    case "order.status_changed":
      return { name: "goat_pedido_estado", params: [o.number, statusName(o.status, o.fulfillment, o.locale), o.trackingUrl] };
  }
}

/** Estados que sí vale la pena avisar al comprador por WhatsApp (no se le spamea con cada cambio interno). */
const NOTIFY_STATUSES = new Set(["shipped", "delivered", "cancelled", "refunded"]);

export async function sendCustomerWhatsApp(event: Event, o: MessageOrder): Promise<boolean | null> {
  const token = config.whatsappToken();
  const phoneId = config.whatsappPhoneNumberId();
  if (!token || !phoneId) return null;
  if (event === "order.status_changed" && !NOTIFY_STATUSES.has(o.status)) return null;

  const t = templateFor(event, o);
  const res = await fetch(`${process.env.WHATSAPP_API_URL ?? "https://graph.facebook.com"}/${config.whatsappApiVersion()}/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: o.phone,
      type: "template",
      template: {
        name: t.name,
        language: { code: o.locale === "en" ? config.whatsappTemplateLangEn() : config.whatsappTemplateLang() },
        components: [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }],
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return true;
}

/**
 * Los parámetros de plantilla no aceptan saltos de línea, tabuladores ni más de 4 espacios seguidos,
 * y Meta corta en 1024 caracteres. Se limpian aquí para que un pedido raro no tumbe el aviso.
 */
export const templateParam = (s: string, max = 300) => {
  const t = s.replace(/[\r\n\t]+/g, " · ").replace(/ {2,}/g, " ").trim();
  return (t.length > max ? `${t.slice(0, max - 1)}…` : t) || "—";
};

/** Plantilla del aviso al negocio. Solo pedido nuevo y pagado: los cambios de estado los hace el propio negocio. */
export function businessTemplate(event: "order.created" | "order.paid", o: MessageOrder, adminUrl: string) {
  const pay = o.paymentProvider === "mercadopago" ? "Mercado Pago" : o.paymentProvider === "manual" ? "por acordar (transferencia o contra entrega)" : "—";
  const items = o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
  return {
    name: "goat_aviso_pedido",
    params: [
      event === "order.paid" ? "Pedido PAGADO" : "Pedido nuevo",
      o.number,
      `${o.fullName} (+${o.phone})`,
      items,
      `${mxn(o.totalCents)} · ${pay}${o.needsReview ? " · REVISAR antes de entregar" : ""}`,
      `${deliveryLinePlain(o)}${o.address.references ? ` (Ref.: ${o.address.references})` : ""}${o.notes ? ` · Notas: ${o.notes}` : ""}`,
      adminUrl,
    ].map((p) => templateParam(p)),
  };
}

/** Aviso al WhatsApp del negocio. Sin WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_BUSINESS_TO, no hace nada. */
export async function sendBusinessWhatsApp(event: Event, o: MessageOrder, adminUrl: string): Promise<boolean | null> {
  const token = config.whatsappToken();
  const phoneId = config.whatsappPhoneNumberId();
  const to = config.whatsappBusinessTo();
  if (!token || !phoneId || to.length === 0 || event === "order.status_changed") return null;

  const t = businessTemplate(event, o, adminUrl);
  const url = `${process.env.WHATSAPP_API_URL ?? "https://graph.facebook.com"}/${config.whatsappApiVersion()}/${phoneId}/messages`;
  for (const number of to) {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: number,
        type: "template",
        template: {
          name: t.name,
          language: { code: config.whatsappTemplateLang() },
          components: [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }],
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`WhatsApp negocio ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return true;
}

// ------------------------------------------------------------- reportes y texto libre al negocio

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

/** Texto HTML de Telegram → formato de WhatsApp (*negritas*), sin etiquetas. */
export const htmlToWhatsApp = (html: string) =>
  html
    .replace(/<\/?b>/g, "*")
    .replace(/<a [^>]*>(.*?)<\/a>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m);

const PANEL_LINE = /^(Panel|Reponer en el panel|Publicar u ocultar en el panel|Revisar en el panel)\b.*$/i;

/** Parte un aviso de texto (el mismo que va a Telegram) en los 3 parámetros de `goat_reporte`. */
export function reportTemplate(html: string, fallbackUrl: string) {
  const lines = htmlToWhatsApp(html)
    .split("\n")
    .map((l) => l.replace(/\*/g, "").trim())
    .filter(Boolean);
  const url = /(https?:\/\/\S+)/.exec(lines.find((l) => PANEL_LINE.test(l)) ?? "")?.[1] ?? fallbackUrl;
  const [title = "Aviso", ...rest] = lines.filter((l) => !PANEL_LINE.test(l));
  return {
    name: "goat_reporte",
    params: [templateParam(title, 120), templateParam(rest.join(" · ") || "Sin novedades.", 700), templateParam(url)],
  };
}

async function postMessage(body: Record<string, unknown>) {
  const token = config.whatsappToken()!;
  const url = `${process.env.WHATSAPP_API_URL ?? "https://graph.facebook.com"}/${config.whatsappApiVersion()}/${config.whatsappPhoneNumberId()}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

const businessReady = () => Boolean(config.whatsappToken() && config.whatsappPhoneNumberId() && config.whatsappBusinessTo().length > 0);

/** Resumen, reporte o alerta al WhatsApp del negocio con la plantilla `goat_reporte`. `null` si no está configurado. */
export async function sendBusinessWhatsAppReport(html: string, fallbackUrl: string): Promise<boolean | null> {
  if (!businessReady()) return null;
  const t = reportTemplate(html, fallbackUrl);
  for (const to of config.whatsappBusinessTo()) {
    await postMessage({
      to,
      type: "template",
      template: {
        name: t.name,
        language: { code: config.whatsappTemplateLang() },
        components: [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }],
      },
    });
  }
  return true;
}

/**
 * Texto libre (respuesta a un comando del dueño). WhatsApp solo lo deja pasar si esa persona
 * escribió en las últimas 24 h, que es justo el caso: contesta a su mensaje.
 */
export async function sendWhatsAppText(to: string, text: string): Promise<void> {
  if (!config.whatsappToken() || !config.whatsappPhoneNumberId()) return;
  await postMessage({ to, type: "text", text: { body: text.slice(0, 4000), preview_url: false } });
}
