/**
 * Validación de los cambios de catálogo que llegan del panel. Pura, para probarse con `node --test`.
 * Montos en centavos enteros; `null` en precio o envío = "por confirmar".
 */
import { parseBeerTranslations, parseProductTranslations, type BeerTranslation, type ProductTranslation, type Translations } from "./localize.ts";
import { parseTiers, type PriceTier } from "./tiers.ts";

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
  /** Cerveza a la que pertenece (null = producto suelto: surtido, mercancía). */
  beerId?: string | null;
  /** Etiqueta del selector ("Six", "Lata 473 ml"). null = se deduce de las botellas. */
  presentation?: string | null;
  name?: string;
  shortDescription?: string;
  featured?: boolean;
  sortOrder?: number;
  /** Foto propia de la presentación (null = usar la de su cerveza). */
  image?: ImageInput | null;
  /** Precios por volumen. [] = sin escalones. Cada uno debe ser más barato que el precio de lista. */
  priceTiers?: PriceTier[];
  /** Paquete armable: botellas por paquete (null = presentación normal con receta fija). */
  mixSize?: number | null;
  /** Opciones del paquete armable (reemplaza las anteriores). */
  mixOptions?: MixOptionInput[];
  /** Textos en inglés ({ en: { name, shortDescription, … } }). Reemplaza todos; vacío = sin traducción. */
  translations?: Translations<ProductTranslation>;
  note?: string | null;
}

export interface MixOptionInput {
  itemId: string;
  label: string;
  beerId: string | null;
}

export interface ItemPatch {
  name?: string;
  unit?: string;
  /** Existencias físicas sin vender. `null` = quitar el control de stock (se vende sin límite). */
  stock?: number | null;
  /** Sumar a las existencias actuales (llegó lote). Se suma dentro de la transacción: no pisa ventas en curso. */
  addStock?: number;
  /** Avisar cuando queden esta cantidad o menos. `null` = usar el general (LOW_STOCK_DEFAULT). */
  lowStockAt?: number | null;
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
  /** Botellas mínimas del pedido. null = sin mínimo. */
  minUnits?: number | null;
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
      return { ok: false, error: "Precio inválido: debe estar entre $0 y $50,000." };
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
  const extra = parseProductExtras(b, out);
  if (extra) return { ok: false, error: extra };
  if (typeof b.note === "string" && b.note.trim()) out.note = b.note.trim().slice(0, 300);
  if (!Object.keys(out).some((k) => k !== "note")) return { ok: false, error: "Nada que cambiar." };
  return { ok: true, value: out };
}

/** Campos de vitrina de un producto (comunes a crear y editar). Devuelve el error o null. */
const isPlainObject = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);

function parseProductExtras(b: Record<string, unknown>, out: ProductPatch): string | null {
  if (has(b, "translations")) {
    if (!isPlainObject(b.translations)) return "Traducción inválida.";
    out.translations = parseProductTranslations(b.translations);
  }
  if (has(b, "beerId")) {
    if (b.beerId !== null && !(typeof b.beerId === "string" && ITEM_ID.test(b.beerId))) return "Cerveza inválida.";
    out.beerId = b.beerId as string | null;
  }
  if (has(b, "presentation")) {
    if (b.presentation === null || (typeof b.presentation === "string" && !b.presentation.trim())) out.presentation = null;
    else if (typeof b.presentation === "string") out.presentation = b.presentation.trim().slice(0, 40);
    else return "Presentación inválida.";
  }
  if (has(b, "name")) {
    const n = cleanText(b.name, 100);
    if (n.length < 2) return "Escribe el nombre del producto.";
    out.name = n;
  }
  if (has(b, "shortDescription")) {
    if (typeof b.shortDescription !== "string") return "Descripción inválida.";
    out.shortDescription = b.shortDescription.trim().slice(0, 300);
  }
  if (has(b, "featured")) {
    if (typeof b.featured !== "boolean") return "Destacado inválido.";
    out.featured = b.featured;
  }
  if (has(b, "sortOrder")) {
    if (!isInt(b.sortOrder, -10_000, 10_000)) return "Orden inválido.";
    out.sortOrder = b.sortOrder as number;
  }
  if (has(b, "image")) {
    const img = parseImage(b.image);
    if (typeof img === "string") return img;
    out.image = img;
  }
  if (has(b, "priceTiers")) {
    // Contra el precio se revisa al guardar (puede cambiar en el mismo PATCH).
    const tiers = parseTiers(b.priceTiers, null);
    if (!tiers) return "Precios por volumen inválidos: desde 2 piezas, cada escalón más barato que el anterior (máx. 6).";
    out.priceTiers = tiers;
  }
  if (has(b, "mixSize")) {
    if (b.mixSize !== null && !isInt(b.mixSize, 2, 48)) return "Tamaño del paquete inválido (2 a 48).";
    out.mixSize = b.mixSize as number | null;
  }
  if (has(b, "mixOptions")) {
    if (!Array.isArray(b.mixOptions) || b.mixOptions.length > 24) return "Opciones del paquete inválidas.";
    const seen = new Set<string>();
    const opts: MixOptionInput[] = [];
    for (const o of b.mixOptions as unknown[]) {
      const r = (o ?? {}) as Record<string, unknown>;
      if (typeof r.itemId !== "string" || !ITEM_ID.test(r.itemId) || seen.has(r.itemId)) return "Pieza del paquete inválida o repetida.";
      const label = cleanText(r.label, 80);
      if (!label) return "Escribe cómo se llama cada opción del paquete.";
      if (r.beerId !== undefined && r.beerId !== null && !(typeof r.beerId === "string" && ITEM_ID.test(r.beerId))) return "Cerveza inválida.";
      seen.add(r.itemId);
      opts.push({ itemId: r.itemId, label, beerId: (r.beerId as string | null | undefined) ?? null });
    }
    out.mixOptions = opts;
  }
  return null;
}

const isInt = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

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
  if (has(b, "addStock")) {
    if (!Number.isInteger(b.addStock) || (b.addStock as number) < 1 || (b.addStock as number) > 100_000) {
      return { ok: false, error: "Cantidad a sumar inválida (1 a 100 000)." };
    }
    if (out.stock !== undefined) return { ok: false, error: "Usa existencias o sumar, no los dos." };
    out.addStock = b.addStock as number;
  }
  if (has(b, "lowStockAt")) {
    if (b.lowStockAt === null || b.lowStockAt === "") out.lowStockAt = null;
    else if (Number.isInteger(b.lowStockAt) && (b.lowStockAt as number) >= 0 && (b.lowStockAt as number) <= 100_000) out.lowStockAt = b.lowStockAt as number;
    else return { ok: false, error: "Aviso de pocas existencias inválido." };
  }
  if (typeof b.note === "string" && b.note.trim()) out.note = b.note.trim().slice(0, 300);
  if (out.stock === undefined && out.name === undefined && out.unit === undefined && out.addStock === undefined && out.lowStockAt === undefined) {
    return { ok: false, error: "Nada que cambiar." };
  }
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
  if (has(b, "minUnits")) {
    const n = b.minUnits;
    if (n !== null && !(typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 999)) {
      return { ok: false, error: "El mínimo de botellas va de 1 a 999." };
    }
    out.minUnits = n as number | null;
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

/**
 * "$65.00", "65", "1,250.5" → centavos. Vacío → null (por confirmar). Inválido → undefined.
 * La coma separa miles ("1,250"), salvo al final con uno o dos dígitos: "80,50" son $80.50, no $8,050.
 */
export function pesosToCents(input: string): number | null | undefined {
  const raw = input.replace(/[$\s]/g, "");
  const s = /^\d+,\d{1,2}$/.test(raw) ? raw.replace(",", ".") : raw.replace(/,(?=\d{3}(\D|$))/g, "");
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

// ------------------------------------------------------------- cervezas y presentaciones nuevas

export interface NoteInput {
  id: string;
  title: string;
  body: string;
}

export interface BeerSpecsInput {
  abv: number;
  ibu: number;
  srm: number;
  volumeMl: number;
}

export interface ImageInput {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface BeerPatch {
  slug?: string;
  name?: string;
  style?: string;
  line?: string | null;
  flavor?: string | null;
  /** Sabores para la portada, hasta 8. */
  tastes?: string[];
  /** Tono de la cerveza servida (#rrggbb) o null para calcularlo. */
  tone?: string | null;
  tagline?: string;
  description?: string;
  specs?: BeerSpecsInput | null;
  notes?: NoteInput[];
  ingredients?: NoteInput[];
  pairings?: NoteInput[];
  serving?: string;
  image?: ImageInput | null;
  status?: AdminProductStatus;
  sortOrder?: number;
  /** Textos en inglés ({ en: { name, tagline, notes… } }). Reemplaza todos; vacío = sin traducción. */
  translations?: Translations<BeerTranslation>;
  note?: string | null;
}

export type BeerInput = BeerPatch & { id: string; slug: string; name: string };

const SLUG = /^[a-z0-9][a-z0-9-]{1,79}$/;
export const MAX_NOTES = 12;

/** "Café de Olla" → "cafe-de-olla" (para ids de notas y sugerencias de slug). */
export const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

function parseNotes(v: unknown): NoteInput[] | string {
  if (!Array.isArray(v) || v.length > MAX_NOTES) return `Máximo ${MAX_NOTES} elementos por lista.`;
  const out: NoteInput[] = [];
  for (const raw of v) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const title = cleanText(r.title, 60);
    const body = cleanText(r.body, 400);
    if (!title) return "Cada nota necesita título.";
    let id = typeof r.id === "string" && ITEM_ID.test(r.id) ? r.id : slugify(title) || `nota-${out.length + 1}`;
    while (out.some((n) => n.id === id)) id = `${id}-${out.length + 1}`;
    out.push({ id, title, body });
  }
  return out;
}

function parseSpecs(v: unknown): BeerSpecsInput | null | string {
  if (v === null) return null;
  const r = (v ?? {}) as Record<string, unknown>;
  const num = (x: unknown, max: number) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= max;
  if (!num(r.abv, 30) || !num(r.ibu, 200) || !num(r.srm, 80) || !isInt(r.volumeMl, 50, 5000)) {
    return "Ficha inválida: ABV 0–30, IBU 0–200, SRM 0–80 y volumen en ml (50–5000).";
  }
  return { abv: Math.round((r.abv as number) * 10) / 10, ibu: Math.round(r.ibu as number), srm: Math.round(r.srm as number), volumeMl: r.volumeMl as number };
}

/**
 * Imagen: ruta del propio sitio (/media/…) o una foto de Vercel Blob (lo que devuelve /api/admin/uploads).
 * Otros dominios no: `next/image` solo optimiza los permitidos en next.config. Nada de `javascript:` ni `data:`.
 */
function parseImage(v: unknown): ImageInput | null | string {
  if (v === null) return null;
  const r = (v ?? {}) as Record<string, unknown>;
  const src = typeof r.src === "string" ? r.src.trim() : "";
  const okSrc = (/^\/(?!\/)[\w\-./]+$/.test(src) && !src.includes("..")) || /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/[\w\-./%]+$/i.test(src);
  if (!okSrc || src.length > 300) return "Imagen inválida: ruta /media/… o una foto subida desde el panel.";
  if (!isInt(r.width, 1, 10_000) || !isInt(r.height, 1, 10_000)) return "Tamaño de imagen inválido.";
  const alt = cleanText(r.alt, 200);
  if (!alt) return "La imagen necesita texto alternativo.";
  return { src, alt, width: r.width as number, height: r.height as number };
}

const optText = (v: unknown, max: number) => (v === null ? null : typeof v === "string" ? v.trim().slice(0, max) || null : undefined);

export function parseBeerPatch(body: unknown): Parsed<BeerPatch> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  const out: BeerPatch = {};
  if (has(b, "slug")) {
    if (typeof b.slug !== "string" || !SLUG.test(b.slug)) return { ok: false, error: "Slug inválido: minúsculas, números y guiones." };
    out.slug = b.slug;
  }
  if (has(b, "name")) {
    const n = cleanText(b.name, 80);
    if (n.length < 2) return { ok: false, error: "Escribe el nombre de la cerveza." };
    out.name = n;
  }
  for (const [k, max] of [["style", 80], ["tagline", 200], ["description", 1500], ["serving", 300]] as const) {
    if (!has(b, k)) continue;
    if (typeof b[k] !== "string") return { ok: false, error: `Texto inválido en ${k}.` };
    out[k] = (b[k] as string).trim().slice(0, max);
  }
  for (const k of ["line", "flavor"] as const) {
    if (!has(b, k)) continue;
    const v = optText(b[k], 60);
    if (v === undefined) return { ok: false, error: `Texto inválido en ${k}.` };
    out[k] = v;
  }
  if (has(b, "specs")) {
    const s = parseSpecs(b.specs);
    if (typeof s === "string") return { ok: false, error: s };
    out.specs = s;
  }
  if (has(b, "tastes")) {
    if (!Array.isArray(b.tastes) || b.tastes.some((t) => typeof t !== "string")) return { ok: false, error: "Sabores inválidos." };
    const tastes = [...new Set((b.tastes as string[]).map((t) => cleanText(t, 30)).filter(Boolean))];
    if (tastes.length > 8) return { ok: false, error: "Máximo 8 sabores por cerveza." };
    out.tastes = tastes;
  }
  if (has(b, "tone")) {
    if (b.tone !== null && (typeof b.tone !== "string" || !/^#[0-9a-f]{6}$/.test(b.tone))) return { ok: false, error: "Color inválido." };
    out.tone = b.tone as string | null;
  }
  for (const k of ["notes", "ingredients", "pairings"] as const) {
    if (!has(b, k)) continue;
    const n = parseNotes(b[k]);
    if (typeof n === "string") return { ok: false, error: n };
    out[k] = n;
  }
  if (has(b, "image")) {
    const img = parseImage(b.image);
    if (typeof img === "string") return { ok: false, error: img };
    out.image = img;
  }
  if (has(b, "status")) {
    if (!PRODUCT_STATUSES.includes(b.status as AdminProductStatus)) return { ok: false, error: "Estado inválido." };
    out.status = b.status as AdminProductStatus;
  }
  if (has(b, "sortOrder")) {
    if (!isInt(b.sortOrder, -10_000, 10_000)) return { ok: false, error: "Orden inválido." };
    out.sortOrder = b.sortOrder as number;
  }
  if (has(b, "translations")) {
    if (!isPlainObject(b.translations)) return { ok: false, error: "Traducción inválida." };
    out.translations = parseBeerTranslations(b.translations);
  }
  if (typeof b.note === "string" && b.note.trim()) out.note = b.note.trim().slice(0, 300);
  if (!Object.keys(out).some((k) => k !== "note")) return { ok: false, error: "Nada que cambiar." };
  return { ok: true, value: out };
}

/** Alta de cerveza: id y nombre obligatorios; el slug sale del id si no viene. Nace "próximamente". */
export function parseBeerInput(body: unknown): Parsed<BeerInput> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  if (typeof b.id !== "string" || !ITEM_ID.test(b.id)) return { ok: false, error: "Id inválido: minúsculas, números y guiones." };
  const parsed = parseBeerPatch({ slug: b.id, ...b, id: undefined });
  if (!parsed.ok) return parsed;
  if (!parsed.value.name) return { ok: false, error: "Escribe el nombre de la cerveza." };
  return { ok: true, value: { status: "coming-soon", ...parsed.value, id: b.id, slug: parsed.value.slug!, name: parsed.value.name } };
}

export interface ProductInput extends ProductPatch {
  id: string;
  unitsPerPack: number;
}

/**
 * Alta de presentación (o producto suelto). Lo de la cerveza (estilo, ficha, imagen) se hereda al guardar.
 * Nace oculta salvo que se diga otra cosa: así se puede revisar antes de publicarla.
 */
export function parseProductInput(body: unknown): Parsed<ProductInput> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  if (typeof b.id !== "string" || !ITEM_ID.test(b.id)) return { ok: false, error: "Id inválido: minúsculas, números y guiones." };
  if (!isInt(b.unitsPerPack, 1, 500)) return { ok: false, error: "Botellas por unidad inválidas (1 a 500)." };
  const out: ProductPatch = {};
  if (has(b, "priceCents")) {
    if (b.priceCents !== null && !isCents(b.priceCents, MAX_PRICE_CENTS)) return { ok: false, error: "Precio inválido." };
    out.priceCents = b.priceCents as number | null;
  }
  if (has(b, "status")) {
    if (!PRODUCT_STATUSES.includes(b.status as AdminProductStatus)) return { ok: false, error: "Estado inválido." };
    out.status = b.status as AdminProductStatus;
  }
  if (has(b, "components")) {
    const comps = parseProductPatch({ components: b.components });
    if (!comps.ok) return comps;
    out.components = comps.value.components;
  }
  const extra = parseProductExtras(b, out);
  if (extra) return { ok: false, error: extra };
  if (!out.beerId && !out.name) return { ok: false, error: "Un producto sin cerveza necesita nombre." };
  return { ok: true, value: { status: "hidden", priceCents: null, ...out, id: b.id, unitsPerPack: b.unitsPerPack as number } };
}

export interface StorePatch {
  paused: boolean;
  message: string | null;
  note?: string | null;
}

/** PATCH /api/admin/settings: { paused, message? }. */
export function parseStorePatch(body: unknown): Parsed<StorePatch> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "JSON inválido." };
  const b = body as Record<string, unknown>;
  if (typeof b.paused !== "boolean") return { ok: false, error: "Indica si la tienda queda en pausa." };
  const message = has(b, "message") && b.message !== null ? cleanText(b.message, 280) : "";
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null;
  return { ok: true, value: { paused: b.paused, message: message || null, note } };
}
