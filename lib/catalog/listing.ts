/**
 * Vitrina agrupada por cerveza: una entrada por cerveza con sus presentaciones (botella, six, caja…),
 * más los productos sueltos (surtidos, mercancía). Lógica pura, sin UI: la usan la tienda, la página de
 * cada cerveza, `GET /api/catalog` y cualquier diseño futuro. Si cambia el UX, esto no cambia.
 * Imports relativos con extensión .ts para poder probarse con `node --test`.
 */
import type { Beer } from "../../content/beers.ts";
import type { MixOption, Product } from "../../content/products.ts";
import type { PriceTier } from "./tiers.ts";

export interface PresentationOption {
  productId: string;
  /** "Botella", "Six", "Caja de 12" o la etiqueta que el negocio ponga. */
  label: string;
  unitsPerPack: number;
  priceCents: number | null;
  /** Precio por botella, para comparar presentaciones. */
  unitPriceCents: number | null;
  /** % que se ahorra por botella contra la presentación más chica con precio (0 si nada). */
  savingsPct: number;
  /** null = sin control de stock. */
  stock: number | null;
  soldOut: boolean;
  status: Product["status"];
  /** Precios por volumen de esta presentación ("desde 2: $330 c/u"). */
  tiers: PriceTier[];
}

export type ListingStatus = "available" | "sold-out" | "coming-soon";

export interface BeerListing {
  kind: "beer";
  beer: Beer;
  options: PresentationOption[];
  /** Los productos de esas opciones, en el mismo orden (lo que se agrega al carrito). */
  products: Product[];
  /** La que se muestra al cargar: la destacada, si no la más chica que se pueda comprar. */
  defaultProductId: string | null;
  /** "Desde $X" (la presentación más barata a la venta). */
  fromPriceCents: number | null;
  status: ListingStatus;
}

export interface ProductListing {
  kind: "product";
  product: Product;
  status: ListingStatus;
}

/** Paquete armable ("arma tu six"): se elige cuántas de cada cerveza hasta llenar `size`. */
export interface MixListing {
  kind: "mix";
  product: Product;
  size: number;
  /** Opciones a la venta, con botellas libres (null = sin control) y si ya no alcanza ni una. */
  options: (MixOption & { soldOut: boolean })[];
  tiers: PriceTier[];
  status: ListingStatus;
}

export type Listing = BeerListing | ProductListing | MixListing;

/** Etiqueta por defecto según cuántas botellas trae. */
export function presentationLabel(p: Pick<Product, "presentation" | "unitsPerPack">): string {
  if (p.presentation?.trim()) return p.presentation.trim();
  if (p.unitsPerPack === 1) return "Botella";
  if (p.unitsPerPack === 6) return "Six";
  if (p.unitsPerPack === 4) return "Four pack";
  return `Caja de ${p.unitsPerPack}`;
}

const purchasable = (p: Product) => p.status === "available" && (p.stock == null || p.stock >= 1);

function toOption(p: Product, baseUnitPrice: number | null): PresentationOption {
  const unit = p.priceCents === null ? null : Math.round(p.priceCents / p.unitsPerPack);
  const savings =
    unit !== null && baseUnitPrice !== null && baseUnitPrice > 0 && unit < baseUnitPrice
      ? Math.round(((baseUnitPrice - unit) / baseUnitPrice) * 100)
      : 0;
  return {
    productId: p.id,
    label: presentationLabel(p),
    unitsPerPack: p.unitsPerPack,
    priceCents: p.priceCents,
    unitPriceCents: unit,
    savingsPct: savings,
    stock: p.stock ?? null,
    soldOut: p.status === "available" && p.stock != null && p.stock < 1,
    status: p.status,
    tiers: p.priceTiers ?? [],
  };
}

/** Presentaciones de una cerveza, de la más chica a la más grande (desempata el orden del catálogo). */
export function beerOptions(beerId: string, products: readonly Product[]): PresentationOption[] {
  const own = products
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.beerId === beerId)
    .sort((a, b) => a.p.unitsPerPack - b.p.unitsPerPack || a.i - b.i)
    .map(({ p }) => p);
  const base = own.find((p) => p.priceCents !== null);
  const baseUnit = base ? base.priceCents! / base.unitsPerPack : null;
  return own.map((p) => toOption(p, baseUnit));
}

export function buildBeerListing(beer: Beer, products: readonly Product[]): BeerListing {
  const options = beerOptions(beer.id, products);
  const own = products.filter((p) => p.beerId === beer.id);
  const buyable = own.filter(purchasable);
  const featured = buyable.find((p) => p.featured);
  const smallest = options.find((o) => !o.soldOut && o.status === "available");
  const prices = buyable.map((p) => p.priceCents).filter((c): c is number => c !== null);
  const status: ListingStatus =
    beer.status === "coming-soon" || own.every((p) => p.status !== "available")
      ? "coming-soon"
      : buyable.length === 0
        ? "sold-out"
        : "available";
  const byId = new Map(own.map((p) => [p.id, p]));
  return {
    kind: "beer",
    beer,
    options,
    products: options.map((o) => byId.get(o.productId)!),
    defaultProductId: featured?.id ?? smallest?.productId ?? options[0]?.productId ?? null,
    fromPriceCents: prices.length ? Math.min(...prices) : null,
    status,
  };
}

/**
 * Vitrina completa: cervezas en su orden, después productos sin cerveza (surtidos, mercancía,
 * "próximamente"). Las cervezas próximamente van al final aunque no tengan presentaciones.
 * Una cerveza a la venta sin ninguna presentación no se muestra (no habría qué agregar).
 */
export function buildListing(beers: readonly Beer[], products: readonly Product[]): Listing[] {
  const known = new Set(beers.map((b) => b.id));
  const beerListings = beers
    .map((b) => buildBeerListing(b, products))
    .filter((l) => l.options.length > 0 || l.beer.status === "coming-soon");
  const loose: (ProductListing | MixListing)[] = products
    .filter((p) => !p.beerId || !known.has(p.beerId))
    .map((p): ProductListing | MixListing => {
      const status: ListingStatus = p.status !== "available" ? "coming-soon" : purchasable(p) ? "available" : "sold-out";
      if (!p.mix) return { kind: "product", product: p, status };
      return {
        kind: "mix",
        product: p,
        size: p.mix.size,
        options: p.mix.options.map((o) => ({ ...o, soldOut: !o.soon && o.available !== null && o.available < 1 })),
        tiers: p.priceTiers ?? [],
        // Sin opciones que vender (o sin botellas para llenar uno) no se puede armar.
        status: status === "available" && !p.mix.options.some((o) => !o.soon) ? "sold-out" : status,
      };
    });
  const rank = (l: Listing) => (l.status === "coming-soon" ? 2 : l.kind === "beer" ? 0 : 1);
  return [...beerListings, ...loose]
    .map((l, i) => ({ l, i }))
    .sort((a, b) => rank(a.l) - rank(b.l) || a.i - b.i)
    .map(({ l }) => l);
}

/** Sabores agrupados por línea, para un selector de sabor. Las cervezas sin línea forman su propio grupo. */
export function groupByLine(listings: readonly Listing[]): { line: string; beers: BeerListing[] }[] {
  const groups = new Map<string, BeerListing[]>();
  for (const l of listings) {
    if (l.kind !== "beer") continue;
    const key = l.beer.line?.trim() || l.beer.name;
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  return [...groups].map(([line, beers]) => ({ line, beers }));
}

/** Producto que corresponde a una opción elegida (o el de por defecto). */
export function selectedProduct(listing: BeerListing, productId?: string | null): Product | null {
  const id = productId && listing.options.some((o) => o.productId === productId) ? productId : listing.defaultProductId;
  return listing.products.find((p) => p.id === id) ?? null;
}
