/**
 * Cotización del pedido en servidor: subtotal, envío, mínimo de compra y stock.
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

export interface DeliveryZone {
  id: string;
  name: string;
  shippingCents: number | null;
  minOrderCents: number | null;
  active: boolean;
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
  | { code: "below_minimum"; minOrderCents: number; subtotalCents: number };

export type Quote =
  | {
      ok: true;
      lines: QuoteLine[];
      subtotalCents: number;
      shippingCents: number;
      totalCents: number;
      zone: DeliveryZone;
    }
  | { ok: false; errors: QuoteError[] };

export function quoteOrder(
  lines: readonly CartLine[],
  catalog: readonly PricedProduct[],
  zone: DeliveryZone | null,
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
    if (p.available !== null && p.available < line.quantity) {
      errors.push({ code: "out_of_stock", productId: p.id, name: p.name, available: Math.max(0, p.available) });
      continue;
    }
    if (p.priceCents === null) {
      errors.push({ code: "price_pending", productId: p.id, name: p.name });
      continue;
    }
    out.push({ productId: p.id, name: p.name, unitPriceCents: p.priceCents, quantity: line.quantity });
  }

  if (!zone || !zone.active) errors.push({ code: "zone_unavailable" });
  else if (zone.shippingCents === null) errors.push({ code: "shipping_pending", zone: zone.name });

  const subtotalCents = out.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  if (zone?.active && zone.minOrderCents !== null && errors.length === 0 && subtotalCents < zone.minOrderCents) {
    errors.push({ code: "below_minimum", minOrderCents: zone.minOrderCents, subtotalCents });
  }

  if (errors.length > 0 || out.length === 0) {
    return { ok: false, errors };
  }
  const shippingCents = zone!.shippingCents!;
  return { ok: true, lines: out, subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents, zone: zone! };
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
  }
}
