/**
 * Reseñas. Las reales viven en la base y se aprueban en el panel; sin ninguna, el home invita a dejar la primera.
 * No inventar nombres ni testimonios que parezcan reales.
 */

export type ReviewSource = "web" | "google" | "facebook" | "instagram" | "whatsapp";

export interface Review {
  id: string;
  productId: string;
  /** Nombre como lo autorizó la persona (p. ej. "Ana R."). */
  authorName: string;
  /** 1 a 5 */
  rating: 1 | 2 | 3 | 4 | 5;
  body: string;
  /** ISO 8601 */
  createdAt: string;
  source: ReviewSource;
  verifiedPurchase?: boolean;
  city?: string;
  /** Cerveza que reseña. */
  beerId?: string;
  /** Usuario de Instagram que la persona quiso mostrar, sin @. */
  instagram?: string;
  photo?: { src: string; width: number; height: number };
  avatarSrc?: string;
}

/** Reseñas reales. Se llenan desde CMS/DB cuando existan. */
export const reviews: Review[] = [];
