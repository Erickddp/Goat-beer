import type { Metadata } from "next";
import { site } from "@/content/site";
import { indexable, siteUrl } from "@/lib/config";
import { LOCALE_META, LOCALES, languageAlternates, pathFor, type Locale, type RouteKey } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

/** Metadata del layout raíz de cada idioma: título con plantilla, Open Graph en su idioma y robots. */
export function rootMetadata(locale: Locale): Metadata {
  const t = getDictionary(locale);
  const title = t.meta.title;
  const og = LOCALE_META[locale].og;
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: title, template: `%s · ${site.brand}` },
    description: t.site.description,
    applicationName: site.brand,
    // iPhone: abrir a pantalla completa al agregarla a inicio (el ícono sale de app/apple-icon.png).
    appleWebApp: { capable: true, title: "Drunk G.O.A.T.", statusBarStyle: "black-translucent" },
    keywords: [...t.meta.keywords],
    openGraph: {
      type: "website",
      locale: og,
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => LOCALE_META[l].og),
      siteName: site.brand,
      title,
      description: t.site.description,
      url: pathFor(locale, "home"),
      images: [
        // Derivada de public/media/hero-bottle-16x9.png (1200×630, ~100 KB)
        { url: "/og-image.jpg", width: 1200, height: 630, alt: t.meta.ogImageAlt },
      ],
    },
    twitter: { card: "summary_large_image", title, description: t.site.description, images: ["/og-image.jpg"] },
    // Preview para el cliente: que no se indexe hasta producción (SITE_INDEXABLE=1 al lanzar)
    robots: indexable() ? { index: true, follow: true } : { index: false, follow: false },
  };
}

/** canonical + hreflang de una página con versión en los dos idiomas. */
export function pageAlternates(locale: Locale, route: RouteKey, param?: string): NonNullable<Metadata["alternates"]> {
  return { canonical: pathFor(locale, route, param), languages: languageAlternates(route, param) };
}
