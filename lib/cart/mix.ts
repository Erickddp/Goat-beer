/**
 * "Arma tu six" y paquetes armables: la línea del carrito lleva qué opción y cuántas
 * ({ "mezquite-stout-355": 3, "cafe-de-olla-355": 3 }). El servidor revisa que sumen el tamaño del paquete,
 * que cada opción esté permitida y arma la receta con eso para apartar inventario por pieza.
 * Puro, compartido por navegador y servidor.
 */
import type { CartLine } from "./types.ts";

/** id de opción (pieza de inventario) → cuántas lleva cada paquete. */
export type MixSelection = Readonly<Record<string, number>>;

export const MAX_MIX_SIZE = 48;
const OPTION_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Limpia lo que manda el navegador: ids válidos, enteros positivos, ordenado. `null` si no sirve. */
export function normalizeMix(raw: unknown): MixSelection | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const out: [string, number][] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 24)) {
    if (!OPTION_ID.test(k) || typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > MAX_MIX_SIZE) return null;
    if (v > 0) out.push([k, v]);
  }
  if (out.length === 0) return null;
  out.sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(out);
}

export const mixCount = (mix: MixSelection) => Object.values(mix).reduce((s, n) => s + n, 0);

/** Identidad de la línea: el mismo producto con otra mezcla es otra línea. */
export function lineKey(line: Pick<CartLine, "productId" | "mix">): string {
  if (!line.mix) return line.productId;
  return `${line.productId}|${Object.entries(line.mix).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join(",")}`;
}

/** Tamaño y opciones que sí se venden (las de cervezas "próximamente" solo se enseñan). `null` = no es armable. */
export const sellableMix = (mix: { size: number; options: readonly { id: string; soon?: boolean }[] } | null | undefined) =>
  mix ? { size: mix.size, options: mix.options.filter((o) => !o.soon).map((o) => o.id) } : null;

export type MixProblem = "missing" | "not_mix" | "wrong_size" | "option_unavailable";

/** ¿La mezcla vale para este paquete? `null` = sí. */
export function checkMix(mix: MixSelection | undefined, spec: { size: number; options: readonly string[] } | null | undefined): MixProblem | null {
  if (!spec) return mix ? "not_mix" : null;
  if (!mix) return "missing";
  if (mixCount(mix) !== spec.size) return "wrong_size";
  const allowed = new Set(spec.options);
  for (const id of Object.keys(mix)) if (!allowed.has(id)) return "option_unavailable";
  return null;
}

/** Receta de UN paquete con esta mezcla. */
export const mixComponents = (mix: MixSelection) => Object.entries(mix).map(([itemId, quantity]) => ({ itemId, quantity }));

/** "3 Mezquite Stout + 3 Café de olla", con las etiquetas de las opciones. */
export function mixSummary(mix: MixSelection, labels: ReadonlyMap<string, string> | Record<string, string>): string {
  const get = (id: string) => (labels instanceof Map ? labels.get(id) : (labels as Record<string, string>)[id]) ?? id;
  return Object.entries(mix)
    .sort(([, a], [, b]) => b - a)
    .map(([id, n]) => `${n} ${get(id)}`)
    .join(" + ");
}
