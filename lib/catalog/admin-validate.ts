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
  /** Receta de inventario: qué piezas consume una unidad (vacío = sin control de stock). Reemplaza la anterior. */
  components?: { itemId: string; quantity: number }[];
  note?: string | null;
}

export interface ItemPatch {
  name?: string;
  unit?: string;
  /** Existencias físicas sin vender. `null` = quitar el control de stock (se vende sin límite). */
  stock?: number | null;
  note?: string | null;
}

export interface ItemInput {
  id: string;
  name: string;
  unit: string;
  stock: number | null;
}

const ITEM_ID = /^[a-z0-9][a-z0-9-]{1,59}$/;
export const MAX_COMPONENTS = 24;

export const ZONE_KINDS = ["delivery", "pickup"] as const;
export type ZoneKind = (typeof ZONE_KINDS)[number];

export interface ZonePatch {
  name?: string;
  /** `pickup`: punto para recoger (sin envío ni dirección). Solo al crear. */
  kind?: ZoneKind;
  shippingCents?: number | null;
  minOrderCents?: number | null;
  /** Envío gratis desde este subtotal. null = nunca. */
  freeShippingFromCents?: number | null;
  /** Dirección y horario del punto de recogida, o tiempos de entrega. */
  details?: string | null;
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
  if (has(b, "components")) {
    if (!Array.isArray(b.components) || b.components.length > MAX_COMPONENTS) return { ok: false, error: "Receta inválida." };
    const seen = new Set<string>();
    const comps: { itemId: string; quantity: number }[] = [];
    for (const c of b.components as unknown[]) {
      const r = (c ?? {}) as Record<string, unknown>;
      if (typeof r.itemId !== "string" || !ITEM_ID.test(r.itemId) || seen.has(r.itemId)) {
        return { ok: false, error: "Pieza de inventario inválida o repetida." };
      }
      if (typeof r.quantity !== "number" || !Number.isInteger(r.quantity) || r.quantity < 1 || r.quantity > 1000) {
        return { ok: false, error: "Cantidad por unidad inválida (1 a 1000)." };
      }
      seen.add(r.itemId);
      comps.push({ itemId: r.itemId, quantity: r.quantity });
    }
    out.components = comps;
  }
  if (typeof b.note === "string" && b.note.trim()) out.note = b.note.trim().slice(0, 300);
  if (out.priceCents === undefined && out.status === undefined && out.components === undefined) {
    return { ok: false, error: "Nada que cambiar." };
  }
  return { ok: true, value: out };
}

const parseStock = (v: unknown): number | null | undefined => (v === null ? null : isCents(v, MAX_STOCK) ? (v as number) : undefined);
const cleanText = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseItemPatch(body: unknown): Parsed<ItemPatch> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  const out: ItemPatch = {};
  if (has(b, "stock")) {
    const st = parseStock(b.stock);
    if (st === undefined) return { ok: false, error: "Existencias inválidas." };
    out.stock = st;
  }
  if (has(b, "name")) {
    const n = cleanText(b.name, 80);
    if (n.length < 2) return { ok: false, error: "Escribe el nombre de la pieza." };
    out.name = n;
  }
  if (has(b, "unit")) {
    const u = cleanText(b.unit, 20);
    if (!u) return { ok: false, error: "Unidad inválida." };
    out.unit = u;
  }
  if (typeof b.note === "string" && b.note.trim()) out.note = b.note.trim().slice(0, 300);
  if (out.stock === undefined && out.name === undefined && out.unit === undefined) return { ok: false, error: "Nada que cambiar." };
  return { ok: true, value: out };
}

export function parseItemInput(body: unknown): Parsed<ItemInput> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  if (typeof b.id !== "string" || !ITEM_ID.test(b.id)) return { ok: false, error: "Id inválido (minúsculas, números y guiones)." };
  const name = cleanText(b.name, 80);
  if (name.length < 2) return { ok: false, error: "Escribe el nombre de la pieza." };
  const stock = has(b, "stock") ? parseStock(b.stock) : null;
  if (stock === undefined) return { ok: false, error: "Existencias inválidas." };
  return { ok: true, value: { id: b.id, name, unit: cleanText(b.unit, 20) || "botella", stock } };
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
  if (creating && has(b, "kind")) {
    if (!ZONE_KINDS.includes(b.kind as ZoneKind)) return { ok: false, error: "Tipo de zona inválido." };
    out.kind = b.kind as ZoneKind;
  }
  if (has(b, "details")) {
    if (b.details !== null && typeof b.details !== "string") return { ok: false, error: "Detalles inválidos." };
    const d = typeof b.details === "string" ? b.details.trim().slice(0, 400) : "";
    out.details = d || null;
  }
  for (const key of ["shippingCents", "minOrderCents", "freeShippingFromCents"] as const) {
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

// ------------------------------------------------------------- cupones

export const COUPON_KINDS = ["percent", "fixed", "free_shipping"] as const;
export type CouponKind = (typeof COUPON_KINDS)[number];

export interface CouponInput {
  code: string;
  description: string | null;
  kind: CouponKind;
  /** percent: 1–100 · fixed: centavos · free_shipping: 0 */
  value: number;
  minSubtotalCents: number;
  maxUses: number | null;
  oncePerCustomer: boolean;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
}

export interface CouponPatch {
  active?: boolean;
  maxUses?: number | null;
  endsAt?: string | null;
  description?: string | null;
}

const COUPON_CODE = /^[A-Z0-9][A-Z0-9_-]{2,29}$/;

function parseDate(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Alta de cupón desde el panel. El código se guarda en mayúsculas y sin espacios. */
export function parseCouponInput(body: unknown): Parsed<CouponInput> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  const code = typeof b.code === "string" ? b.code.trim().toUpperCase().replace(/\s+/g, "") : "";
  if (!COUPON_CODE.test(code)) return { ok: false, error: "Código inválido: 3 a 30 letras, números, - o _." };
  if (!COUPON_KINDS.includes(b.kind as CouponKind)) return { ok: false, error: "Tipo de cupón inválido." };
  const kind = b.kind as CouponKind;
  let value = 0;
  if (kind === "percent") {
    if (typeof b.value !== "number" || !Number.isInteger(b.value) || b.value < 1 || b.value > 100) {
      return { ok: false, error: "El porcentaje va de 1 a 100." };
    }
    value = b.value;
  } else if (kind === "fixed") {
    if (!isCents(b.value, MAX_PRICE_CENTS) || b.value === 0) return { ok: false, error: "Monto de descuento inválido." };
    value = b.value as number;
  }
  const minSubtotalCents = b.minSubtotalCents ?? 0;
  if (!isCents(minSubtotalCents, MAX_PRICE_CENTS)) return { ok: false, error: "Compra mínima inválida." };
  const maxUses = b.maxUses ?? null;
  if (maxUses !== null && (typeof maxUses !== "number" || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1_000_000)) {
    return { ok: false, error: "Usos máximos inválidos." };
  }
  const startsAt = parseDate(b.startsAt);
  const endsAt = parseDate(b.endsAt);
  if (startsAt === undefined || endsAt === undefined) return { ok: false, error: "Fecha inválida." };
  if (startsAt && endsAt && endsAt <= startsAt) return { ok: false, error: "La fecha de fin debe ser después del inicio." };
  const description = typeof b.description === "string" && b.description.trim() ? b.description.trim().slice(0, 200) : null;
  return {
    ok: true,
    value: {
      code,
      description,
      kind,
      value,
      minSubtotalCents: minSubtotalCents as number,
      maxUses: maxUses as number | null,
      oncePerCustomer: b.oncePerCustomer !== false,
      startsAt,
      endsAt,
      active: b.active !== false,
    },
  };
}

/** Cambios a un cupón existente: pausar, ampliar usos o fecha. Las reglas de descuento no se cambian (se crea otro). */
export function parseCouponPatch(body: unknown): Parsed<CouponPatch> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  const out: CouponPatch = {};
  if (has(b, "active")) {
    if (typeof b.active !== "boolean") return { ok: false, error: "Valor inválido para activo." };
    out.active = b.active;
  }
  if (has(b, "maxUses")) {
    const m = b.maxUses;
    if (m !== null && (typeof m !== "number" || !Number.isInteger(m) || m < 1 || m > 1_000_000)) {
      return { ok: false, error: "Usos máximos inválidos." };
    }
    out.maxUses = m as number | null;
  }
  if (has(b, "endsAt")) {
    const e = parseDate(b.endsAt);
    if (e === undefined) return { ok: false, error: "Fecha inválida." };
    out.endsAt = e;
  }
  if (has(b, "description")) {
    out.description = typeof b.description === "string" && b.description.trim() ? b.description.trim().slice(0, 200) : null;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "Nada que cambiar." };
  return { ok: true, value: out };
}
