/**
 * Instagram de la marca. Única fuente de datos para la sección "En Instagram", el footer y el `sameAs` de Google.
 *
 * Dos formas de llenar la galería:
 * 1. Automática: con `INSTAGRAM_ACCESS_TOKEN` en Vercel, `lib/instagram/server.ts` trae los últimos posts
 *    de la cuenta (Instagram API con inicio de sesión de Instagram; ver docs/instagram.md).
 * 2. A mano: lista abajo en `curatedPosts` los posts que el cliente quiera destacar (foto en public/media/ig/).
 * Si no hay ninguna, la sección muestra un mosaico con las fotos propias de la marca y el botón al perfil.
 */

export interface InstagramPost {
  id: string;
  /** Enlace al post en instagram.com. */
  permalink: string;
  /** Ruta local (/media/ig/…) o URL del CDN de Instagram. */
  image: string;
  alt: string;
  caption?: string;
  mediaType: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  /** ISO 8601. */
  timestamp?: string;
}

export const instagram = {
  handle: "simpleisgreatnessmx",
  profileUrl: "https://www.instagram.com/simpleisgreatnessmx/",
  /** Abre un mensaje directo (DM) a la cuenta, en la app si está instalada. */
  dmUrl: "https://ig.me/m/simpleisgreatnessmx",
  /** Nombre y bio tal como están en el perfil (captura del 2026-12-09). */
  displayName: "Drunk G.O.A.T Brewery",
  bio: ["Cerveza artesanal bien hecha en la frontera.", "Cd Juarez/El Paso 🇲🇽🇺🇸", "Small batches. Bold character.", "🐐 Simple is Greatness"],
  linkInBio: "https://linktr.ee/Simpleisgreatnessmx",
  /** Historias destacadas del perfil, para referencia del contenido. */
  highlights: ["Bierstacheln", "Beer science"],
  /** Reels de reseña (cuenta aliada @cienciacervecera.2026) para enlazar desde el sitio. */
  featuredReels: [
    { title: "Mezquite Stout", url: "https://www.instagram.com/reel/Dga3qwKiwyH/" },
    { title: "Blonde Ale de Melón", url: "https://www.instagram.com/reel/Dga38CsCJBV/" },
    { title: "Mezquite Stout · Cata a fondo", url: "https://www.instagram.com/p/DgoTievGAbJ/" },
  ],
  /** Cuántos posts mostrar como máximo. */
  limit: 5,
  /** Posts destacados a mano (se usan cuando no hay token o la API falla). */
  curatedPosts: [] as InstagramPost[],
  /**
   * Fotos propias para la galería mientras no haya posts. Ninguna se presenta como post real.
   * Las del cliente (2026-12-22) van editadas solo en luz, recorte y fondo. `altKey` apunta a
   * `instagram.moodboardAlts` de cada idioma. El orden es el de la galería.
   */
  moodboard: [
    { src: "/media/fotos/torre-de-barril.jpg", width: 1200, height: 1200, altKey: 0 },
    { src: "/media/fotos/burbujas.jpg", width: 720, height: 960, altKey: 7 },
    { src: "/media/beers/goat-ipa.jpg", width: 800, height: 1600, altKey: 8 },
    { src: "/media/fotos/tarro-escarchado.jpg", width: 1200, height: 1200, altKey: 3 },
    { src: "/media/fotos/manija-cabra.jpg", width: 800, height: 1000, altKey: 5 },
    { src: "/media/glass-foam.png", width: 1792, height: 2400, altKey: 10 },
    { src: "/media/fotos/tarro-en-barra.jpg", width: 1200, height: 1387, altKey: 1 },
    { src: "/media/fotos/espuma-ipa.jpg", width: 720, height: 720, altKey: 6 },
    { src: "/media/beers/tex-mex-lager.jpg", width: 600, height: 1200, altKey: 9 },
    { src: "/media/fotos/copa-ambar.jpg", width: 1200, height: 1200, altKey: 2 },
    { src: "/media/ingredients.png", width: 2752, height: 1536, altKey: 4 },
  ],
} as const;
