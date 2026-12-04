/**
 * Textos de los avisos, con la voz de la marca. Un solo lugar para todos los canales
 * (Telegram, WhatsApp, correo, n8n). Puros: se prueban con `node --test`.
 */
import type { OrderStatus } from "../orders/status.ts";

export interface MessageOrder {
  number: string;
  status: OrderStatus;
  firstName: string;
  fullName: string;
  phone: string;
  email: string | null;
  totalCents: number;
  shippingCents: number;
  items: { name: string; quantity: number; unitPriceCents: number }[];
  address: { street: string; neighborhood: string; postalCode: string; references: string | null };
  notes: string | null;
  paymentProvider: string | null;
  needsReview: boolean;
  trackingUrl: string;
}

export const mxn = (cents: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

const STATUS_EMOJI: Record<OrderStatus, string> = {
  pending: "⏳",
  paid: "💰",
  rejected: "❌",
  expired: "⌛",
  preparing: "🍺",
  shipped: "🛵",
  delivered: "✅",
  cancelled: "🚫",
  refunded: "↩️",
};

/** Lo que ve el comprador en cada cambio de estado (WhatsApp, correo, página). */
export const CUSTOMER_STATUS_TEXT: Record<OrderStatus, string> = {
  pending: "Estamos esperando la confirmación de tu pago.",
  paid: "Tu pago quedó confirmado. La cabra ya está en eso.",
  rejected: "Tu pago no pasó. Puedes intentarlo con otro método.",
  expired: "El tiempo para pagar se terminó. Arma tu pedido de nuevo cuando quieras.",
  preparing: "Estamos preparando tu pedido. Bien frías, como debe ser.",
  shipped: "Tu pedido va en camino. Ten a la mano una identificación oficial.",
  delivered: "Pedido entregado. ¡Salud! Cuéntanos qué te pareció.",
  cancelled: "Tu pedido se canceló. Si fue un error, escríbenos.",
  refunded: "Te devolvimos el pago. Puede tardar unos días en reflejarse.",
};

/** Aviso al negocio por Telegram (HTML). Todo lo necesario para despachar sin abrir otra app. */
export function businessTelegramText(o: MessageOrder, headline: string): string {
  const items = o.items.map((i) => `• ${i.quantity} × ${esc(i.name)} — ${mxn(i.unitPriceCents * i.quantity)}`).join("\n");
  const a = o.address;
  const pay =
    o.paymentProvider === "manual"
      ? "WhatsApp (transferencia o contra entrega)"
      : o.paymentProvider === "mercadopago"
        ? "Mercado Pago"
        : "—";
  return [
    `${STATUS_EMOJI[o.status]} <b>${esc(headline)}</b> · #${o.number}`,
    o.needsReview ? "⚠️ <b>REVISAR</b>: ver historial del pedido antes de entregar." : null,
    "",
    `<b>${esc(o.fullName)}</b> · <a href="https://wa.me/${o.phone}">+${o.phone}</a>`,
    `📍 ${esc(a.street)}, ${esc(a.neighborhood)}, CP ${esc(a.postalCode)}`,
    a.references ? `🧭 ${esc(a.references)}` : null,
    o.notes ? `📝 ${esc(o.notes)}` : null,
    "",
    items,
    `Envío — ${mxn(o.shippingCents)}`,
    `<b>Total ${mxn(o.totalCents)}</b> · ${pay}`,
    "",
    `Estado: <b>${STATUS_EMOJI[o.status]} ${statusName(o.status)}</b>`,
    "🪪 Pedir identificación al entregar.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export const statusName = (s: OrderStatus) =>
  ({
    pending: "Esperando pago",
    paid: "Pagado",
    rejected: "Pago rechazado",
    expired: "Vencido",
    preparing: "Preparando",
    shipped: "En camino",
    delivered: "Entregado",
    cancelled: "Cancelado",
    refunded: "Reembolsado",
  })[s];

/** Botones que el negocio puede tocar en Telegram según el estado actual. */
export function businessActions(status: OrderStatus, provider: string | null): { label: string; to: OrderStatus }[] {
  switch (status) {
    case "pending":
      return provider === "manual" ? [{ label: "💵 Ya pagó", to: "paid" }] : [];
    case "paid":
      return [
        { label: "🍺 Preparando", to: "preparing" },
        { label: "🛵 En camino", to: "shipped" },
      ];
    case "preparing":
      return [{ label: "🛵 En camino", to: "shipped" }];
    case "shipped":
      return [{ label: "✅ Entregado", to: "delivered" }];
    default:
      return [];
  }
}

/** Texto libre para WhatsApp (dentro de la ventana de 24 h) o para el enlace wa.me. */
export function customerText(o: MessageOrder, event: "order.created" | "order.paid" | "order.status_changed"): string {
  const items = o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
  if (event === "order.created") {
    return `¡Hola, ${o.firstName}! Recibimos tu pedido #${o.number} (${items}) por ${mxn(o.totalCents)}. En un momento te escribimos para acordar el pago y la entrega. Síguelo aquí: ${o.trackingUrl}`;
  }
  if (event === "order.paid") {
    return `¡Salud, ${o.firstName}! 🐐 Recibimos tu pago de ${mxn(o.totalCents)}. Tu pedido #${o.number} ya se está preparando. Te avisamos cuando salga a ruta. Síguelo aquí: ${o.trackingUrl}`;
  }
  return `${o.firstName}, tu pedido #${o.number}: ${STATUS_EMOJI[o.status]} ${CUSTOMER_STATUS_TEXT[o.status]} ${o.trackingUrl}`;
}

/** Resumen diario para el chat del negocio. `null` si no hay nada que contar (no se manda nada). */
export function dailyDigestText(d: {
  paid24h: { count: number; totalCents: number };
  toFulfill: number;
  stuck: { number: string; name: string; hours: number }[];
  needsReview: number;
  adminUrl: string;
}): string | null {
  if (d.paid24h.count === 0 && d.toFulfill === 0 && d.needsReview === 0) return null;
  const lines = [
    "🐐 <b>Resumen del día</b>",
    d.paid24h.count > 0
      ? `💰 Ventas últimas 24 h: <b>${d.paid24h.count}</b> ${d.paid24h.count === 1 ? "pedido" : "pedidos"} · ${mxn(d.paid24h.totalCents)}`
      : "💤 Sin ventas en las últimas 24 h.",
    `📦 Por entregar: <b>${d.toFulfill}</b>`,
  ];
  if (d.stuck.length > 0) {
    lines.push("", "⚠️ <b>Pagados que no han salido:</b>");
    for (const s of d.stuck) lines.push(`• #${s.number} · ${esc(s.name)} · hace ${s.hours} h`);
  }
  if (d.needsReview > 0) lines.push("", `🔎 Por revisar: <b>${d.needsReview}</b> (monto distinto, pago tardío o contracargo)`);
  lines.push("", `Panel: ${esc(d.adminUrl)}`);
  return lines.join("\n");
}
