import { getBeers } from "@/lib/catalog/server";
import type { Locale } from "@/lib/i18n/config";
import Flavors from "./Flavors";

/** Todas las cervezas de la casa (las que se venden y las que vienen), con lo que edite el panel. */
export default async function FlavorsSection({ locale }: { locale: Locale }) {
  const beers = await getBeers(locale);
  if (beers.length < 2) return null;
  return <Flavors beers={beers} />;
}
