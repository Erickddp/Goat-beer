/** Niveles de inventario. Puro: se prueba con `node --test`. */
export type StockLevel = "ok" | "low" | "out";

/** `free` = existencias − apartado. `null` = la pieza no lleva control de stock. */
export function stockLevel(free: number | null, threshold: number): StockLevel | null {
  if (free === null) return null;
  if (free <= 0) return "out";
  if (free <= threshold) return "low";
  return "ok";
}

const RANK: Record<string, number> = { ok: 0, low: 1, out: 2 };

/** ¿Empeoró? (nada → bajo, nada → agotado, bajo → agotado). Solo eso se avisa. */
export const isWorse = (prev: "low" | "out" | null, next: "low" | "out" | null) => RANK[next ?? "ok"] > RANK[prev ?? "ok"];

/** Días que alcanza al ritmo de los últimos 30 días (null si no se ha vendido). */
export function daysLeft(free: number, sold30d: number): number | null {
  if (sold30d <= 0) return null;
  return Math.max(0, Math.floor(free / (sold30d / 30)));
}
