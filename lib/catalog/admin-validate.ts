/**
 * Validación de los cambios de catálogo que llegan del panel. Pura, para probarse con `node --test`.
 * Montos en centavos enteros; `null` en precio o envío = "por confirmar".
 */

export const PRODUCT_STATUSES = ["available", "coming-soon", "hidden"] as const;
export type AdminProductStatus = (typeof PRODUCT_STATUSES)[number];

/** Tope de cordura: nadie vende un six de $100,000 (protege de un cero de más). */
export const MAX_PRICE_CENTS = 5_000_000;
export const MAX_STOCK = 100_000;

export interface ProductPatch {
  priceCents?: number | null;
  status?: AdminProductStatus;
  /** Existencias físicas sin vender. `null` = quitar el control de stock (se vende sin límite). */
  stock?: number | null;
  note?: string | null;
}

export interface ZonePatch {
  name?: string;
  shippingCents?: number | null;
  minOrderCents?: number | null;
  active?: boolean;
  sortOrder?: number;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isCents = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function parseProductPatch(body: unknown): Parsed<ProductPatch> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  const out: ProductPatch = {};
  if (has(b, "priceCents")) {
    if (b.priceCents !== null && !isCents(b.priceCents, MAX_PRICE_CENTS)) {
      return { ok: false, error: "Precio inválido: centavos enteros entre 0 y 5,000,000." };
    }
    out.priceCents = b.priceCents as number | null;
  }
  if (has(b, "status")) {
    if (!PRODUCT_STATUSES.includes(b.status as AdminProductStatus)) return { ok: false, error: "Estado inválido." };
    out.status = b.status as AdminProductStatus;
  }
  if (has(b, "stock")) {
    if (b.stock !== null && !isCents(b.stock, MAX_STOCK)) return { ok: false, error: "Existencias inválidas." };
    out.stock = b.stock as number | null;
  }
  if (typeof b.note === "string" && b.note.trim()) out.note = b.note.trim().slice(0, 300);
  if (out.priceCents === undefined && out.status === undefined && out.stock === undefined) {
    return { ok: false, error: "Nada que cambiar." };
  }
  return { ok: true, value: out };
}

export function parseZonePatch(body: unknown, creating = false): Parsed<ZonePatch & { id?: string }> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  const out: ZonePatch & { id?: string } = {};
  if (creating) {
    if (typeof b.id !== "string" || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(b.id)) {
      return { ok: false, error: "Id de zona inválido (minúsculas, números y guiones)." };
    }
    out.id = b.id;
  }
  if (has(b, "name") || creating) {
    const name = typeof b.name === "string" ? b.name.trim().slice(0, 60) : "";
    if (name.length < 2) return { ok: false, error: "Escribe el nombre de la zona." };
    out.name = name;
  }
  for (const key of ["shippingCents", "minOrderCents"] as const) {
    if (has(b, key)) {
      if (b[key] !== null && !isCents(b[key], MAX_PRICE_CENTS)) return { ok: false, error: "Monto inválido." };
      out[key] = b[key] as number | null;
    }
  }
  if (has(b, "active")) {
    if (typeof b.active !== "boolean") return { ok: false, error: "Valor inválido para activa." };
    out.active = b.active;
  }
  if (has(b, "sortOrder")) {
    if (typeof b.sortOrder !== "number" || !Number.isInteger(b.sortOrder)) return { ok: false, error: "Orden inválido." };
    out.sortOrder = b.sortOrder;
  }
  if (!creating && Object.keys(out).length === 0) return { ok: false, error: "Nada que cambiar." };
  return { ok: true, value: out };
}

/** "$65.00", "65", "1,250.5" → centavos. Vacío → null (por confirmar). Inválido → undefined. */
export function pesosToCents(input: string): number | null | undefined {
  const s = input.replace(/[$\s,]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return undefined;
  return Math.round(Number(s) * 100);
}
