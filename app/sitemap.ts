import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/config";
import { getBeers } from "@/lib/catalog/server";
import { pathFor, type RouteKey } from "@/lib/i18n/config";

type Freq = NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;

/** Una entrada por idioma, cada una con su par en el otro idioma (hreflang). */
function bothLocales(base: string, route: RouteKey, changeFrequency: Freq, priority: number, param?: string): MetadataRoute.Sitemap {
  const es = `${base}${pathFor("es", route, param)}`;
  const en = `${base}${pathFor("en", route, param)}`;
  const alternates = { languages: { "es-MX": es, "en-US": en } };
  return [
    { url: es, changeFrequency, priority, alternates },
    { url: en, changeFrequency, priority: Math.round(priority * 0.9 * 100) / 100, alternates },
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const beers = await getBeers("es");
  return [
    ...bothLocales(base, "home", "monthly", 1),
    ...bothLocales(base, "shop", "weekly", 0.9),
    ...beers.flatMap((b) => bothLocales(base, "beer", "weekly", 0.8, b.slug)),
    ...bothLocales(base, "terms", "yearly", 0.2),
    ...bothLocales(base, "privacy", "yearly", 0.2),
    ...bothLocales(base, "rules", "yearly", 0.3),
  ];
}
