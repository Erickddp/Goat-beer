import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/config";
import { beers } from "@/content/beers";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return [
    { url: `${base}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${base}/tienda`, changeFrequency: "weekly", priority: 0.9 },
    ...beers.map((b) => ({ url: `${base}/tienda/${b.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${base}/terminos`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/aviso-de-privacidad`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
