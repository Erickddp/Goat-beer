import "server-only";
/**
 * Avisos de pedido. Canales opcionales (se usan los que tengan variables configuradas):
 * - n8n: POST JSON firmado (HMAC-SHA256 en `X-Goat-Signature`) a N8N_ORDERS_WEBHOOK_URL.
 *   Desde n8n se manda el WhatsApp al negocio y al cliente, se llena una hoja, etc.
 * - Correo con Resend: aviso al negocio (ORDERS_EMAIL_TO) y confirmación al cliente si dejó correo.
 *
 * Si no hay ningún canal configurado, solo se registra en consola.
 * Fallas no rompen el checkout ni el webhook: el cron reintenta los pedidos sin `notified_at`.
 */
import { createHmac } from "node:crypto";
import { config, siteUrl } from "../config.ts";
import { site } from "../../content/site.ts";
import { getOrderById, markNotified, type OrderWithItems } from "../orders/repo.ts";
import { STATUS_LABEL_ES, type OrderStatus } from "../orders/status.ts";

export type OrderEvent = "order.created" | "order.paid" | "order.status_changed";

export interface OrderNotification {
  event: OrderEvent;
  sentAt: string;
  order: {
    id: string;
    token: string;
    url: string;
    status: OrderStatus;
    statusLabel: string;
    paymentProvider: string | null;
    paymentId: string | null;
    needsReview: boolean;
    totals: { subtotal: number; shipping: number; total: number; currency: string };
    customer: { name: string; phone: string; email: string | null; whatsappUrl: string };
    address: OrderWithItems["address"];
    zoneId: string | null;
    notes: string | null;
    items: { productId: string; name: string; quantity: number; unitPrice: number }[];
    createdAt: string;
  };
}

const mxn = (cents: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);

export function buildPayload(event: OrderEvent, o: OrderWithItems): OrderNotification {
  return {
    event,
    sentAt: new Date().toISOString(),
    order: {
      id: o.id,
      token: o.public_token,
      url: `${siteUrl()}/pedido/${o.public_token}`,
      status: o.status,
      statusLabel: STATUS_LABEL_ES[o.status],
      paymentProvider: o.payment_provider,
      paymentId: o.payment_id,
      needsReview: o.needs_review,
      totals: {
        subtotal: o.subtotal_cents / 100,
        shipping: o.shipping_cents / 100,
        total: o.total_cents / 100,
        currency: o.currency,
      },
      customer: {
        name: o.customer_name,
        phone: o.customer_phone,
        email: o.customer_email,
        whatsappUrl: `https://wa.me/${o.customer_phone}`,
      },
      address: o.address,
      zoneId: o.zone_id,
      notes: o.notes,
      items: o.items.map((i) => ({
        productId: i.product_id,
        name: i.product_name,
        quantity: i.quantity,
        unitPrice: i.unit_price_cents / 100,
      })),
      createdAt: new Date(o.created_at).toISOString(),
    },
  };
}

/** Número corto para hablar del pedido por WhatsApp/teléfono (no sirve para consultarlo). */
export const shortOrderNumber = (id: string) => id.replace(/-/g, "").slice(0, 6).toUpperCase();

async function sendN8n(payload: OrderNotification): Promise<boolean | null> {
  const url = config.n8nOrdersWebhookUrl();
  if (!url) return null;
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const secret = config.n8nWebhookSecret();
  if (secret) headers["X-Goat-Signature"] = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  const res = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`n8n respondió ${res.status}`);
  return true;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function itemsHtml(o: OrderWithItems) {
  const rows = o.items
    .map((i) => `<tr><td>${i.quantity} × ${esc(i.product_name)}</td><td align="right">${mxn(i.unit_price_cents * i.quantity)}</td></tr>`)
    .join("");
  return `<table cellpadding="4" style="border-collapse:collapse;width:100%;max-width:480px">${rows}
    <tr><td>Envío</td><td align="right">${mxn(o.shipping_cents)}</td></tr>
    <tr><td><b>Total</b></td><td align="right"><b>${mxn(o.total_cents)}</b></td></tr></table>`;
}

async function resend(to: string[], subject: string, html: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.resendApiKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.emailFrom(), to, subject, html }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Resend respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function sendEmails(event: OrderEvent, o: OrderWithItems): Promise<boolean | null> {
  if (!config.resendApiKey() || !config.emailFrom()) return null;
  const num = shortOrderNumber(o.id);
  const url = `${siteUrl()}/pedido/${o.public_token}`;
  const a = o.address;
  let sent = false;

  const team = config.ordersEmailTo();
  if (team.length > 0 && event !== "order.status_changed") {
    const title = event === "order.paid" ? `Pedido pagado #${num}` : `Pedido nuevo por WhatsApp #${num}`;
    await resend(
      team,
      `${o.needs_review ? "⚠️ " : ""}${title} · ${mxn(o.total_cents)}`,
      `<h2>${title}</h2>
       ${o.needs_review ? "<p><b>⚠️ Revisar: ver historial del pedido.</b></p>" : ""}
       <p><b>${esc(o.customer_name)}</b> · <a href="https://wa.me/${o.customer_phone}">+${o.customer_phone}</a>${o.customer_email ? ` · ${esc(o.customer_email)}` : ""}</p>
       <p>${esc(a.street)}, ${esc(a.neighborhood)}, CP ${esc(a.postalCode)}${a.references ? `<br>Ref.: ${esc(a.references)}` : ""}</p>
       ${o.notes ? `<p>Notas: ${esc(o.notes)}</p>` : ""}
       ${itemsHtml(o)}
       <p>Pago: ${esc(o.payment_provider ?? "")} ${o.payment_id ? esc(o.payment_id) : ""} · Estado: ${STATUS_LABEL_ES[o.status]}</p>
       <p>Recuerda pedir identificación al entregar. Prohibida la venta a menores de edad.</p>`,
    );
    sent = true;
  }

  if (o.customer_email) {
    const subject =
      event === "order.paid"
        ? `¡Pago recibido! Tu pedido #${num} de ${site.brand}`
        : event === "order.created"
          ? `Recibimos tu pedido #${num} de ${site.brand}`
          : `Tu pedido #${num}: ${STATUS_LABEL_ES[o.status]}`;
    await resend(
      [o.customer_email],
      subject,
      `<h2>${esc(subject)}</h2>
       <p>Hola, ${esc(o.customer_name.split(" ")[0])}. ${
         event === "order.created"
           ? "Te escribimos por WhatsApp para acordar el pago y la entrega."
           : event === "order.paid"
             ? "La cabra ya está preparando tu pedido."
             : `Tu pedido ahora está: <b>${STATUS_LABEL_ES[o.status]}</b>.`
       }</p>
       ${itemsHtml(o)}
       <p><a href="${url}">Ver mi pedido</a></p>
       <p style="color:#777;font-size:12px">Al entregar pediremos una identificación oficial. ${site.legal.responsibleDrinking} ${site.legal.underageNotice}</p>`,
    );
    sent = true;
  }
  return sent;
}

/**
 * Manda el aviso por los canales configurados. Para `order.created`/`order.paid` marca `notified_at`
 * si al menos un canal salió bien (o si no hay canales). Nunca lanza.
 */
export async function notifyOrder(orderId: string, event: OrderEvent): Promise<boolean> {
  try {
    const order = await getOrderById(orderId);
    if (!order) return false;
    const payload = buildPayload(event, order);

    const results = await Promise.allSettled([sendN8n(payload), sendEmails(event, order)]);
    const errors = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    const delivered = results.some((r) => r.status === "fulfilled" && r.value === true);
    const configured = results.some((r) => r.status === "rejected" || (r.status === "fulfilled" && r.value !== null));

    for (const e of errors) console.error(`[notify] ${event} ${orderId}:`, e.reason);
    if (!configured) console.info(`[notify] ${event} #${shortOrderNumber(orderId)} (sin canales configurados)`);

    const ok = delivered || !configured;
    if (ok && event !== "order.status_changed") await markNotified(orderId);
    return ok;
  } catch (err) {
    console.error(`[notify] ${event} ${orderId}:`, err);
    return false;
  }
}

export async function getNotificationPreview(orderId: string) {
  const o = await getOrderById(orderId);
  return o ? buildPayload("order.paid", o) : null;
}
