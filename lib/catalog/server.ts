import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { products as contentProducts, type Product, type ProductStatus } from "@/content/products";
import { beers as contentBeers, type Beer, type BeerNote } from "@/content/beers";
import { db, hasDatabase } from "@/lib/db";
import { AVAILABLE_UNITS, EFFECTIVE_STATUS } from "./sql";
import { site } from "@/content/site";
import { listActiveZones } from "@/lib/orders/repo";
import { readStoreStatus, STORE_OPEN, type StoreStatus } from "@/lib/settings";
import { reportError } from "@/lib/observability/report";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { localizeBeer, localizeProduct, parseBeerTranslations, parseProductTranslations } from "./localize";

/**
 * Catálogo del lado del servidor.
 * - `getCatalog(locale)`: para mostrar (tienda, home), ya traducido. En caché unos minutos; se invalida con `revalidateTag("catalog")`.
 * - `getCatalogFresh()`: sin caché, para cobrar (checkout). Precios y stock siempre al momento.
 * Sin DATABASE_URL, ambos devuelven `content/products.ts` (modo preview).
 */

export const CATALOG_TAG = "catalog";

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  style: string;
  short_description: string;
  units_per_pack: number;
  price_cents: number | null;
  currency: "MXN";
  status: ProductStatus | "hidden";
  featured: boolean;
  specs: Product["specs"] | null;
  image: Product["image"] | null;
  sku: string | null;
  beer_id: string | null;
  presentation: string | null;
  available: number | null;
  price_tiers: NonNullable<Product["priceTiers"]>;
  mix_size: number | null;
  mix_options: { id: string; label: string; beerId: string | null; available: number | null; soon: boolean }[] | null;
  translations: unknown;
}

/** Paquetes armables: cuántos se podrían armar como máximo con lo libre de todas las opciones. */
function mixOf(r: ProductRow): Pick<Product, "mix" | "stock"> {
  if (!r.mix_size) return { stock: r.available };
  const options = (r.mix_options ?? []).map((o) => ({
    id: o.id,
    label: o.label,
    ...(o.beerId && { beerId: o.beerId }),
    available: o.available,
    ...(o.soon && { soon: true }),
  }));
  const sellable = options.filter((o) => !o.soon);
  const unlimited = sellable.some((o) => o.available === null);
  const total = sellable.reduce((s, o) => s + Math.max(0, o.available ?? 0), 0);
  return {
    mix: { size: r.mix_size, options },
    stock: sellable.length === 0 ? 0 : unlimited ? null : Math.floor(total / r.mix_size),
  };
}

const toProduct = (r: ProductRow): Product => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  style: r.style,
  shortDescription: r.short_description,
  unitsPerPack: r.units_per_pack,
  priceCents: r.price_cents,
  currency: r.currency,
  status: r.status as ProductStatus,
  ...(r.featured && { featured: true }),
  ...(r.specs && { specs: r.specs }),
  ...(r.image && { image: r.image }),
  ...(r.sku && { sku: r.sku }),
  ...(r.beer_id && { beerId: r.beer_id }),
  ...(r.presentation && { presentation: r.presentation }),
  ...(r.price_tiers?.length && { priceTiers: r.price_tiers }),
  ...mixOf(r),
  translations: parseProductTranslations(r.translations),
});

async function queryCatalog(): Promise<Product[]> {
  const sql = db();
  // Lo que la presentación no defina (estilo, ficha, imagen) lo hereda de su cerveza.
  const rows = await sql<ProductRow[]>`
    select * from (
      select p.id, p.slug, p.name, coalesce(nullif(p.style, ''), b.style, '') as style, p.short_description,
             p.units_per_pack, p.price_cents, p.currency, ${sql.unsafe(EFFECTIVE_STATUS)} as status, p.featured,
             coalesce(p.specs, b.specs) as specs, coalesce(p.image, b.image) as image, p.sku, p.beer_id, p.presentation,
             ${sql.unsafe(AVAILABLE_UNITS)} as available, p.price_tiers, p.mix_size,
             case when p.mix_size is null then null else coalesce((
               select json_agg(json_build_object(
                        'id', m.item_id, 'label', m.label, 'beerId', m.beer_id,
                        'available', case when i.stock is null then null else greatest(i.stock - i.reserved, 0) end,
                        'soon', coalesce(mb.status, 'available') = 'coming-soon')
                      order by m.sort_order, m.label)
               from product_mix_options m join inventory_items i on i.id = m.item_id
               left join beers mb on mb.id = m.beer_id
               where m.product_id = p.id and coalesce(mb.status, 'available') <> 'hidden'
             ), '[]'::json) end as mix_options,
             p.translations, coalesce(b.sort_order, 1000000) as beer_order, p.sort_order
      from products p left join beers b on b.id = p.beer_id
    ) x
    where x.status <> 'hidden'
    order by x.beer_order, x.sort_order, x.name`;
  return rows.map(toProduct);
}

/** Para mostrar, en un idioma. Las presentaciones de una cerveza usan el texto alternativo de su foto ya traducido. */
export async function getCatalog(locale: Locale = DEFAULT_LOCALE): Promise<Product[]> {
  const [products, beers] = await Promise.all([getCatalogAll(), getBeersAll()]);
  return localizeCatalog(products, beers, locale);
}

function localizeCatalog(products: readonly Product[], beers: readonly Beer[], locale: Locale): Product[] {
  if (locale === DEFAULT_LOCALE) return products.map((p) => localizeProduct(p, locale));
  const t = getDictionary(locale);
  const byId = new Map(beers.map((b) => [b.id, b]));
  const names = new Map(beers.map((b) => [b.id, localizeBeer(b, locale).name]));
  return products.map((p) => {
    const out = localizeProduct(p, locale, t.shop.presentationFor, names);
    const beer = p.beerId ? byId.get(p.beerId) : undefined;
    // Foto heredada de la cerveza: su alt traducido, salvo que la presentación tenga uno propio.
    if (beer && out.image && out.image.src === beer.image.src && !p.translations?.[locale as "en"]?.imageAlt) {
      out.image = { ...out.image, alt: localizeBeer(beer, locale).image.alt };
    }
    return out;
  });
}

/** Todas las presentaciones con sus traducciones. Si la base falla, cae a `content/` (precios "por confirmar") en vez de romper la página. */
async function getCatalogAll(): Promise<Product[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);
  if (!hasDatabase()) return contentProducts;
  try {
    return await queryCatalog();
  } catch (err) {
    await reportError({ source: "server", scope: "catalog", error: err });
    return contentProducts;
  }
}

/** Para cobrar. Sin caché y sin respaldo: si la base falla, lanza (el checkout no debe cobrar a ciegas). */
export async function getCatalogFresh(): Promise<Product[]> {
  if (!hasDatabase()) return contentProducts;
  return queryCatalog();
}

interface BeerRow {
  id: string;
  slug: string;
  name: string;
  style: string;
  line: string | null;
  flavor: string | null;
  tastes: string[] | null;
  tone: string | null;
  tagline: string;
  description: string;
  translations: unknown;
  specs: Beer["specs"] | null;
  notes: BeerNote[];
  ingredients: BeerNote[];
  pairings: BeerNote[];
  serving: string;
  image: Beer["image"] | null;
  status: Beer["status"];
}

/** Lo que la base no tenga (specs, imagen) se toma de `content/beers.ts` si existe la misma cerveza. */
const toBeer = (r: BeerRow): Beer => {
  const base = contentBeers.find((b) => b.id === r.id);
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    style: r.style,
    tagline: r.tagline,
    description: r.description,
    specs: r.specs ?? base?.specs ?? { abv: 0, ibu: 0, srm: 0, volumeMl: 355 },
    notes: r.notes,
    ingredients: r.ingredients,
    pairings: r.pairings,
    serving: r.serving,
    image: r.image ?? base?.image ?? contentBeers[0].image,
    status: r.status,
    line: r.line,
    flavor: r.flavor,
    tastes: r.tastes ?? [],
    tone: r.tone,
    translations: parseBeerTranslations(r.translations, r),
  };
};

async function queryBeers(): Promise<Beer[]> {
  const rows = await db()<BeerRow[]>`
    select id, slug, name, style, line, flavor, tastes, tone, tagline, description, specs, notes, ingredients, pairings,
           serving, image, status, translations
    from beers where status <> 'hidden'
    order by sort_order, name`;
  return rows.map(toBeer);
}

/** Cervezas visibles (a la venta y próximamente), en un idioma. */
export async function getBeers(locale: Locale = DEFAULT_LOCALE): Promise<Beer[]> {
  return (await getBeersAll()).map((b) => localizeBeer(b, locale));
}

/** Cervezas con sus traducciones. Mismo caché y misma etiqueta que el catálogo. */
async function getBeersAll(): Promise<Beer[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);
  if (!hasDatabase()) return contentBeers;
  try {
    const rows = await queryBeers();
    return rows.length ? rows : contentBeers;
  } catch (err) {
    await reportError({ source: "server", scope: "catalog", error: err });
    return contentBeers;
  }
}

/** El slug es el mismo en los dos idiomas (/tienda/mezquite-stout, /en/shop/mezquite-stout). */
export async function getBeerBySlug(slug: string, locale: Locale = DEFAULT_LOCALE): Promise<Beer | undefined> {
  return (await getBeers(locale)).find((b) => b.slug === slug);
}

/** Tienda abierta o en pausa (lo decide el dueño en el panel). Mismo caché y etiqueta que el catálogo. */
export async function getStoreStatus(): Promise<StoreStatus> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);
  if (!hasDatabase()) return { ...STORE_OPEN, deliveryMinUnits: site.delivery.minUnits };
  try {
    const [status, zones] = await Promise.all([readStoreStatus(), listActiveZones()]);
    const mins = zones.filter((z) => z.kind === "delivery").map((z) => z.min_units ?? 0);
    return { ...status, deliveryMinUnits: mins.length ? Math.min(...mins) || null : null };
  } catch (err) {
    await reportError({ source: "server", scope: "catalog", error: err });
    return STORE_OPEN;
  }
}

/** Cervezas + presentaciones + estado de la tienda, lo que necesita cualquier vitrina (agrupar con `buildListing`). */
export async function getStorefront(locale: Locale = DEFAULT_LOCALE): Promise<{ beers: Beer[]; products: Product[]; store: StoreStatus }> {
  const [beers, products, store] = await Promise.all([getBeers(locale), getCatalog(locale), getStoreStatus()]);
  return { beers, products, store };
}
