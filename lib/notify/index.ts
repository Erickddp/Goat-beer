import "server-only";
/**
 * Avisos de pedido. Canales opcionales (se usan los que tengan variables configuradas):
 * - Telegram: aviso instantáneo al negocio con botones para cambiar el estado (lib/notify/telegram.ts).
 * - WhatsApp Cloud API: confirmación al comprador con plantillas aprobadas, y aviso al WhatsApp del
 *   negocio (WHATSAPP_BUSINESS_TO) de cada pedido nuevo o pagado, directo desde el sitio (lib/notify/whatsapp.ts).
 * - n8n: POST JSON firmado (HMAC-SHA256 en `X-Goat-Signature`) a N8N_ORDERS_WEBHOOK_URL.
 *   Desde n8n se manda el WhatsApp al negocio y al cliente, se llena una hoja, etc.
 * - Correo con Resend: aviso al negocio (ORDERS_EMAIL_TO) y confirmación al cliente si dejó correo.
 *
 * Si no hay ningún canal configurado, solo se registra en consola.
 * Fallas no rompen el checkout ni el webhook: el cron reintenta los pedidos sin `notified_at`.
 */
import { pathFor } from "@/lib/i18n/config";
import { createHmac } from "node:crypto";
import { config, siteUrl } from "../config.ts";
import { site } from "../../content/site.ts";
import { getOrderById, markNotified, type OrderWithItems } from "../orders/repo.ts";
import { STATUS_LABEL_ES, type OrderStatus } from "../orders/status.ts";
import { backupFailedText, customerText, errorAlertText, reviewText, statusName, stockAlertText, weeklyReportText, type MessageOrder, type StockAlertLine } from "./messages.ts";
import { sendBusinessTelegram, sendBusinessText } from "./telegram.ts";
import { sendBusinessWhatsApp, sendBusinessWhatsAppReport, sendCustomerWhatsApp } from "./whatsapp.ts";
import { reportError } from "../observability/report.ts";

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
    fulfillment: "delivery" | "pickup";
    couponCode: string | null;
    totals: { subtotal: number; discount: number; shipping: number; total: number; currency: string };
    customer: { name: string; phone: string; email: string | null; whatsappUrl: string };
    /** Mensaje listo para mandarle al comprador (p. ej. desde un nodo de WhatsApp en n8n). */
    customerMessage: string;
    address: OrderWithItems["address"];
    zoneId: string | null;
    notes: string | null;
    items: { productId: string; name: string; quantity: number; unitPrice: number }[];
    createdAt: string;
  };
}

const mxn = (cents: number, locale: "es" | "en" = "es") =>
  new Intl.NumberFormat(locale === "en" ? "en-US" : "es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);

export function buildPayload(event: OrderEvent, o: OrderWithItems): OrderNotification {
  return {
    event,
    sentAt: new Date().toISOString(),
    order: {
      id: o.id,
      token: o.public_token,
      url: orderUrl(o),
      status: o.status,
      statusLabel: STATUS_LABEL_ES[o.status],
      paymentProvider: o.payment_provider,
      paymentId: o.payment_id,
      needsReview: o.needs_review,
      fulfillment: o.fulfillment,
      couponCode: o.coupon_code,
      totals: {
        subtotal: o.subtotal_cents / 100,
        discount: o.discount_cents / 100,
        shipping: o.shipping_cents / 100,
        total: o.total_cents / 100,
        currency: o.currency,
      },
      customer: {
        name: o.customer_name,
        phone: o.customer_phone,
        email: o.customer_email,
        whatsappUrl: `https://wa.me/${o.customer_phone}?text=${encodeURIComponent(customerText(toMessageOrder(o), event))}`,
      },
      customerMessage: customerText(toMessageOrder(o), event),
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

/** Página del pedido en el idioma en que se compró. */
const orderUrl = (o: Pick<OrderWithItems, "public_token" | "locale">) => `${siteUrl()}${pathFor(o.locale === "en" ? "en" : "es", "order", o.public_token)}`;

export function toMessageOrder(o: OrderWithItems): MessageOrder {
  return {
    number: shortOrderNumber(o.id),
    status: o.status,
    firstName: o.customer_name.split(" ")[0] ?? o.customer_name,
    fullName: o.customer_name,
    phone: o.customer_phone,
    email: o.customer_email,
    totalCents: o.total_cents,
    shippingCents: o.shipping_cents,
    discountCents: o.discount_cents,
    couponCode: o.coupon_code,
    fulfillment: o.fulfillment,
    items: o.items.map((i) => ({ name: i.product_name, quantity: i.quantity, unitPriceCents: i.unit_price_cents })),
    address: o.address,
    notes: o.notes,
    paymentProvider: o.payment_provider,
    needsReview: o.needs_review,
    trackingUrl: orderUrl(o),
    locale: o.locale,
  };
}

const HEADLINE: Record<OrderEvent, string> = {
  "order.created": "Pedido nuevo por WhatsApp",
  "order.paid": "Pedido PAGADO",
  "order.status_changed": "Pedido actualizado",
};

export type Channel = "n8n" | "email" | "telegram" | "whatsapp";

/** Número corto para hablar del pedido por WhatsApp/teléfono (no sirve para consultarlo). */
export const shortOrderNumber = (id: string) => id.replace(/-/g, "").slice(0, 6).toUpperCase();

async function sendN8n(
  payload: OrderNotification | StockNotification | ReviewNotification | WeeklyNotification | ErrorNotification | BackupNotification,
): Promise<boolean | null> {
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

/** Tabla del pedido para correo. `en` = para un comprador que compró en inglés (el negocio siempre la recibe en español). */
function itemsHtml(o: OrderWithItems, en = false) {
  const money = (c: number) => mxn(c, en ? "en" : "es");
  const rows = o.items
    .map((i) => `<tr><td>${i.quantity} × ${esc(i.product_name)}</td><td align="right">${money(i.unit_price_cents * i.quantity)}</td></tr>`)
    .join("");
  const discount = en ? "Discount" : "Descuento";
  const shipping = o.fulfillment === "pickup" ? (en ? "Pickup at the brewery" : "Recoges en cervecería") : en ? "Delivery" : "Envío";
  return `<table cellpadding="4" style="border-collapse:collapse;width:100%;max-width:480px">${rows}
    ${o.discount_cents > 0 ? `<tr><td>${discount}${o.coupon_code ? ` (${esc(o.coupon_code)})` : ""}</td><td align="right">−${money(o.discount_cents)}</td></tr>` : ""}
    <tr><td>${shipping}</td><td align="right">${o.shipping_cents === 0 ? (en ? "Free" : "Gratis") : money(o.shipping_cents)}</td></tr>
    <tr><td><b>Total</b></td><td align="right"><b>${money(o.total_cents)}</b></td></tr></table>`;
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
  const url = orderUrl(o);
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
       <p>${o.fulfillment === "pickup" ? `Recoge en ${esc(a.neighborhood)}` : `${esc(a.street)}, ${esc(a.neighborhood)}, CP ${esc(a.postalCode)}`}${a.references ? `<br>Ref.: ${esc(a.references)}` : ""}</p>
       ${o.notes ? `<p>Notas: ${esc(o.notes)}</p>` : ""}
       ${itemsHtml(o)}
       <p>Pago: ${esc(o.payment_provider ?? "")} ${o.payment_id ? esc(o.payment_id) : ""} · Estado: ${STATUS_LABEL_ES[o.status]}</p>
       <p>Recuerda pedir identificación al entregar. Prohibida la venta a menores de edad.</p>`,
    );
    sent = true;
  }

  if (o.customer_email && event !== "order.created") {
    const en = o.locale === "en";
    const label = statusName(o.status, o.fulfillment, en ? "en" : "es");
    const subject = en
      ? event === "order.paid"
        ? `Payment received! Your ${site.brand} order #${num}`
        : `Your order #${num}: ${label}`
      : event === "order.paid"
        ? `¡Pago recibido! Tu pedido #${num} de ${site.brand}`
        : `Tu pedido #${num}: ${label}`;
    const body = en
      ? event === "order.paid"
        ? "The goat is already getting your order ready."
        : `Your order is now: <b>${esc(label)}</b>.`
      : event === "order.paid"
        ? "La cabra ya está preparando tu pedido."
        : `Tu pedido ahora está: <b>${esc(label)}</b>.`;
    await resend(
      [o.customer_email],
      subject,
      `<h2>${esc(subject)}</h2>
       <p>${en ? "Hi" : "Hola"}, ${esc(o.customer_name.split(" ")[0])}. ${body}</p>
       ${itemsHtml(o, en)}
       <p><a href="${url}">${en ? "View my order" : "Ver mi pedido"}</a></p>
       <p style="color:#777;font-size:12px">${
         en
           ? "We'll ask for a government-issued ID on delivery. Drink responsibly. Sale to minors is prohibited."
           : `Al entregar pediremos una identificación oficial. ${site.legal.responsibleDrinking} ${site.legal.underageNotice}`
       }</p>`,
    );
    sent = true;
  }
  return sent;
}

/**
 * Manda el aviso por los canales configurados. Para `order.created`/`order.paid` marca `notified_at`
 * si al menos un canal salió bien (o si no hay canales). Nunca lanza.
 */
export async function notifyOrder(
  orderId: string,
  event: OrderEvent,
  opts: { skip?: Channel[] } = {},
): Promise<boolean> {
  try {
    const order = await getOrderById(orderId);
    if (!order) return false;
    const payload = buildPayload(event, order);

    const msg = toMessageOrder(order);
    const skip = new Set(opts.skip ?? []);
    const results = await Promise.allSettled([
      skip.has("telegram") ? Promise.resolve(null) : sendBusinessTelegram(order.id, msg, HEADLINE[event]),
      skip.has("whatsapp") ? Promise.resolve(null) : sendBusinessWhatsApp(event, msg, `${siteUrl()}/admin`),
      // Al crear el pedido el teléfono y el correo no están verificados: escribirles serviría para mandar
      // mensajes de la marca a cualquiera. Al comprador se le escribe cuando paga o cuando el negocio avanza el pedido.
      skip.has("whatsapp") || event === "order.created" ? Promise.resolve(null) : sendCustomerWhatsApp(event, msg),
      skip.has("n8n") ? Promise.resolve(null) : sendN8n(payload),
      skip.has("email") ? Promise.resolve(null) : sendEmails(event, order),
    ]);
    const errors = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    const delivered = results.some((r) => r.status === "fulfilled" && r.value === true);
    const configured = results.some((r) => r.status === "rejected" || (r.status === "fulfilled" && r.value !== null));

    for (const e of errors) await reportError({ source: "job", scope: `notify-${event}`, error: e.reason });
    if (!configured) console.info(`[notify] ${event} #${shortOrderNumber(orderId)} (sin canales configurados)`);

    const ok = delivered || !configured;
    if (ok && event !== "order.status_changed") await markNotified(orderId);
    return ok;
  } catch (err) {
    await reportError({ source: "job", scope: `notify-${event}`, error: err });
    return false;
  }
}

export async function getNotificationPreview(orderId: string) {
  const o = await getOrderById(orderId);
  return o ? buildPayload("order.paid", o) : null;
}

// ------------------------------------------------------------- avisos de texto al negocio

/**
 * Resúmenes y alertas al negocio por Telegram y WhatsApp a la vez (los que estén configurados).
 * `true` si salió por alguno; `null` si ninguno está configurado; lanza solo si todos los configurados fallaron.
 */
export async function sendBusinessAlert(html: string): Promise<boolean | null> {
  const results = await Promise.allSettled([sendBusinessText(html), sendBusinessWhatsAppReport(html, `${siteUrl()}/admin`)]);
  if (results.some((r) => r.status === "fulfilled" && r.value === true)) {
    for (const r of results) if (r.status === "rejected") console.error("[notify] alerta al negocio:", r.reason);
    return true;
  }
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason;
  return null;
}

// ------------------------------------------------------------- reseñas

/** Avisa al negocio que hay una reseña por aprobar (Telegram y n8n). Nunca lanza. */
export async function notifyReview(r: { id: string; rating: number; authorName: string; body: string; orderNumber: string | null; hasPhoto: boolean }): Promise<void> {
  const adminUrl = `${siteUrl()}/admin`;
  const results = await Promise.allSettled([
    sendBusinessAlert(reviewText(r, adminUrl)),
    sendN8n({ event: "review.created", review: r, adminUrl }),
  ]);
  for (const x of results) if (x.status === "rejected") console.error("[notify] review.created:", x.reason);
}

export interface ReviewNotification {
  event: "review.created";
  review: { id: string; rating: number; authorName: string; body: string; orderNumber: string | null; hasPhoto: boolean };
  adminUrl: string;
}

// ------------------------------------------------------------- reporte semanal

export interface WeeklyNotification {
  event: "report.weekly";
  report: Parameters<typeof weeklyReportText>[0];
  adminUrl: string;
}

/** Reporte semanal al negocio (Telegram y n8n, p. ej. para guardarlo en una hoja). Devuelve si salió por algún canal. */
export async function notifyWeeklyReport(report: WeeklyNotification["report"]): Promise<boolean> {
  const adminUrl = `${siteUrl()}/admin`;
  const results = await Promise.allSettled([
    sendBusinessAlert(weeklyReportText(report, adminUrl)),
    sendN8n({ event: "report.weekly", report, adminUrl }),
  ]);
  for (const x of results) if (x.status === "rejected") console.error("[notify] report.weekly:", x.reason);
  return results.some((x) => x.status === "fulfilled" && x.value === true);
}

// ------------------------------------------------------------- inventario

export interface StockNotification {
  event: "stock.alert";
  alerts: (StockAlertLine & { id: string; threshold: number })[];
  adminUrl: string;
}

/** Avisa al negocio (Telegram, correo del equipo, n8n) que una pieza quedó baja o agotada. Nunca lanza. */
export async function notifyStockAlerts(alerts: StockNotification["alerts"]): Promise<void> {
  if (alerts.length === 0) return;
  const adminUrl = `${siteUrl()}/admin`;
  const text = stockAlertText(alerts, adminUrl);
  const out = alerts.some((a) => a.level === "out");
  const team = config.ordersEmailTo();
  const results = await Promise.allSettled([
    sendBusinessAlert(text),
    sendN8n({ event: "stock.alert", alerts, adminUrl }),
    config.resendApiKey() && config.emailFrom() && team.length > 0
      ? resend(
          team,
          `${out ? "🔴 Se agotó" : "🟠 Quedan pocas"}: ${alerts.map((a) => a.name).join(", ")}`,
          `<p>${text.replace(/\n/g, "<br>")}</p>`,
        ).then(() => true)
      : Promise.resolve(null),
  ]);
  for (const r of results) if (r.status === "rejected") console.error("[notify] stock.alert:", r.reason);
  if (results.every((r) => r.status === "fulfilled" && r.value === null)) {
    console.info(`[notify] stock.alert (sin canales configurados): ${alerts.map((a) => `${a.name}=${a.level}`).join(", ")}`);
  }
}

// ------------------------------------------------------------- errores y respaldos

export interface ErrorNotification {
  event: "error.alert";
  error: Parameters<typeof errorAlertText>[0] & { id: string };
  adminUrl: string;
}

/**
 * Aviso de error al negocio (Telegram, WhatsApp y n8n). Devuelve si salió por algún canal.
 * Nunca lanza ni llama a reportError: un error al avisar no debe generar otro aviso.
 */
export async function notifyError(error: ErrorNotification["error"]): Promise<boolean> {
  const adminUrl = `${siteUrl()}/admin`;
  const results = await Promise.allSettled([
    sendBusinessAlert(errorAlertText(error, adminUrl)),
    sendN8n({ event: "error.alert", error, adminUrl }),
  ]);
  for (const x of results) if (x.status === "rejected") console.error("[notify] error.alert:", x.reason);
  return results.some((x) => x.status === "fulfilled" && x.value === true);
}

export interface BackupNotification {
  event: "backup.failed";
  reason: string;
  adminUrl: string;
}

export async function notifyBackupFailed(reason: string): Promise<void> {
  const adminUrl = `${siteUrl()}/admin`;
  const results = await Promise.allSettled([
    sendBusinessAlert(backupFailedText(reason, adminUrl)),
    sendN8n({ event: "backup.failed", reason, adminUrl }),
  ]);
  for (const x of results) if (x.status === "rejected") console.error("[notify] backup.failed:", x.reason);
}
