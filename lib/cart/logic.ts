/**
 * Lógica pura del carrito (sin React ni almacenamiento), compartida por el navegador y el servidor.
 * Importa solo tipos para poder probarse con `node --test` sin compilar.
 */
import type { Product } from "../../content/products.ts";
import type { CartLine, CartTotals } from "./types.ts";
import { checkMix, lineKey, mixSummary, normalizeMix } from "./mix.ts";
import { unitPriceFor } from "../catalog/tiers.ts";

export const MAX_QTY = 48;

export const clampQty = (n: number) => Math.max(0, Math.min(MAX_QTY, Math.floor(n)));

/** Máximo que se puede pedir de un producto: el tope general o el stock disponible si lleva inventario. */
export const maxQtyFor = (product: Product) =>
  product.stock === undefined || product.stock === null ? MAX_QTY : Math.max(0, Math.min(MAX_QTY, product.stock));

/** Máximo de una línea: en paquetes armables, lo que alcance de cada botella elegida. */
export function maxQtyForLine(product: Product, line: Pick<CartLine, "mix">): number {
  if (!product.mix || !line.mix) return maxQtyFor(product);
  let max = MAX_QTY;
  for (const [id, n] of Object.entries(line.mix)) {
    const opt = product.mix.options.find((o) => o.id === id);
    if (!opt) return 0;
    if (opt.available !== null) max = Math.min(max, Math.floor(opt.available / n));
  }
  return Math.max(0, max);
}

export interface ReconcileResult {
  lines: CartLine[];
  /** Nombres de los productos que se quitaron (no disponibles o agotados). `null` = ya no existe en el catálogo. */
  removed: (string | null)[];
  /** Productos a los que se les bajó la cantidad por falta de stock. */
  reduced: string[];
}

/**
 * Ajusta un carrito guardado al catálogo actual: quita productos retirados o agotados,
 * baja cantidades al stock disponible y descarta líneas inválidas o repetidas.
 */
export function reconcileLines(lines: readonly CartLine[], catalog: readonly Product[]): ReconcileResult {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const out: CartLine[] = [];
  const removed: (string | null)[] = [];
  const reduced: string[] = [];
  const seen = new Set<string>();

  for (const raw of lines) {
    if (!raw || typeof raw.productId !== "string") continue;
    const mix = raw.mix ? normalizeMix(raw.mix) : null;
    const line: CartLine = { productId: raw.productId, quantity: raw.quantity, ...(mix && { mix }) };
    const key = lineKey(line);
    if (seen.has(key)) continue;
    seen.add(key);
    const qty = Number.isFinite(line.quantity) ? clampQty(line.quantity) : 0;
    if (qty <= 0) continue;

    const product = byId.get(line.productId);
    if (!product || product.status !== "available") {
      removed.push(product?.name ?? null);
      continue;
    }
    // Paquete armable con una cerveza que ya no está (o mezcla rota): se quita.
    const spec = product.mix ? { size: product.mix.size, options: product.mix.options.map((o) => o.id) } : null;
    if (checkMix(line.mix, spec)) {
      removed.push(product.name);
      continue;
    }
    const max = maxQtyForLine(product, line);
    if (max === 0) {
      removed.push(product.name);
      continue;
    }
    if (qty > max) reduced.push(product.name);
    out.push({ ...line, quantity: Math.min(qty, max) });
  }
  return { lines: out, removed, reduced };
}

export function computeTotals(lines: readonly CartLine[], catalog: readonly Product[]): CartTotals {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const qtyByProduct = productQuantities(lines);
  let itemCount = 0;
  let subtotal: number | null = 0;
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) continue;
    itemCount += line.quantity;
    if (product.priceCents === null || subtotal === null) subtotal = null;
    else subtotal += unitPriceFor(product.priceCents, product.priceTiers, qtyByProduct.get(product.id) ?? line.quantity) * line.quantity;
  }
  return { itemCount, subtotalCents: subtotal, currency: "MXN" };
}

/** Unidades por producto en todo el carrito (el volumen cuenta todas las mezclas del mismo producto). */
export function productQuantities(lines: readonly CartLine[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantity);
  return m;
}

/** Precio por unidad con el escalón de volumen que toque (null si aún no hay precio). */
export function linePriceCents(product: Product, totalQty: number): number | null {
  if (product.priceCents === null) return null;
  return unitPriceFor(product.priceCents, product.priceTiers, totalQty);
}

/** Nombre de la línea para resúmenes y WhatsApp: "Arma tu six (3 Mezquite Stout + 3 Café de olla)". */
export function lineLabel(line: CartLine, product: Product | undefined): string {
  const name = product?.name ?? line.productId;
  if (!line.mix) return name;
  const labels = Object.fromEntries((product?.mix?.options ?? []).map((o) => [o.id, o.label]));
  return `${name} (${mixSummary(line.mix, labels)})`;
}

/** Botellas que lleva el carrito (un six cuenta 6), para avisar del pedido mínimo. */
export const bottleCount = (lines: readonly CartLine[], catalog: readonly Product[]): number =>
  lines.reduce((s, l) => {
    const p = catalog.find((x) => x.id === l.productId);
    return s + l.quantity * (p?.mix?.size ?? p?.unitsPerPack ?? 1);
  }, 0);
