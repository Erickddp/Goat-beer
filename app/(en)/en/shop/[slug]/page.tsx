import type { Metadata } from "next";
import BeerPage from "@/components/pages/BeerPage";
import { getBeerBySlug, getBeers } from "@/lib/catalog/server";
import { siteUrl } from "@/lib/config";
import { LOCALE_META, pathFor } from "@/lib/i18n/config";
import { absoluteUrl } from "@/lib/seo/jsonld";
import { pageAlternates } from "@/lib/seo/metadata";
import { getDictionary } from "@/lib/i18n/dictionaries";

const LOCALE = "en" as const;

export async function generateStaticParams() {
  // Las cervezas nuevas del panel se generan en su primera visita.
  return (await getBeers(LOCALE)).map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps<"/en/shop/[slug]">): Promise<Metadata> {
  const beer = await getBeerBySlug((await params).slug, LOCALE);
  if (!beer) return {};
  const t = getDictionary(LOCALE);
  // Próxima: se anuncia como tal y comparte la imagen general (su "foto" es solo una silueta).
  const soon = beer.status === "coming-soon";
  const title = soon ? `${beer.name} (${t.shop.beerPage.comingSoon.toLowerCase()})` : beer.name;
  const image = soon
    ? { url: "/og-image.jpg", width: 1200, height: 630, alt: t.meta.ogImageAlt }
    : { url: absoluteUrl(beer.image.src, siteUrl()), alt: beer.image.alt };
  const alternates = pageAlternates(LOCALE, "beer", beer.slug);
  return {
    // El layout agrega " · Drunk G.O.A.T. Brewery" con su plantilla.
    title,
    description: beer.tagline,
    alternates,
    openGraph: {
      title,
      description: beer.tagline,
      url: pathFor(LOCALE, "beer", beer.slug),
      locale: LOCALE_META[LOCALE].og,
      images: [image],
    },
  };
}

export default function Page({ params }: PageProps<"/en/shop/[slug]">) {
  return <BeerPage locale={LOCALE} slug={params.then((p) => p.slug)} />;
}
