import { getBeers } from "@/lib/catalog/server";
import type { Locale } from "@/lib/i18n/config";
import { getPublishedReviews } from "@/lib/reviews/server";
import Reviews from "./Reviews";

/** Reseñas aprobadas en el panel, desde la primera. Sin ninguna, la invitación a dejar la primera. */
export default async function ReviewsSection({ locale }: { locale: Locale }) {
  const [items, beers] = await Promise.all([getPublishedReviews(), getBeers(locale)]);
  return <Reviews items={items} beers={beers.map((b) => ({ id: b.id, name: b.name }))} />;
}
