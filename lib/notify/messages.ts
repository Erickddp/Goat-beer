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
  /** Descuento de cupón (0 si no hubo). */
  discountCents: number;
  couponCode: string | null;
  /** `pickup`: recoge en la cervecería (address.neighborhood = punto de recogida). */
  fulfillment: "delivery" | "pickup";
  items: { name: string; quantity: number; unitPriceCents: number }[];
  address: { street: string; neighborhood: string; postalCode: string; references: string | null };
  notes: string | null;
  paymentProvider: string | null;
  needsReview: boolean;
  trackingUrl: string;
  /** Idioma en que se hizo el pedido: los textos AL COMPRADOR van en ese idioma; los del negocio, en español. */
  locale?: "es" | "en";
}

export const mxn = (cents: number, locale: "es" | "en" = "es") =>
  new Intl.NumberFormat(locale === "en" ? "en-US" : "es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);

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

export const CUSTOMER_STATUS_TEXT_EN: Record<OrderStatus, string> = {
  pending: "We're waiting for your payment to be confirmed.",
  paid: "Your payment is confirmed. The goat is on it.",
  rejected: "Your payment didn't go through. You can try another method.",
  expired: "The time to pay ran out. Put your order together again whenever you like.",
  preparing: "We're getting your order ready. Ice cold, as it should be.",
  shipped: "Your order is on its way. Have a government-issued ID handy.",
  delivered: "Order delivered. Cheers! Tell us what you thought.",
  cancelled: "Your order was cancelled. If that was a mistake, message us.",
  refunded: "We refunded your payment. It may take a few days to show up.",
};

type Fulfillment = MessageOrder["fulfillment"];
type Lang = "es" | "en";

/** Textos del comprador que cambian al recoger. */
const PICKUP_CUSTOMER_TEXT: Record<Lang, Partial<Record<OrderStatus, string>>> = {
  es: {
    shipped: "Tu pedido está listo para recoger. Trae una identificación oficial.",
    delivered: "Pedido entregado. ¡Salud! Cuéntanos qué te pareció.",
  },
  en: {
    shipped: "Your order is ready for pickup. Bring a government-issued ID.",
    delivered: "Order delivered. Cheers! Tell us what you thought.",
  },
};

export const customerStatusText = (s: OrderStatus, f: Fulfillment = "delivery", locale: Lang = "es") =>
  (f === "pickup" && PICKUP_CUSTOMER_TEXT[locale][s]) || (locale === "en" ? CUSTOMER_STATUS_TEXT_EN : CUSTOMER_STATUS_TEXT)[s];

/** Línea de entrega para el negocio: dirección o punto de recogida. */
export function deliveryLine(o: Pick<MessageOrder, "fulfillment" | "address">): string {
  const a = o.address;
  return o.fulfillment === "pickup" ? `🏪 Recoge en ${esc(a.neighborhood)}` : `📍 ${esc(a.street)}, ${esc(a.neighborhood)}, CP ${esc(a.postalCode)}`;
}

/** Igual que deliveryLine pero en texto plano (WhatsApp no usa HTML). */
export function deliveryLinePlain(o: Pick<MessageOrder, "fulfillment" | "address">): string {
  const a = o.address;
  return o.fulfillment === "pickup" ? `Recoge en ${a.neighborhood}` : `${a.street}, ${a.neighborhood}, CP ${a.postalCode}`;
}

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
    deliveryLine(o),
    a.references ? `🧭 ${esc(a.references)}` : null,
    o.notes ? `📝 ${esc(o.notes)}` : null,
    "",
    items,
    o.discountCents > 0 ? `Descuento${o.couponCode ? ` (${esc(o.couponCode)})` : ""} — −${mxn(o.discountCents)}` : null,
    o.fulfillment === "pickup" ? "Recoge en cervecería — sin envío" : `Envío — ${o.shippingCents === 0 ? "gratis" : mxn(o.shippingCents)}`,
    `<b>Total ${mxn(o.totalCents)}</b> · ${pay}`,
    "",
    `Estado: <b>${STATUS_EMOJI[o.status]} ${statusName(o.status, o.fulfillment)}</b>`,
    "🪪 Pedir identificación al entregar.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

const STATUS_NAME_EN: Record<OrderStatus, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  rejected: "Payment declined",
  expired: "Expired",
  preparing: "Preparing",
  shipped: "On its way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

/** Nombre corto del estado. En español para el negocio; `locale` para lo que va al comprador. */
export const statusName = (s: OrderStatus, f: Fulfillment = "delivery", locale: Lang = "es") =>
  locale === "en"
    ? f === "pickup" && s === "shipped"
      ? "Ready for pickup"
      : STATUS_NAME_EN[s]
    : f === "pickup" && s === "shipped"
    ? "Listo para recoger"
    : ({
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
export function businessActions(
  status: OrderStatus,
  provider: string | null,
  fulfillment: Fulfillment = "delivery",
): { label: string; to: OrderStatus }[] {
  const ship = fulfillment === "pickup" ? "📦 Listo para recoger" : "🛵 En camino";
  switch (status) {
    case "pending":
      return provider === "manual" ? [{ label: "💵 Ya pagó", to: "paid" }] : [];
    case "paid":
      return [
        { label: "🍺 Preparando", to: "preparing" },
        { label: ship, to: "shipped" },
      ];
    case "preparing":
      return [{ label: ship, to: "shipped" }];
    case "shipped":
      return [{ label: "✅ Entregado", to: "delivered" }];
    default:
      return [];
  }
}

/** Texto libre para WhatsApp (dentro de la ventana de 24 h) o para el enlace wa.me. */
export function customerText(o: MessageOrder, event: "order.created" | "order.paid" | "order.status_changed"): string {
  const items = o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
  if (o.locale === "en") return customerTextEn(o, event, items);
  if (event === "order.created") {
    return `¡Hola, ${o.firstName}! Recibimos tu pedido #${o.number} (${items}) por ${mxn(o.totalCents)}. En un momento te escribimos para acordar el pago y la entrega. Síguelo aquí: ${o.trackingUrl}`;
  }
  if (event === "order.paid") {
    const next = o.fulfillment === "pickup" ? "Te avisamos cuando esté listo para recoger" : "Te avisamos cuando salga a ruta";
    return `¡Salud, ${o.firstName}! 🐐 Recibimos tu pago de ${mxn(o.totalCents)}. Tu pedido #${o.number} ya se está preparando. ${next}. Síguelo aquí: ${o.trackingUrl}`;
  }
  if (o.status === "delivered") {
    return `${o.firstName}, tu pedido #${o.number}: ${STATUS_EMOJI.delivered} Entregado. ¡Salud! ¿Nos cuentas qué tal? Deja tu reseña aquí: ${o.trackingUrl}#resena`;
  }
  return `${o.firstName}, tu pedido #${o.number}: ${STATUS_EMOJI[o.status]} ${customerStatusText(o.status, o.fulfillment)} ${o.trackingUrl}`;
}

function customerTextEn(o: MessageOrder, event: "order.created" | "order.paid" | "order.status_changed", items: string): string {
  const total = mxn(o.totalCents, "en");
  if (event === "order.created") {
    return `Hi, ${o.firstName}! We got your order #${o.number} (${items}) for ${total}. We'll message you shortly to arrange payment and delivery. Track it here: ${o.trackingUrl}`;
  }
  if (event === "order.paid") {
    const next = o.fulfillment === "pickup" ? "We'll let you know when it's ready for pickup" : "We'll let you know when it's out for delivery";
    return `Cheers, ${o.firstName}! 🐐 We received your payment of ${total}. Your order #${o.number} is being prepared. ${next}. Track it here: ${o.trackingUrl}`;
  }
  if (o.status === "delivered") {
    return `${o.firstName}, your order #${o.number}: ${STATUS_EMOJI.delivered} Delivered. Cheers! How was it? Leave your review here: ${o.trackingUrl}#resena`;
  }
  return `${o.firstName}, your order #${o.number}: ${STATUS_EMOJI[o.status]} ${customerStatusText(o.status, o.fulfillment, "en")} ${o.trackingUrl}`;
}

const plural = (n: number, unit: string) => `${n} ${n === 1 ? unit : unit.endsWith("a") || unit.endsWith("o") ? `${unit}s` : `${unit}es`}`;

/** Resumen diario para el chat del negocio. `null` si no hay nada que contar (no se manda nada). */
export function dailyDigestText(d: {
  paid24h: { count: number; totalCents: number };
  toFulfill: number;
  stuck: { number: string; name: string; hours: number }[];
  needsReview: number;
  lowStock?: { name: string; unit: string; free: number; level: "low" | "out" }[];
  /** Errores distintos sin revisar vistos en las últimas 24 h. */
  openErrors?: number;
  /** Aviso si el respaldo falló o es viejo; `null` si todo bien. */
  backupWarning?: string | null;
  adminUrl: string;
}): string | null {
  const low = d.lowStock ?? [];
  const errors = d.openErrors ?? 0;
  if (d.paid24h.count === 0 && d.toFulfill === 0 && d.needsReview === 0 && low.length === 0 && errors === 0 && !d.backupWarning)
    return null;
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
  if (low.length > 0) {
    lines.push("", "📦 <b>Inventario por reponer:</b>");
    for (const a of low) lines.push(a.level === "out" ? `🔴 ${esc(a.name)}: agotado` : `🟠 ${esc(a.name)}: quedan ${plural(a.free, a.unit)}`);
  }
  if (errors > 0) lines.push("", `🔥 Errores sin revisar en el sitio: <b>${errors}</b>`);
  if (d.backupWarning) lines.push("", `💾 ${esc(d.backupWarning)}`);
  lines.push("", `Panel: ${esc(d.adminUrl)}`);
  return lines.join("\n");
}

export interface StockAlertLine {
  name: string;
  unit: string;
  free: number;
  level: "low" | "out";
  products: string[];
}

/** Aviso al negocio cuando una pieza baja de su umbral o se agota. Agotado primero. */
export function stockAlertText(alerts: StockAlertLine[], adminUrl: string): string {
  const sorted = [...alerts].sort((a, b) => (a.level === b.level ? a.free - b.free : a.level === "out" ? -1 : 1));
  const lines = ["📦 <b>Inventario</b>"];
  for (const a of sorted) {
    if (a.level === "out") {
      lines.push(`🔴 <b>Agotado: ${esc(a.name)}</b>`);
      if (a.products.length) lines.push(`   Ya no se puede comprar: ${a.products.map(esc).join(", ")}`);
    } else {
      lines.push(`🟠 Quedan ${plural(a.free, a.unit)} de <b>${esc(a.name)}</b>`);
    }
  }
  lines.push("", `Reponer en el panel: ${esc(adminUrl)}`);
  return lines.join("\n");
}

/** Aviso al negocio: llegó una reseña por aprobar. */
export function reviewText(r: { rating: number; authorName: string; body: string; orderNumber: string | null; hasPhoto?: boolean }, adminUrl: string): string {
  const stars = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
  return [
    `⭐ <b>Reseña nueva por aprobar</b> · ${r.orderNumber ? `pedido #${esc(r.orderNumber)}` : "sin pedido en el sitio"}${r.hasPhoto ? " · con foto" : ""}`,
    `${stars} — ${esc(r.authorName)}`,
    `“${esc(r.body.length > 280 ? `${r.body.slice(0, 280)}…` : r.body)}”`,
    "",
    `Publicar u ocultar en el panel: ${esc(adminUrl)}`,
  ].join("\n");
}

/** Reporte semanal para el chat del negocio (lunes). */
export function weeklyReportText(
  r: {
    weekStart: string;
    sales: { count: number; totalCents: number; avgCents: number };
    previous: { count: number; totalCents: number };
    top: { name: string; units: number }[];
    coupons: { code: string; uses: number; discountCents: number }[];
    customers: { new: number; returning: number };
    pickupShare: number;
    reviewsPending: number;
    traffic?: { visitors: number; whatsappClicks: number };
  },
  adminUrl: string,
): string {
  const diff =
    r.previous.totalCents > 0
      ? Math.round(((r.sales.totalCents - r.previous.totalCents) / r.previous.totalCents) * 100)
      : null;
  const trend = diff === null ? "" : diff === 0 ? " (igual que la anterior)" : ` (${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}% vs. la anterior)`;
  const lines = [
    `📊 <b>Semana del ${esc(r.weekStart)}</b>`,
    r.sales.count > 0
      ? `💰 ${r.sales.count} ${r.sales.count === 1 ? "pedido" : "pedidos"} · ${mxn(r.sales.totalCents)}${trend}`
      : `💤 Sin ventas esta semana${r.previous.count > 0 ? ` (la anterior: ${mxn(r.previous.totalCents)})` : ""}.`,
  ];
  if (r.sales.count > 0) {
    lines.push(`🧾 Ticket promedio: ${mxn(r.sales.avgCents)}`);
    lines.push(`👥 Clientes nuevos: ${r.customers.new} · repiten: ${r.customers.returning}`);
    if (r.pickupShare > 0) lines.push(`🏪 Recogen en la cervecería: ${Math.round(r.pickupShare * 100)}%`);
  }
  if (r.traffic && r.traffic.visitors > 0) {
    const conv = r.sales.count > 0 ? ` · compran ${((r.sales.count / r.traffic.visitors) * 100).toFixed(1)}%` : "";
    const wa = r.traffic.whatsappClicks > 0 ? ` · ${r.traffic.whatsappClicks} a WhatsApp` : "";
    lines.push(`👀 Visitantes: ${r.traffic.visitors}${conv}${wa}`);
  }
  if (r.top.length > 0) {
    lines.push("", "🏆 <b>Lo más vendido</b>");
    r.top.forEach((t, i) => lines.push(`${i + 1}. ${esc(t.name)} — ${t.units}`));
  }
  if (r.coupons.length > 0) {
    lines.push("", "🎟️ <b>Cupones</b>");
    for (const c of r.coupons) lines.push(`• ${esc(c.code)}: ${c.uses} ${c.uses === 1 ? "uso" : "usos"} · −${mxn(c.discountCents)}`);
  }
  if (r.reviewsPending > 0) lines.push("", `⭐ Reseñas por aprobar: <b>${r.reviewsPending}</b>`);
  lines.push("", `Panel: ${esc(adminUrl)}`);
  return lines.join("\n");
}

/** Aviso al negocio: algo falló en el sitio. El mensaje ya viene sin datos personales (scrubText). */
export function errorAlertText(
  e: { source: "server" | "client" | "job"; scope: string; message: string; path: string | null; count: number; firstSeen: Date; reminder: boolean },
  adminUrl: string,
): string {
  const where = { server: "servidor", client: "navegador de un cliente", job: "tarea automática" }[e.source];
  const lines = [
    e.reminder ? `🔥 <b>Sigue fallando</b> (${e.count} veces)` : "🔥 <b>Error en el sitio</b>",
    `${esc(e.scope)} · ${where}${e.path ? ` · <code>${esc(e.path)}</code>` : ""}`,
    `<code>${esc(e.message)}</code>`,
  ];
  if (e.reminder) {
    const h = Math.max(1, Math.round((Date.now() - e.firstSeen.getTime()) / 3_600_000));
    lines.push(`Desde hace ${h} h.`);
  }
  lines.push("", `Detalles en el panel → Resumen: ${esc(adminUrl)}`);
  return lines.join("\n");
}

/** Aviso al negocio: el respaldo diario no se pudo hacer. */
export function backupFailedText(reason: string, adminUrl: string): string {
  return [
    "💾 <b>El respaldo de hoy falló</b>",
    `<code>${esc(reason)}</code>`,
    "Los pedidos siguen funcionando; revisa la configuración del respaldo.",
    "",
    `Panel: ${esc(adminUrl)}`,
  ].join("\n");
}
