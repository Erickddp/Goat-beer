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
  /** Fotos propias para el mosaico mientras no haya posts. Ninguna se presenta como post real. */
  moodboard: [
    // Fotos del cliente (2026-12-22), editadas en luz, recorte y fondo.
    { src: "/media/fotos/torre-de-barril.jpg", altKey: 0 },
    { src: "/media/fotos/tarro-en-barra.jpg", altKey: 1 },
    { src: "/media/fotos/copa-ambar.jpg", altKey: 2 },
    { src: "/media/fotos/tarro-escarchado.jpg", altKey: 3 },
    { src: "/media/ingredients.png", altKey: 4 },
  ],
} as const;
