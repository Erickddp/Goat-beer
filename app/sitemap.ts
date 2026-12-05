import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/config";
import { getBeers } from "@/lib/catalog/server";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const beers = await getBeers();
  return [
    { url: `${base}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${base}/tienda`, changeFrequency: "weekly", priority: 0.9 },
    ...beers.map((b) => ({ url: `${base}/tienda/${b.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${base}/terminos`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/aviso-de-privacidad`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
