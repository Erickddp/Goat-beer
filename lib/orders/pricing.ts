/**
 * Cotización del pedido en servidor: subtotal, descuento, envío, mínimo de compra y stock.
 * Pura (recibe catálogo y zona ya leídos), para probarse con `node --test`.
 */
import type { CartLine } from "../cart/types.ts";
import { checkMix, lineKey, mixComponents, mixSummary, type MixProblem, type MixSelection } from "../cart/mix.ts";
import { unitPriceFor, type PriceTier } from "../catalog/tiers.ts";

export interface PricedProduct {
  id: string;
  name: string;
  priceCents: number | null;
  status: string;
  /** Unidades disponibles (stock − apartado). `null` = sin control de stock. */
  available: number | null;
  /** Precios por volumen. */
  priceTiers?: readonly PriceTier[];
  /** Paquete armable: tamaño y opciones permitidas (ids de pieza) con su etiqueta. */
  mix?: { size: number; options: readonly { id: string; label: string }[] } | null;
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

/** Receta de una línea: la mezcla elegida en paquetes armables; si no, la del producto. */
export const lineComponents = (line: CartLine, components: ComponentMap): readonly StockComponent[] | undefined =>
  line.mix ? mixComponents(line.mix) : components.get(line.productId);

/** Piezas que consume el carrito, sumadas por pieza (un six y una botella de la misma cerveza comparten). */
export function stockNeeds(lines: readonly CartLine[], components: ComponentMap): Map<string, number> {
  const need = new Map<string, number>();
  for (const l of lines) {
    for (const c of lineComponents(l, components) ?? []) {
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
  /** Con la mezcla si es paquete armable: "Arma tu six (3 Mezquite Stout + 3 Café de olla)". */
  name: string;
  /** Precio por unidad ya con el escalón de volumen que toque. */
  unitPriceCents: number;
  /** Precio de lista (sin volumen), para mostrar el ahorro. */
  listPriceCents: number;
  quantity: number;
  mix?: MixSelection;
}

export type QuoteError =
  | { code: "unavailable"; productId: string; name: string | null }
  | { code: "out_of_stock"; productId: string; name: string; available: number }
  | { code: "price_pending"; productId: string; name: string }
  | { code: "mix_invalid"; productId: string; name: string; problem: MixProblem; size: number | null }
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
  // Volumen: se cuentan todas las unidades del producto (dos six de distinta mezcla suman).
  const qtyByProduct = new Map<string, number>();
  for (const l of lines) qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) ?? 0) + l.quantity);
  const seen = new Set<string>();

  for (const line of lines) {
    const p = byId.get(line.productId);
    if (!p || p.status !== "available") {
      errors.push({ code: "unavailable", productId: line.productId, name: p?.name ?? null });
      continue;
    }
    const key = lineKey(line);
    if (seen.has(key)) continue;
    seen.add(key);
    const spec = p.mix ? { size: p.mix.size, options: p.mix.options.map((o) => o.id) } : null;
    const problem = checkMix(line.mix, spec);
    if (problem) {
      errors.push({ code: "mix_invalid", productId: p.id, name: p.name, problem, size: p.mix?.size ?? null });
      continue;
    }
    // Un paquete armable sin inventario por pieza no tiene cómo saber si alcanza: solo con `stock`.
    const available = stock
      ? unitsAvailable(
          lineComponents(line, stock.components),
          stock.free,
          stockNeeds(
            lines.filter((l) => l !== line),
            stock.components,
          ),
        )
      : p.mix
        ? null
        : p.available;
    if (available !== null && available < line.quantity) {
      errors.push({ code: "out_of_stock", productId: p.id, name: p.name, available: Math.max(0, available) });
      continue;
    }
    if (p.priceCents === null) {
      errors.push({ code: "price_pending", productId: p.id, name: p.name });
      continue;
    }
    const labels = new Map((p.mix?.options ?? []).map((o) => [o.id, o.label]));
    out.push({
      productId: p.id,
      name: line.mix ? `${p.name} (${mixSummary(line.mix, labels)})` : p.name,
      unitPriceCents: unitPriceFor(p.priceCents, p.priceTiers, qtyByProduct.get(p.id) ?? line.quantity),
      listPriceCents: p.priceCents,
      quantity: line.quantity,
      ...(line.mix && { mix: line.mix }),
    });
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
    case "mix_invalid":
      if (e.problem === "wrong_size" || e.problem === "missing") return `Tu ${e.name} debe llevar ${e.size ?? "las"} botellas. Revisa tu selección.`;
      if (e.problem === "option_unavailable") return `Una de las cervezas de tu ${e.name} ya no está disponible. Arma tu paquete de nuevo.`;
      return `${e.name} no se puede armar. Revisa tu carrito.`;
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
