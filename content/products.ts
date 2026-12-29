/**
 * Catálogo base. Con DATABASE_URL, el sitio lee de la base de datos (`lib/catalog/server.ts`)
 * y este archivo sirve de semilla (`npm run db:seed`) y de respaldo; sin ella, es la fuente de datos.
 * Mantener la forma de `Product`: los componentes dependen de ella.
 * Precios: `null` = por confirmar con el cliente (la UI muestra "Precio por confirmar").
 */

import type { PriceTier } from "../lib/catalog/tiers.ts";
import type { ProductTranslation, Translations } from "../lib/catalog/localize.ts";

export type ProductStatus = "available" | "coming-soon";

export type Currency = "MXN";

export interface BeerSpecs {
  /** Alcohol por volumen, en % */
  abv: number;
  /** International Bitterness Units */
  ibu: number;
  /** Standard Reference Method (color) */
  srm: number;
  /** Volumen por botella, en ml */
  volumeMl: number;
}

export interface ProductImage {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  style: string;
  shortDescription: string;
  /** Botellas por unidad de venta (1, 6, 12…) */
  unitsPerPack: number;
  /** Precio en centavos de MXN. `null` mientras el cliente no lo confirme. */
  priceCents: number | null;
  currency: Currency;
  status: ProductStatus;
  featured?: boolean;
  specs?: BeerSpecs;
  image?: ProductImage;
  /** Cerveza a la que pertenece (`content/beers.ts`). Sin valor = surtido, mercancía o próximamente. */
  beerId?: string;
  /** Etiqueta corta para el selector de presentación ("Botella", "Six", "Lata 473 ml"). Sin valor = se deduce de `unitsPerPack`. */
  presentation?: string;
  /** SKU para la futura integración de pagos/inventario */
  sku?: string;
  /**
   * Unidades disponibles para vender (stock − apartado), si el producto lleva inventario.
   * `undefined`/`null` = sin control de stock. Viene de la base de datos; aquí no se llena.
   */
  stock?: number | null;
  /** Precios por volumen (desde N unidades, $X c/u). Ver lib/catalog/tiers.ts. */
  priceTiers?: PriceTier[];
  /** Paquete armable ("arma tu six"): la persona elige las botellas. Ver lib/cart/mix.ts. */
  mix?: MixSpec;
  /** Textos en otros idiomas (lo que falte sale en español). Ver lib/catalog/localize.ts. */
  translations?: Translations<ProductTranslation>;
}

export interface MixOption {
  /** Pieza de inventario (botella de cada cerveza). */
  id: string;
  /** Lo que ve la persona ("Mezquite Stout"). */
  label: string;
  /** Cerveza de la opción, para foto y ficha. */
  beerId?: string;
  /** Botellas libres de esa pieza. `null` = sin control. */
  available: number | null;
  /** Su cerveza está "próximamente": se enseña, pero no entra al carrito. */
  soon?: boolean;
}

export interface MixSpec {
  /** Botellas por paquete (6 en un six). */
  size: number;
  options: MixOption[];
}

const mezquiteStoutSpecs: BeerSpecs = { abv: 6, ibu: 25, srm: 30, volumeMl: 355 };

const bottleImage: ProductImage = {
  // Recorte de hero-bottle-9x16.png (src/1movil.jfif). Fondo negro: se integra con mix-blend-lighten.
  src: "/media/_derived/bottle-cutout.png",
  alt: "Botella ámbar de Mezquite Stout con la etiqueta dorada de la cabra",
  width: 500,
  height: 1500,
};

export const products: Product[] = [
  {
    id: "mezquite-stout-1",
    slug: "mezquite-stout",
    name: "Mezquite Stout",
    style: "Oatmeal Stout con mezquite",
    shortDescription: "Una botella de 355 ml. Para el cafecito de la mañana (dirán los envidiosos).",
    translations: { en: { style: "Oatmeal stout with mesquite", shortDescription: "One 355 ml (12 oz) bottle. For your morning coffee (or so the haters will say)." } },
    unitsPerPack: 1,
    priceCents: 6000, // cliente, 2026-12-22
    currency: "MXN",
    status: "available",
    featured: true,
    specs: mezquiteStoutSpecs,
    image: bottleImage,
    sku: "DG-MS-355-1",
    beerId: "mezquite-stout",
  },
  {
    id: "mezquite-stout-6",
    slug: "mezquite-stout-six-pack",
    name: "Mezquite Stout · Six pack",
    style: "Oatmeal Stout con mezquite",
    shortDescription: "Seis botellas. Una para ti y cinco para presumir.",
    translations: { en: { name: "Mezquite Stout · Six-pack", style: "Oatmeal stout with mesquite", shortDescription: "Six bottles. One for you and five to show off." } },
    unitsPerPack: 6,
    priceCents: null,
    currency: "MXN",
    status: "available",
    specs: mezquiteStoutSpecs,
    image: bottleImage,
    sku: "DG-MS-355-6",
    beerId: "mezquite-stout",
  },
  {
    id: "mezquite-stout-12",
    slug: "mezquite-stout-caja-12",
    name: "Mezquite Stout · Caja de 12",
    style: "Oatmeal Stout con mezquite",
    shortDescription: "Doce botellas. La carne asada del domingo ya tiene invitada de honor.",
    translations: { en: { name: "Mezquite Stout · 12-pack", style: "Oatmeal stout with mesquite", shortDescription: "Twelve bottles. Sunday's carne asada just found its guest of honor." } },
    unitsPerPack: 12,
    priceCents: null,
    currency: "MXN",
    status: "available",
    specs: mezquiteStoutSpecs,
    image: bottleImage,
    sku: "DG-MS-355-12",
    beerId: "mezquite-stout",
  },
  {
    // Cliente, 2026-12-27: "el 12" se vende surtido, 2 o 3 botellas por estilo según lo que quiera probar la persona.
    // Precio por confirmar (¿12 × $60 o con descuento?): mientras sea null se pide por DM y no se cobra en línea.
    id: "caja-12-surtida",
    slug: "caja-12-surtida",
    name: "Caja de 12 surtida",
    style: "Tú eliges los estilos",
    shortDescription: "Doce botellas a tu gusto: dos o tres de cada estilo, o más de la que ya sabes que te gusta.",
    translations: {
      en: {
        name: "Mixed 12-pack",
        style: "You pick the styles",
        shortDescription: "Twelve bottles your way: two or three of each style, or more of the one you already love.",
        imageAlt: "Amber bottles with the golden goat label",
      },
    },
    unitsPerPack: 12,
    priceCents: null,
    currency: "MXN",
    status: "available",
    image: { ...bottleImage, alt: "Botellas ámbar con la etiqueta dorada de la cabra" },
    sku: "DG-SUR-355-12",
    mix: {
      size: 12,
      options: [
        { id: "mezquite-stout-355", label: "Mezquite Stout", beerId: "mezquite-stout", available: null },
        { id: "goat-ipa-355", label: "GOAT IPA", beerId: "goat-ipa", available: null, soon: true },
        { id: "tex-mex-lager-355", label: "Tex-Mex Lager", beerId: "tex-mex-lager", available: null, soon: true },
        { id: "blonde-melon-355", label: "Blonde Ale de Melón", beerId: "blonde-melon", available: null, soon: true },
      ],
    },
  },
];

/**
 * Inventario por pieza física. Cada presentación dice cuántas piezas consume (`productComponents`):
 * así la botella suelta, el six, la caja y un futuro pack surtido comparten las mismas existencias.
 * La semilla crea las piezas sin control de stock (null); el negocio pone existencias en el panel.
 */
export interface InventoryItemSeed {
  id: string;
  name: string;
  unit: string;
}

export const inventoryItems: InventoryItemSeed[] = [
  { id: "mezquite-stout-355", name: "Mezquite Stout 355 ml", unit: "botella" },
  { id: "goat-ipa-355", name: "GOAT IPA 355 ml", unit: "botella" },
  { id: "tex-mex-lager-355", name: "Tex-Mex Lager 355 ml", unit: "botella" },
  { id: "blonde-melon-355", name: "Blonde Ale de Melón 355 ml", unit: "botella" },
];

/** Receta de cada producto: piezas por unidad vendida. Producto sin receta = sin control de stock (los armables apartan cada botella elegida). */
export const productComponents: Record<string, { itemId: string; quantity: number }[]> = {
  "mezquite-stout-1": [{ itemId: "mezquite-stout-355", quantity: 1 }],
  "mezquite-stout-6": [{ itemId: "mezquite-stout-355", quantity: 6 }],
  "mezquite-stout-12": [{ itemId: "mezquite-stout-355", quantity: 12 }],
};

export const getProduct = (id: string) => products.find((p) => p.id === id);

export const formatPrice = (cents: number | null, currency: Currency = "MXN") =>
  cents === null
    ? null
    : new Intl.NumberFormat("es-MX", { style: "currency", currency }).format(cents / 100);
