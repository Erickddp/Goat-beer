import type { Metadata } from "next";
import BeerPage from "@/components/pages/BeerPage";
import { getBeerBySlug, getBeers } from "@/lib/catalog/server";
import { siteUrl } from "@/lib/config";
import { LOCALE_META, pathFor } from "@/lib/i18n/config";
import { absoluteUrl } from "@/lib/seo/jsonld";
import { pageAlternates } from "@/lib/seo/metadata";

const LOCALE = "en" as const;

export async function generateStaticParams() {
  // Las cervezas nuevas del panel se generan en su primera visita.
  return (await getBeers(LOCALE)).map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps<"/en/shop/[slug]">): Promise<Metadata> {
  const beer = await getBeerBySlug((await params).slug, LOCALE);
  if (!beer) return {};
  const alternates = pageAlternates(LOCALE, "beer", beer.slug);
  return {
    // El layout agrega " · Drunk G.O.A.T. Brewery" con su plantilla.
    title: beer.name,
    description: beer.tagline,
    alternates,
    openGraph: {
      title: beer.name,
      description: beer.tagline,
      url: pathFor(LOCALE, "beer", beer.slug),
      locale: LOCALE_META[LOCALE].og,
      images: [{ url: absoluteUrl(beer.image.src, siteUrl()), alt: beer.image.alt }],
    },
  };
}

export default function Page({ params }: PageProps<"/en/shop/[slug]">) {
  return <BeerPage locale={LOCALE} slug={params.then((p) => p.slug)} />;
}
