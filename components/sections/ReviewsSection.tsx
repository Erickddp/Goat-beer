import { getPublishedReviews } from "@/lib/reviews/server";
import { config } from "@/lib/config";
import Reviews from "./Reviews";

/** Reseñas aprobadas en el panel. Hasta tener `REVIEWS_MIN_TO_SHOW` (3) se ven las tarjetas "Ejemplo". */
export default async function ReviewsSection() {
  const items = await getPublishedReviews();
  return <Reviews items={items} minToShow={config.reviewsMinToShow()} />;
}
