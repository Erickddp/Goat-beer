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
  /** Sabores para la sección "Sabores" de la portada (se editan en el panel). Vacío = los de `flavors.chips` o sus notas. */
  tastes?: readonly string[];
  /** Tono de la cerveza servida, en hex (#c96a1e). Sin él, se calcula. */
  tone?: string | null;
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
    tagline: "Una stout extravagante y única, con el dulzor de las pechitas de mezquite.",
    description:
      "Una stout de avena hecha con pechitas, las vainas del mezquite. Maltas tostadas con recuerdos a café y cacao amargo, maderas secas, un ahumado sutil y un dulzor parecido al piloncillo suave. Cuerpo sedoso por la avena y espuma densa. Hecha en la frontera, para tomarse sin prisa.",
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
        tagline: "An extravagant, one-of-a-kind stout with the sweetness of mesquite pods.",
        description:
          "An oatmeal stout brewed with pechitas, the pods of the mesquite tree. Roasted malts that recall coffee and bitter cocoa, dry wood, subtle smoke and a sweetness close to soft piloncillo. Silky body from the oats and a dense head. Born on the border, meant to be sipped slowly.",
        notes: [...en.tasting.notes],
        ingredients: [...en.ingredients.items],
        pairings: en.pairing.items.map(({ id, title, body }) => ({ id, title, body })),
        serving: en.tasting.warmth,
        imageAlt: "Amber bottle of Mezquite Stout with the golden goat label",
      },
    },
  },
  // Próximas: los estilos que la marca ya enseña en Instagram (@simpleisgreatnessmx, revisado 2026-12-13).
  // Sin presentaciones ni foto propia: la tienda muestra la silueta y "Próximamente", y su página no enseña
  // números. Specs en 0 = por confirmar con el cliente (no se publican mientras estén en "coming-soon").
  {
    // Ficha del cliente (2026-12-22): 5% y 55 IBU. Color (SRM), precio y fecha de salida siguen por confirmar.
    id: "goat-ipa",
    slug: "goat-ipa",
    name: "GOAT IPA",
    style: "India Pale Ale",
    tagline: "Para los amantes del gusto adquirido: el amargor.",
    description:
      "Una IPA en equilibrio entre el amargor, el dulzor de las maltas caramelo y la sensación alcohólica. Por eso sus 55 IBU no saturan el paladar y resulta una cerveza muy bebible, con sabor a frutas tropicales y leves matices cítricos.",
    specs: { abv: 5, ibu: 55, srm: 0, volumeMl: 355 },
    notes: [
      { id: "amargor", title: "Amargor en equilibrio", body: "55 IBU que se sienten sin saturar el paladar." },
      { id: "maltas", title: "Maltas caramelo", body: "Su dulzor le hace contrapeso al lúpulo." },
      { id: "tropical", title: "Fruta tropical", body: "Maracuyá, mango y papaya." },
      { id: "citricos", title: "Cítricos", body: "Leves matices de lima-limón y naranja." },
    ],
    ingredients: [],
    pairings: [],
    serving: "",
    image: {
      src: "/media/beers/goat-ipa.jpg",
      alt: "Copa de GOAT IPA color ámbar con una corona alta de espuma, recién servida de barril",
      width: 800,
      height: 1600,
    },
    status: "coming-soon",
    translations: {
      en: {
        style: "India Pale Ale",
        tagline: "For lovers of an acquired taste: bitterness.",
        description:
          "An IPA that balances bitterness, caramel malt sweetness and a touch of alcohol warmth. That's why its 55 IBU never overwhelm the palate: it's a very drinkable beer, with tropical fruit flavor and light citrus hints.",
        notes: [
          { id: "amargor", title: "Balanced bitterness", body: "55 IBU you can feel without tiring your palate." },
          { id: "maltas", title: "Caramel malts", body: "Their sweetness is the counterweight to the hops." },
          { id: "tropical", title: "Tropical fruit", body: "Passion fruit, mango and papaya." },
          { id: "citricos", title: "Citrus", body: "Light hints of lemon-lime and orange." },
        ],
        imageAlt: "Glass of amber GOAT IPA with a tall head of foam, freshly poured from the tap",
      },
    },
  },
  {
    // Ficha oficial que mandó el cliente (2026-12-15). En Clamatos Los Suggars se sirve como "Lager de la Casa".
    id: "tex-mex-lager",
    slug: "tex-mex-lager",
    name: "Tex-Mex Lager",
    style: "Tex-Mex Lager",
    tagline: "Cerveza de la frontera.",
    description:
      "De cuerpo ligero y fácil de beber, con aroma y sabor a maíz al estilo Mexican Lager. El arroz le da un final seco y limpio, como el de una American Lager. Ya la sirven de barril como «Lager de la Casa» en Clamatos Los Suggars.",
    specs: { abv: 5, ibu: 13, srm: 0, volumeMl: 355 },
    notes: [],
    ingredients: [],
    pairings: [],
    serving: "",
    image: {
      src: "/media/beers/tex-mex-lager.jpg",
      alt: "Botella de 355 ml de Tex-Mex Lager, dorada, con la etiqueta negra y el óvalo cobrizo de la cabra",
      width: 600,
      height: 1200,
    },
    status: "coming-soon",
    translations: {
      en: {
        style: "Tex-Mex Lager",
        tagline: "A border beer.",
        description:
          "Light-bodied and easy drinking, with the corn aroma and flavor of a Mexican lager. Rice gives it a dry, clean finish, like an American lager. Already on tap as the \"Lager de la Casa\" at Clamatos Los Suggars.",
        imageAlt: "355 ml bottle of Tex-Mex Lager, golden, with the black label and the copper goat oval",
      },
    },
  },
  {
    id: "blonde-melon",
    slug: "blonde-ale-de-melon",
    name: "Blonde Ale de Melón",
    style: "Blonde Ale con melón honeydew",
    tagline: "Dorada, ligera y con un perfil frutal que se aleja de los tonos oscuros.",
    description:
      "Una blonde ale con melón honeydew: amargor suave, aroma frutal y una apariencia que invita a probarla. Nombre final y fecha por confirmar.",
    specs: { abv: 0, ibu: 18, srm: 0, volumeMl: 355 },
    notes: [],
    ingredients: [],
    pairings: [],
    serving: "",
    image: comingSoonImage,
    status: "coming-soon",
    translations: {
      en: {
        name: "Honeydew Blonde Ale",
        style: "Blonde ale with honeydew melon",
        tagline: "Golden, light and fruity, a long way from the dark side.",
        description:
          "A blonde ale with honeydew melon: gentle bitterness, fruity aroma and a look that invites a sip. Final name and date to be confirmed.",
        imageAlt: "Bottle silhouette: coming soon",
      },
    },
  },
];

export const getBeer = (slug: string) => beers.find((b) => b.slug === slug);
export const getBeerById = (id: string) => beers.find((b) => b.id === id);
