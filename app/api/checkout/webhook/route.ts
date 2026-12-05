import { readJson } from "@/lib/security";
import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { hasDatabase } from "@/lib/db";
import { config } from "@/lib/config";
import { verifyMpSignature } from "@/lib/payments/mp-signature";
import { getPayment, MercadoPagoError } from "@/lib/payments/mercadopago";
import { applyMercadoPagoPayment } from "@/lib/orders/repo";
import { notifyOrder } from "@/lib/notify";
import { reportError } from "@/lib/observability/report";

/**
 * POST /api/checkout/webhook — notificaciones de Mercado Pago.
 * Registrar en Mercado Pago (Tus integraciones → Webhooks) la URL
 *   https://<dominio>/api/checkout/webhook   con el evento "Pagos",
 * y copiar la "clave secreta" a MP_WEBHOOK_SECRET.
 *
 * 1. Verifica la firma `x-signature` (si hay clave configurada).
 * 2. Consulta el pago real a la API: el cuerpo recibido solo dice "algo cambió".
 * 3. Aplica el estado de forma idempotente (repetidos y fuera de orden no duplican nada).
 * Responde 200 rápido; 5xx solo si hay que pedir a Mercado Pago que reintente.
 */
export async function POST(request: Request) {
  if (!hasDatabase()) return NextResponse.json({ ok: false, reason: "sin base de datos" }, { status: 503 });

  const url = new URL(request.url);
  let body: { type?: string; action?: string; data?: { id?: string | number } } = {};
  // IPN antiguo: todo viene en la query y el cuerpo puede no ser JSON.
  const read = await readJson(request);
  if (!read.ok && read.status === 413) return NextResponse.json({ ok: false }, { status: 413 });
  if (read.ok && typeof read.body === "object" && read.body !== null) body = read.body as typeof body;

  const type = body.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
  const dataId = String(url.searchParams.get("data.id") ?? body.data?.id ?? url.searchParams.get("id") ?? "");
  if (type !== "payment" || !dataId) return NextResponse.json({ ok: true, ignored: type ?? "sin tipo" });

  const secret = config.mpWebhookSecret();
  if (secret) {
    const valid = verifyMpSignature({
      xSignature: request.headers.get("x-signature"),
      xRequestId: request.headers.get("x-request-id"),
      dataId: url.searchParams.get("data.id") ?? dataId,
      secret,
    });
    if (!valid) {
      console.warn("[webhook] firma inválida", { dataId });
      return NextResponse.json({ ok: false, reason: "firma inválida" }, { status: 401 });
    }
  } else if (process.env.VERCEL_ENV === "production") {
    // En producción no se aceptan avisos sin firma: cualquiera podría forzar consultas a la API de Mercado Pago.
    // Los pagos no se pierden: la página del pedido y el cron los vuelven a consultar.
    await reportError({ source: "server", scope: "webhook-config", error: new Error("MP_WEBHOOK_SECRET no configurada: avisos de Mercado Pago rechazados. Configúrala en Vercel."), path: "/api/checkout/webhook" });
    return NextResponse.json({ ok: false, reason: "firma no configurada" }, { status: 401 });
  } else if (process.env.NODE_ENV === "production") {
    console.warn("[webhook] MP_WEBHOOK_SECRET no configurada: no se verifica la firma (el pago sí se consulta a la API).");
  }

  try {
    const payment = await getPayment(dataId);
    const result = await applyMercadoPagoPayment(payment, "webhook");
    if (result.becamePaid && result.orderId) {
      const id = result.orderId;
      after(() => notifyOrder(id, "order.paid"));
    }
    if (result.orderId) after(() => checkStockAlerts());
    return NextResponse.json({ ok: true, order: result.orderId, status: result.status, note: result.note });
  } catch (err) {
    // Pago que no existe para estas credenciales (p. ej. notificación de prueba del panel): no reintentar.
    if (err instanceof MercadoPagoError && (err.status === 404 || err.status === 400)) {
      return NextResponse.json({ ok: true, ignored: "pago no encontrado" });
    }
    await reportError({ source: "server", scope: "webhook", error: err, path: "/api/checkout/webhook" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
