/**
 * Fichas de cada cerveza (lo que no cambia entre presentaciones: estilo, números, notas, maridajes).
 * Las presentaciones que se venden (botella, six, caja, surtidos) están en `products.ts` y apuntan aquí con `beerId`.
 * Cerveza nueva = una entrada aquí + sus productos + su pieza de inventario (ver docs/plan/escalabilidad.md).
 * La Mezquite Stout reutiliza el copy de las secciones del home para no duplicarlo.
 */
import t from "./i18n/es.ts";
import en from "./i18n/en.ts";
import type { BeerSpecs, ProductImage } from "./products.ts";
import type { BeerTranslation, Translations } from "../lib/catalog/localize.ts";

export interface BeerNote {
  id: string;
  title: string;
  body: string;
}

export interface Beer {
  id: string;
  /** Ruta pública: /tienda/[slug] */
  slug: string;
  name: string;
  style: string;
  /** Una línea con la voz de la marca, para tarjeta y metadatos. */
  tagline: string;
  /** Párrafo de presentación en la página de la cerveza. */
  description: string;
  specs: BeerSpecs;
  /** Notas de cata (madera, humo…). */
  notes: readonly BeerNote[];
  /** Ingredientes destacados. */
  ingredients: readonly BeerNote[];
  /** Con qué se lleva. */
  pairings: readonly BeerNote[];
  /** Temperatura y forma de servir. */
  serving: string;
  image: ProductImage;
  status: "available" | "coming-soon";
  /** Familia de sabores ("Mezquite Stout"): la tienda puede agrupar las cervezas con el mismo `line`. */
  line?: string | null;
  /** Nombre corto del sabor dentro de su línea ("Original", "Café de olla"). */
  flavor?: string | null;
  /** Textos en otros idiomas (lo que falte sale en español). Ver lib/catalog/localize.ts. */
  translations?: Translations<BeerTranslation>;
}

/** Imagen de las cervezas que aún no salen: la silueta de la botella (la UI la muestra como sombra). */
export const comingSoonImage: ProductImage = {
  src: "/media/_derived/bottle-cutout.png",
  alt: "Silueta de botella: próximamente",
  width: 500,
  height: 1500,
};

export const beers: Beer[] = [
  {
    id: "mezquite-stout",
    slug: "mezquite-stout",
    name: "Mezquite Stout",
    style: "Oatmeal Stout con mezquite",
    tagline: "Negra a la vista, rubí a contraluz y con el dulzor de las pechitas de la frontera.",
    description:
      "Una stout de avena hecha con vainas de mezquite tostadas. Maltas oscuras con fondo maderado y ahumado, el dulce peculiar de las pechitas y un cuerpo sedoso que se queda a platicar. Hecha en la frontera, para tomarse sin prisa.",
    specs: { abv: 6, ibu: 25, srm: 30, volumeMl: 355 },
    notes: t.tasting.notes,
    ingredients: t.ingredients.items,
    pairings: t.pairing.items.map(({ id, title, body }) => ({ id, title, body })),
    serving: t.tasting.warmth,
    image: {
      src: "/media/_derived/bottle-cutout.png",
      alt: "Botella ámbar de Mezquite Stout con la etiqueta dorada de la cabra",
      width: 500,
      height: 1500,
    },
    status: "available",
    line: "Mezquite Stout",
    flavor: "Original",
    translations: {
      en: {
        style: "Oatmeal stout with mesquite",
        tagline: "Black at first sight, ruby against the light, with the sweetness of border mesquite pods.",
        description:
          "An oatmeal stout brewed with toasted mesquite pods. Dark malts with a woody, smoky backbone, the peculiar sweetness of the pechitas and a silky body that sticks around for a chat. Born on the border, meant to be sipped slowly.",
        notes: [...en.tasting.notes],
        ingredients: [...en.ingredients.items],
        pairings: en.pairing.items.map(({ id, title, body }) => ({ id, title, body })),
        serving: en.tasting.warmth,
        imageAlt: "Amber bottle of Mezquite Stout with the golden goat label",
      },
    },
  },
  // Próximas: estilos de ejemplo mientras el cliente confirma nombres, recetas y números (ver
  // docs/plan/pendientes-cliente.md). Sin presentaciones ni foto propia: la tienda muestra la silueta y
  // "Próximamente", y su página no enseña números. Specs = objetivo aproximado, no se publican.
  {
    id: "lager-frontera",
    slug: "lager-de-la-frontera",
    name: "Lager de la Frontera",
    style: "Lager mexicana",
    tagline: "Clara, seca y bien fría: la que pide Juárez a las cuatro de la tarde.",
    description:
      "Una lager limpia y ligera para el calor del desierto. Malta pilsner, lúpulo discreto y un final seco que deja lugar para otra. Todavía en el fermentador.",
    specs: { abv: 4.5, ibu: 15, srm: 3, volumeMl: 355 },
    notes: [],
    ingredients: [],
    pairings: [],
    serving: "",
    image: comingSoonImage,
    status: "coming-soon",
    translations: {
      en: {
        name: "Border Lager",
        style: "Mexican lager",
        tagline: "Pale, dry and ice cold: what Juárez asks for at four in the afternoon.",
        description:
          "A clean, light lager for desert heat. Pilsner malt, quiet hops and a dry finish that leaves room for another. Still in the fermenter.",
        imageAlt: "Bottle silhouette: coming soon",
      },
    },
  },
  {
    id: "ipa-desierto",
    slug: "ipa-del-desierto",
    name: "IPA del Desierto",
    style: "West Coast IPA",
    tagline: "Amarga como el sol de julio, con aroma a pino y toronja.",
    description:
      "Una IPA de la costa oeste con acento fronterizo: amargor firme, cuerpo seco y lúpulos de pino y cítrico. Todavía en el fermentador.",
    specs: { abv: 6.5, ibu: 60, srm: 6, volumeMl: 355 },
    notes: [],
    ingredients: [],
    pairings: [],
    serving: "",
    image: comingSoonImage,
    status: "coming-soon",
    translations: {
      en: {
        name: "Desert IPA",
        style: "West Coast IPA",
        tagline: "Bitter as the July sun, with a nose of pine and grapefruit.",
        description:
          "A West Coast IPA with a border accent: firm bitterness, dry body and pine-and-citrus hops. Still in the fermenter.",
        imageAlt: "Bottle silhouette: coming soon",
      },
    },
  },
  {
    id: "ambar-piloncillo",
    slug: "ambar-de-piloncillo",
    name: "Ámbar de Piloncillo",
    style: "Amber ale con piloncillo",
    tagline: "Caramelo de piloncillo y malta tostada, para cuando refresca la noche.",
    description:
      "Una ámbar redonda con piloncillo de cono: caramelo, pan tostado y un amargor que solo acompaña. Todavía en el fermentador.",
    specs: { abv: 5.5, ibu: 25, srm: 14, volumeMl: 355 },
    notes: [],
    ingredients: [],
    pairings: [],
    serving: "",
    image: comingSoonImage,
    status: "coming-soon",
    translations: {
      en: {
        name: "Piloncillo Amber",
        style: "Amber ale with piloncillo",
        tagline: "Piloncillo caramel and toasted malt, for when the night cools down.",
        description:
          "A round amber ale with cone piloncillo: caramel, toasted bread and bitterness that just tags along. Still in the fermenter.",
        imageAlt: "Bottle silhouette: coming soon",
      },
    },
  },
];

export const getBeer = (slug: string) => beers.find((b) => b.slug === slug);
export const getBeerById = (id: string) => beers.find((b) => b.id === id);
