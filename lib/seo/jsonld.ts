/**
 * Datos estructurados (schema.org, JSON-LD) para que Google entienda el negocio y los productos.
 * Puro: se prueba con `node --test`. Solo se publica lo que de verdad existe: nada de direcciones,
 * horarios ni calificaciones inventadas (Google penaliza datos que no coinciden con la página).
 */
import type { SiteConfig } from "../../content/site.ts";

type Json = Record<string, unknown>;

/** Textos por idioma (la entidad y sus @id son las mismas en los dos idiomas: es un solo negocio). */
export interface LdLocale {
  /** "es-MX" | "en-US" */
  inLanguage: string;
  /** Descripción del negocio en ese idioma. */
  description?: string;
  /** Ruta del inicio en ese idioma ("/" o "/en"). */
  homePath?: string;
  /** Ruta base de las cervezas ("/tienda/" o "/en/shop/"). */
  beerPath?: string;
}

const ES: LdLocale = { inLanguage: "es-MX", homePath: "/", beerPath: "/tienda/" };

/** Las fotos subidas al panel ya son URL completas (Vercel Blob); las de /public no. */
export const absoluteUrl = (src: string, base: string) => (/^https?:\/\//.test(src) ? src : `${base}${src.startsWith("/") ? "" : "/"}${src}`);

const DAY: Record<string, string> = {
  Mo: "Monday",
  Tu: "Tuesday",
  We: "Wednesday",
  Th: "Thursday",
  Fr: "Friday",
  Sa: "Saturday",
  Su: "Sunday",
};

/**
 * Negocio: `Brewery` (subtipo de LocalBusiness) cuando hay dirección pública; si solo reparte a domicilio,
 * `Organization` con zona de servicio (Google no acepta un negocio local sin dirección).
 */
export function businessJsonLd(site: SiteConfig, base: string, logoPath = "/icon.png", lang: LdLocale = ES): Json {
  const l = site.local;
  const sameAs = site.social.map((s) => s.url).filter((u): u is string => Boolean(u));
  const phone = site.contact.whatsappNumber ? `+${site.contact.whatsappNumber}` : null;
  const local = Boolean(l.streetAddress);
  return {
    "@context": "https://schema.org",
    "@type": local ? "Brewery" : "Organization",
    "@id": `${base}/#negocio`,
    name: site.brand,
    alternateName: site.shortName,
    description: lang.description ?? site.description,
    url: `${base}/`,
    logo: absoluteUrl(logoPath, base),
    image: absoluteUrl("/og-image.jpg", base),
    ...(sameAs.length && { sameAs }),
    ...(phone && { telephone: phone }),
    ...(site.contact.email && { email: site.contact.email }),
    ...(local && {
      address: {
        "@type": "PostalAddress",
        streetAddress: l.streetAddress,
        addressLocality: l.locality,
        addressRegion: l.region,
        ...(l.postalCode && { postalCode: l.postalCode }),
        addressCountry: l.country,
      },
      ...(l.geo && { geo: { "@type": "GeoCoordinates", latitude: l.geo.lat, longitude: l.geo.lng } }),
      ...(l.openingHours.length && {
        openingHoursSpecification: l.openingHours.map((h) => ({
          "@type": "OpeningHoursSpecification",
          dayOfWeek: h.days.map((d) => DAY[d]),
          opens: h.opens,
          closes: h.closes,
        })),
      }),
      ...(l.priceRange && { priceRange: l.priceRange }),
      ...(l.mapsUrl && { hasMap: l.mapsUrl }),
      servesCuisine: lang.inLanguage.startsWith("en") ? "Craft beer" : "Cerveza artesanal",
    }),
    areaServed: l.areaServed.map((name) => ({ "@type": "City", name })),
  };
}

export function websiteJsonLd(site: SiteConfig, base: string, lang: LdLocale = ES): Json {
  const home = lang.homePath ?? "/";
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${base}${home === "/" ? "/" : home}#sitio`,
    name: site.brand,
    url: home === "/" ? `${base}/` : `${base}${home}`,
    inLanguage: lang.inLanguage,
    publisher: { "@id": `${base}/#negocio` },
  };
}

export interface ProductLdInput {
  name: string;
  slug: string;
  description: string;
  image: string;
  abv: number;
  volumeMl: number;
  /** Presentaciones a la venta con precio confirmado. */
  offers: { sku: string; name: string; priceCents: number; inStock: boolean }[];
  /** Solo reseñas reales publicadas (compra verificada). */
  rating: { count: number; average: number } | null;
  reviews: { author: string; rating: number; body: string; date: string }[];
}

/** Ficha de cerveza: con precios por presentación, disponibilidad y estrellas reales si las hay. */
export function productJsonLd(p: ProductLdInput, site: SiteConfig, base: string, lang: LdLocale = ES): Json {
  const en = lang.inLanguage.startsWith("en");
  const url = `${base}${lang.beerPath ?? "/tienda/"}${p.slug}`;
  const offers = p.offers.filter((o) => o.priceCents > 0);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#producto`,
    name: p.name,
    description: p.description,
    category: en ? "Craft beer" : "Cerveza artesanal",
    inLanguage: lang.inLanguage,
    image: absoluteUrl(p.image, base),
    url,
    brand: { "@type": "Brand", name: site.brand },
    manufacturer: { "@id": `${base}/#negocio` },
    additionalProperty: [
      { "@type": "PropertyValue", name: en ? "Alcohol by volume" : "Alcohol", value: `${p.abv}% Alc. Vol.` },
      { "@type": "PropertyValue", name: en ? "Volume" : "Contenido", value: `${p.volumeMl} ml` },
    ],
    ...(offers.length && {
      offers: offers.map((o) => ({
        "@type": "Offer",
        sku: o.sku,
        name: o.name,
        price: (o.priceCents / 100).toFixed(2),
        priceCurrency: "MXN",
        availability: o.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        url,
        seller: { "@id": `${base}/#negocio` },
        areaServed: site.local.areaServed.map((name) => ({ "@type": "City", name })),
      })),
    }),
    ...(p.rating &&
      p.rating.count > 0 && {
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: p.rating.average.toFixed(1),
          reviewCount: p.rating.count,
          bestRating: 5,
          worstRating: 1,
        },
        review: p.reviews.slice(0, 5).map((r) => ({
          "@type": "Review",
          author: { "@type": "Person", name: r.author },
          datePublished: r.date.slice(0, 10),
          reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
          reviewBody: r.body,
        })),
      }),
  };
}

/** `<script type="application/ld+json">` seguro: sin `</script>` posible dentro. */
export const ldJson = (data: Json | Json[]) => JSON.stringify(data).replace(/</g, "\\u003c");
