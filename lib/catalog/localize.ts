/**
 * Catálogo por idioma. El español vive en las columnas normales; las traducciones en `translations.en`.
 * Todo campo traducido que falte cae al español: una cerveza nueva se puede vender aunque nadie la haya traducido.
 * Puro: lo usan el servidor, la semilla y las pruebas (`node --test`).
 */
import type { Beer, BeerNote } from "../../content/beers.ts";
import type { Product } from "../../content/products.ts";
import type { Locale } from "../i18n/config.ts";

export interface BeerTranslation {
  name?: string;
  style?: string;
  tagline?: string;
  description?: string;
  serving?: string;
  notes?: BeerNote[];
  ingredients?: BeerNote[];
  pairings?: BeerNote[];
  imageAlt?: string;
}

export interface ProductTranslation {
  name?: string;
  style?: string;
  shortDescription?: string;
  /** Etiqueta del selector ("Six-pack", "12 oz can"). */
  presentation?: string;
  imageAlt?: string;
}

/** Idiomas distintos al español con su traducción. */
export type Translations<T> = Partial<Record<Exclude<Locale, "es">, T>>;

export const MAX_TEXT = 2000;
const MAX_NOTES = 12;

const text = (v: unknown, max = MAX_TEXT): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s ? s.slice(0, max) : undefined;
};

/** Notas (id + título + texto). Las que llegan incompletas se descartan; ids se toman del español si faltan. */
function notes(v: unknown, base?: readonly BeerNote[]): BeerNote[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: BeerNote[] = [];
  v.slice(0, MAX_NOTES).forEach((n, i) => {
    if (typeof n !== "object" || n === null) return;
    const r = n as Record<string, unknown>;
    const title = text(r.title, 120);
    const body = text(r.body);
    const id = text(r.id, 60) ?? base?.[i]?.id ?? `nota-${i + 1}`;
    if (title && body) out.push({ id, title, body });
  });
  return out.length ? out : undefined;
}

function clean<T extends object>(o: T): T | undefined {
  const entries = Object.entries(o).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
}

/** Limpia lo que llega de la base o del panel: solo campos conocidos, texto recortado, vacíos fuera. */
export function parseBeerTranslations(raw: unknown, base?: Pick<Beer, "notes" | "ingredients" | "pairings">): Translations<BeerTranslation> {
  const en = (raw as { en?: unknown } | null)?.en;
  if (typeof en !== "object" || en === null) return {};
  const r = en as Record<string, unknown>;
  const t = clean<BeerTranslation>({
    name: text(r.name, 120),
    style: text(r.style, 120),
    tagline: text(r.tagline, 300),
    description: text(r.description),
    serving: text(r.serving, 500),
    notes: notes(r.notes, base?.notes),
    ingredients: notes(r.ingredients, base?.ingredients),
    pairings: notes(r.pairings, base?.pairings),
    imageAlt: text(r.imageAlt, 300),
  });
  return t ? { en: t } : {};
}

export function parseProductTranslations(raw: unknown): Translations<ProductTranslation> {
  const en = (raw as { en?: unknown } | null)?.en;
  if (typeof en !== "object" || en === null) return {};
  const r = en as Record<string, unknown>;
  const t = clean<ProductTranslation>({
    name: text(r.name, 120),
    style: text(r.style, 120),
    shortDescription: text(r.shortDescription, 500),
    presentation: text(r.presentation, 40),
    imageAlt: text(r.imageAlt, 300),
  });
  return t ? { en: t } : {};
}

/** La cerveza en un idioma, sin el campo `translations` (no viaja al navegador). */
export function localizeBeer(beer: Beer, locale: Locale): Beer {
  const { translations, ...base } = beer;
  if (locale === "es") return base;
  const t = translations?.[locale];
  if (!t) return base;
  return {
    ...base,
    name: t.name ?? base.name,
    style: t.style ?? base.style,
    tagline: t.tagline ?? base.tagline,
    description: t.description ?? base.description,
    serving: t.serving ?? base.serving,
    notes: t.notes ?? base.notes,
    ingredients: t.ingredients ?? base.ingredients,
    pairings: t.pairings ?? base.pairings,
    image: t.imageAlt ? { ...base.image, alt: t.imageAlt } : base.image,
  };
}

/**
 * La presentación en un idioma. `defaultPresentation` pone la etiqueta del selector en ese idioma ("Six-pack")
 * cuando el negocio no escribió una propia; si escribió una en español y no la tradujo, se queda la suya.
 * El nombre de la cerveza dentro del paquete armable (opciones) se traduce con `beerNames`.
 */
export function localizeProduct(
  product: Product,
  locale: Locale,
  defaultPresentation?: (units: number) => string,
  beerNames?: ReadonlyMap<string, string>,
): Product {
  const { translations, ...base } = product;
  if (locale === "es") return base;
  const t = translations?.[locale];
  const presentation = t?.presentation ?? base.presentation ?? defaultPresentation?.(base.unitsPerPack);
  const mix = base.mix && beerNames
    ? { ...base.mix, options: base.mix.options.map((o) => (o.beerId && beerNames.has(o.beerId) ? { ...o, label: beerNames.get(o.beerId)! } : o)) }
    : base.mix;
  return {
    ...base,
    name: t?.name ?? base.name,
    style: t?.style ?? base.style,
    shortDescription: t?.shortDescription ?? base.shortDescription,
    ...(presentation && { presentation }),
    ...(base.image && { image: t?.imageAlt ? { ...base.image, alt: t.imageAlt } : base.image }),
    ...(mix && { mix }),
  };
}

/** Cuánto está traducido (para el panel): campos con texto en inglés / campos traducibles. */
export function translationProgress(kind: "beer" | "product", t: BeerTranslation | ProductTranslation | undefined): { done: number; total: number } {
  const keys = kind === "beer"
    ? ["name", "style", "tagline", "description", "serving", "notes", "ingredients", "pairings", "imageAlt"]
    : ["name", "style", "shortDescription", "presentation", "imageAlt"];
  const done = keys.filter((k) => (t as Record<string, unknown> | undefined)?.[k] !== undefined).length;
  return { done, total: keys.length };
}
