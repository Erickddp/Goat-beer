import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { reviews as contentReviews, type Review } from "@/content/reviews";
import { hasDatabase } from "@/lib/db";
import { queryPublishedReviews } from "./repo";

/** Etiqueta de caché: se invalida al publicar u ocultar una reseña en el panel. */
export const REVIEWS_TAG = "reviews";

/** Reseñas publicadas para la vitrina. Sin base (o si falla), las de `content/reviews.ts` (vacío en la preview). */
export async function getPublishedReviews(): Promise<Review[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(REVIEWS_TAG);
  if (!hasDatabase()) return contentReviews;
  try {
    return await queryPublishedReviews();
  } catch (err) {
    console.error("[reviews] No se pudieron leer las reseñas:", err);
    return contentReviews;
  }
}
