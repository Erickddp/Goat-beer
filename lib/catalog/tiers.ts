/**
 * Precios por volumen: escalones por presentación ("desde 2 six, $330 c/u").
 * Cuenta todas las unidades del mismo producto en el carrito (dos six de distinta mezcla suman).
 * Puro, compartido por navegador y servidor; el que cobra es el servidor.
 */
export interface PriceTier {
  /** Desde cuántas unidades del producto aplica. Mínimo 2. */
  minQty: number;
  /** Precio por unidad en centavos desde esa cantidad. */
  priceCents: number;
}

export const MAX_TIERS = 6;

/** Precio por unidad para una cantidad. Escalones más caros que el base o mal formados no aplican. */
export function unitPriceFor(baseCents: number, tiers: readonly PriceTier[] | null | undefined, quantity: number): number {
  let price = baseCents;
  let best = 0;
  for (const t of tiers ?? []) {
    if (quantity >= t.minQty && t.minQty > best && t.priceCents < baseCents) {
      best = t.minQty;
      price = t.priceCents;
    }
  }
  return price;
}

/** El siguiente escalón al que no se ha llegado: para "lleva 1 más y paga $X c/u". */
export function nextTier(baseCents: number, tiers: readonly PriceTier[] | null | undefined, quantity: number): (PriceTier & { missing: number }) | null {
  const current = unitPriceFor(baseCents, tiers, quantity);
  const next = [...(tiers ?? [])]
    .filter((t) => t.minQty > quantity && t.priceCents < current)
    .sort((a, b) => a.minQty - b.minQty)[0];
  return next ? { ...next, missing: next.minQty - quantity } : null;
}

/** Valida y ordena escalones (panel). `undefined` = inválidos. */
export function parseTiers(raw: unknown, baseCents: number | null): PriceTier[] | undefined {
  if (raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_TIERS) return undefined;
  const out: PriceTier[] = [];
  for (const t of raw) {
    if (typeof t !== "object" || t === null) return undefined;
    const { minQty, priceCents } = t as Record<string, unknown>;
    if (!Number.isInteger(minQty) || (minQty as number) < 2 || (minQty as number) > 1000) return undefined;
    if (!Number.isInteger(priceCents) || (priceCents as number) < 0 || (priceCents as number) > 10_000_000) return undefined;
    if (baseCents !== null && (priceCents as number) >= baseCents) return undefined;
    out.push({ minQty: minQty as number, priceCents: priceCents as number });
  }
  out.sort((a, b) => a.minQty - b.minQty);
  for (let i = 1; i < out.length; i++) {
    if (out[i].minQty === out[i - 1].minQty || out[i].priceCents >= out[i - 1].priceCents) return undefined;
  }
  return out;
}
