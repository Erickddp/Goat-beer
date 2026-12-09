/** Convierte la respuesta de la API de Instagram en posts del sitio. Puro: se prueba con `node --test`. */
import type { InstagramPost } from "../../content/instagram.ts";

export interface GraphMedia {
  id: string;
  caption?: string;
  media_type: InstagramPost["mediaType"];
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp?: string;
}

/** Primera línea del caption, sin hashtags, para el `alt` y el texto al pasar el cursor. */
export function cleanCaption(caption = ""): string {
  const first = caption.split("\n").find((l) => l.trim()) ?? "";
  return first.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/\s+/g, " ").trim().slice(0, 140);
}

export function mapMedia(items: GraphMedia[], handle: string): InstagramPost[] {
  return items
    .map((m): InstagramPost | null => {
      const image = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url;
      if (!image || !m.permalink) return null;
      const caption = cleanCaption(m.caption);
      return {
        id: m.id,
        permalink: m.permalink,
        image,
        alt: caption || `Publicación de @${handle} en Instagram`,
        caption: caption || undefined,
        mediaType: m.media_type,
        timestamp: m.timestamp,
      };
    })
    .filter((p): p is InstagramPost => p !== null);
}

