import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { reviews as contentReviews, type Review } from "@/content/reviews";
import { hasDatabase } from "@/lib/db";
import { publishedRatings, queryPublishedReviews } from "./repo";
import { reportError } from "@/lib/observability/report";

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
    await reportError({ source: "server", scope: "reviews", error: err });
    return contentReviews;
  }
}

/** Calificaciones reales por presentación, para las estrellas en Google. Vacío si no hay base o falla. */
export async function getRatings(): Promise<{ productId: string; count: number; sum: number }[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(REVIEWS_TAG);
  if (!hasDatabase()) return [];
  try {
    return await publishedRatings();
  } catch (err) {
    await reportError({ source: "server", scope: "reviews", error: err });
    return [];
  }
}
