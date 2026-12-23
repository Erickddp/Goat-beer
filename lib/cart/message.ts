/** Texto del pedido para mandar por mensaje (DM de Instagram o WhatsApp). Pura, sin React. */
import type { Product } from "../../content/products.ts";
import { lineLabel, linePriceCents, productQuantities } from "./logic.ts";
import type { CartLine } from "./types.ts";

export interface OrderMessageTexts {
  greeting: string;
  subtotal: string;
  priceTbd: string;
  /** Formatea centavos; null si no hay precio. */
  money(cents: number | null): string | null;
}

/** "¡Hola! Quiero pedir:\n• 2 × Six ($1,600.00)\nSubtotal: $1,600.00". Sin subtotal si algo no tiene precio. */
export function orderMessage(lines: readonly CartLine[], catalog: readonly Product[], t: OrderMessageTexts): string {
  const qty = productQuantities(lines);
  let subtotal: number | null = 0;
  const rows = lines.map((l) => {
    const product = catalog.find((p) => p.id === l.productId);
    const unit = product ? linePriceCents(product, qty.get(l.productId) ?? l.quantity) : null;
    const total = unit === null ? null : unit * l.quantity;
    subtotal = subtotal === null || total === null ? null : subtotal + total;
    return `• ${l.quantity} × ${lineLabel(l, product)} (${t.money(total) ?? t.priceTbd})`;
  });
  return [t.greeting, ...rows, ...(subtotal === null ? [] : [`${t.subtotal}: ${t.money(subtotal)}`])].join("\n");
}
