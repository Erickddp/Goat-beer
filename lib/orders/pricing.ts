/**
 * Cotización del pedido en servidor: subtotal, descuento, envío, mínimo de compra y stock.
 * Pura (recibe catálogo y zona ya leídos), para probarse con `node --test`.
 */
import type { CartLine } from "../cart/types.ts";

export interface PricedProduct {
  id: string;
  name: string;
  priceCents: number | null;
  status: string;
  /** Unidades disponibles (stock − apartado). `null` = sin control de stock. */
  available: number | null;
}

/** Pieza de inventario que consume una unidad del producto (botella × 6 para un six). */
export interface StockComponent {
  itemId: string;
  quantity: number;
}
/** Por producto, sus componentes. Producto sin entrada = sin control de stock. */
export type ComponentMap = ReadonlyMap<string, readonly StockComponent[]>;
/** Por pieza, lo libre para vender (stock − apartado). `null` = sin control. */
export type FreeStock = ReadonlyMap<string, number | null>;

/** Piezas que consume el carrito, sumadas por pieza (un six y una botella de la misma cerveza comparten). */
export function stockNeeds(lines: readonly CartLine[], components: ComponentMap): Map<string, number> {
  const need = new Map<string, number>();
  for (const l of lines) {
    for (const c of components.get(l.productId) ?? []) {
      need.set(c.itemId, (need.get(c.itemId) ?? 0) + c.quantity * l.quantity);
    }
  }
  return need;
}

/**
 * Unidades que se pueden vender de un producto con lo libre, descontando lo que ya ocupan
 * otras líneas del carrito. `null` = sin límite.
 */
export function unitsAvailable(
  comps: readonly StockComponent[] | undefined,
  free: FreeStock,
  alreadyNeeded: ReadonlyMap<string, number> = new Map(),
): number | null {
  let units: number | null = null;
  for (const c of comps ?? []) {
    const f = free.get(c.itemId);
    if (f === null || f === undefined) continue;
    const n = Math.floor((f - (alreadyNeeded.get(c.itemId) ?? 0)) / c.quantity);
    units = units === null ? n : Math.min(units, n);
  }
  return units === null ? null : Math.max(0, units);
}

export type FulfillmentKind = "delivery" | "pickup";

export interface DeliveryZone {
  id: string;
  name: string;
  /** `delivery` pide dirección y cobra envío; `pickup` es recoger en un punto, sin envío. */
  kind: FulfillmentKind;
  shippingCents: number | null;
  minOrderCents: number | null;
  /** Envío gratis cuando el subtotal con descuento llega a este monto. */
  freeShippingFromCents: number | null;
  active: boolean;
}

/** Cupón ya vigente (fechas, usos y cliente se revisan antes, en la base). */
export interface CouponRule {
  code: string;
  kind: "percent" | "fixed" | "free_shipping";
  value: number;
  minSubtotalCents: number;
}

export interface QuoteLine {
  productId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
}

export type QuoteError =
  | { code: "unavailable"; productId: string; name: string | null }
  | { code: "out_of_stock"; productId: string; name: string; available: number }
  | { code: "price_pending"; productId: string; name: string }
  | { code: "zone_unavailable" }
  | { code: "shipping_pending"; zone: string }
  | { code: "below_minimum"; minOrderCents: number; subtotalCents: number }
  | { code: "coupon_invalid"; reason: CouponRejection; minSubtotalCents?: number }
  | { code: "too_many_open" }
  | { code: "store_paused"; message: string | null };

export type CouponRejection = "not_found" | "inactive" | "not_started" | "expired" | "exhausted" | "already_used" | "min_subtotal";

export type Quote =
  | {
      ok: true;
      lines: QuoteLine[];
      subtotalCents: number;
      discountCents: number;
      shippingCents: number;
      totalCents: number;
      zone: DeliveryZone;
      /** Cupón aplicado (null si no se pidió o no aplica). */
      coupon: CouponRule | null;
      /** El cupón pedido no se pudo aplicar: el total no lo incluye. */
      couponError: Extract<QuoteError, { code: "coupon_invalid" }> | null;
      /** Cuánto falta para envío gratis (null si no hay umbral o ya aplica). */
      freeShippingRemainingCents: number | null;
    }
  | { ok: false; errors: QuoteError[] };

export function quoteOrder(
  lines: readonly CartLine[],
  catalog: readonly PricedProduct[],
  zone: DeliveryZone | null,
  /** Cupón vigente, o el motivo por el que el cupón pedido no vale. */
  coupon: CouponRule | { rejected: CouponRejection } | null = null,
  /** Inventario por pieza. Si se da, manda sobre `PricedProduct.available`. */
  stock?: { components: ComponentMap; free: FreeStock },
): Quote {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const errors: QuoteError[] = [];
  const out: QuoteLine[] = [];

  for (const line of lines) {
    const p = byId.get(line.productId);
    if (!p || p.status !== "available") {
      errors.push({ code: "unavailable", productId: line.productId, name: p?.name ?? null });
      continue;
    }
    const available = stock
      ? unitsAvailable(
          stock.components.get(p.id),
          stock.free,
          stockNeeds(
            lines.filter((l) => l !== line),
            stock.components,
          ),
        )
      : p.available;
    if (available !== null && available < line.quantity) {
      errors.push({ code: "out_of_stock", productId: p.id, name: p.name, available: Math.max(0, available) });
      continue;
    }
    if (p.priceCents === null) {
      errors.push({ code: "price_pending", productId: p.id, name: p.name });
      continue;
    }
    out.push({ productId: p.id, name: p.name, unitPriceCents: p.priceCents, quantity: line.quantity });
  }

  if (!zone || !zone.active) errors.push({ code: "zone_unavailable" });
  else if (zone.kind === "delivery" && zone.shippingCents === null) errors.push({ code: "shipping_pending", zone: zone.name });

  const subtotalCents = out.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  if (zone?.active && zone.minOrderCents !== null && errors.length === 0 && subtotalCents < zone.minOrderCents) {
    errors.push({ code: "below_minimum", minOrderCents: zone.minOrderCents, subtotalCents });
  }

  if (errors.length > 0 || out.length === 0) {
    return { ok: false, errors };
  }
  const z = zone!;

  let applied: CouponRule | null = null;
  let couponError: Extract<QuoteError, { code: "coupon_invalid" }> | null = null;
  if (coupon && "rejected" in coupon) couponError = { code: "coupon_invalid", reason: coupon.rejected };
  else if (coupon && subtotalCents < coupon.minSubtotalCents) {
    couponError = { code: "coupon_invalid", reason: "min_subtotal", minSubtotalCents: coupon.minSubtotalCents };
  } else if (coupon) applied = coupon;

  const discountCents = applied ? couponDiscount(applied, subtotalCents) : 0;
  const net = subtotalCents - discountCents;

  let shippingCents = z.kind === "pickup" ? 0 : z.shippingCents!;
  let freeShippingRemainingCents: number | null = null;
  if (shippingCents > 0 && applied?.kind === "free_shipping") shippingCents = 0;
  if (shippingCents > 0 && z.freeShippingFromCents !== null) {
    if (net >= z.freeShippingFromCents) shippingCents = 0;
    else freeShippingRemainingCents = z.freeShippingFromCents - net;
  }

  return {
    ok: true,
    lines: out,
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents: net + shippingCents,
    zone: z,
    coupon: applied,
    couponError,
    freeShippingRemainingCents,
  };
}

/** Descuento en centavos, nunca mayor al subtotal. Porcentaje redondeado hacia abajo (a favor del negocio). */
export function couponDiscount(c: CouponRule, subtotalCents: number): number {
  if (c.kind === "percent") return Math.min(subtotalCents, Math.floor((subtotalCents * c.value) / 100));
  if (c.kind === "fixed") return Math.min(subtotalCents, c.value);
  return 0;
}

/** Normaliza lo que escribe la persona: sin espacios, en mayúsculas. null si no parece código. */
export function normalizeCouponCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const c = raw.replace(/\s+/g, "").toUpperCase();
  return /^[A-Z0-9][A-Z0-9_-]{2,29}$/.test(c) ? c : null;
}

const mxn = (cents: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);

/** Mensaje para la persona que compra (voz de la marca, sin tecnicismos). */
export function quoteErrorMessage(errors: readonly QuoteError[]): string {
  const e = errors[0];
  if (!e) return "No pudimos armar tu pedido.";
  switch (e.code) {
    case "unavailable":
      return `${e.name ?? "Un producto"} ya no está disponible. Revisa tu carrito.`;
    case "out_of_stock":
      return e.available > 0
        ? `De ${e.name} solo quedan ${e.available}. Ajusta la cantidad.`
        : `${e.name} se nos acabó. La cabra ya está fermentando más.`;
    case "price_pending":
      return `${e.name} todavía no tiene precio confirmado. Pídela por WhatsApp.`;
    case "zone_unavailable":
      return "Por ahora no entregamos en esa zona.";
    case "shipping_pending":
      return `Aún estamos definiendo el costo de envío en ${e.zone}. Pide por WhatsApp.`;
    case "below_minimum":
      return `El pedido mínimo es de ${mxn(e.minOrderCents)}. Llevas ${mxn(e.subtotalCents)}.`;
    case "coupon_invalid":
      return couponErrorMessage(e.reason, e.minSubtotalCents);
    case "too_many_open":
      return "Ya tienes pedidos esperando pago. Termina de pagarlos o espera a que venzan para hacer otro.";
    case "store_paused":
      return e.message || "La tienda está en pausa por hoy. Escríbenos por WhatsApp y te avisamos cuando volvamos.";
  }
}

export function couponErrorMessage(reason: CouponRejection, minSubtotalCents?: number): string {
  switch (reason) {
    // Mismo mensaje para "no existe", "pausado", "vencido" y "aún no empieza": no ayuda a adivinar códigos.
    case "not_found":
    case "inactive":
    case "expired":
    case "not_started":
      return "Ese código no es válido o ya no está vigente. Revisa que esté bien escrito.";
    case "exhausted":
      return "Ese código ya se agotó. Llegaste tarde a la fiesta.";
    case "already_used":
      return "Ya usaste ese código en otro pedido.";
    case "min_subtotal":
      return `Ese código aplica en compras desde ${mxn(minSubtotalCents ?? 0)}.`;
  }
}
