import type { MetadataRoute } from "next";
import { indexable, siteUrl } from "@/lib/config";

/** Mientras SITE_INDEXABLE no sea "1" (preview), nadie indexa el sitio. */
export default function robots(): MetadataRoute.Robots {
  if (!indexable()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/pedido/", "/en/order/"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
