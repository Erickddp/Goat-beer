import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import ProductGrid from "@/components/shop/ProductGrid";
import Order from "@/components/sections/Order";
import type { BeerNote } from "@/content/beers";
import { site } from "@/content/site";
import t from "@/content/i18n/es";
import { getBeerBySlug, getBeers, getCatalog } from "@/lib/catalog/server";
import { config, siteUrl } from "@/lib/config";
import { absoluteUrl, ldJson, productJsonLd } from "@/lib/seo/jsonld";
import { getPublishedReviews, getRatings } from "@/lib/reviews/server";

/** Una página por cerveza: ficha, notas, maridajes y sus presentaciones a la venta. */

export async function generateStaticParams() {
  // Las cervezas nuevas del panel se generan en su primera visita.
  return (await getBeers()).map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps<"/tienda/[slug]">): Promise<Metadata> {
  const beer = await getBeerBySlug((await params).slug);
  if (!beer) return {};
  return {
    // El layout agrega " · Drunk G.O.A.T. Brewery" con su plantilla.
    title: beer.name,
    description: beer.tagline,
    alternates: { canonical: `/tienda/${beer.slug}` },
    openGraph: {
      title: beer.name,
      description: beer.tagline,
      url: `/tienda/${beer.slug}`,
      images: [{ url: absoluteUrl(beer.image.src, siteUrl()), alt: beer.image.alt }],
    },
  };
}

const p = t.shop.beerPage;

/**
 * `params` se lee dentro de <Suspense>: una cerveza dada de alta en el panel después del build se sirve al
 * instante con el esqueleto y se completa en el servidor (ISR con Cache Components); las del build salen completas.
 */
export default function BeerPage({ params }: PageProps<"/tienda/[slug]">) {
  return (
    <main id="contenido" className="flex-1">
      <Suspense fallback={<BeerSkeleton />}>
        <BeerContent params={params} />
      </Suspense>
      <Order />
    </main>
  );
}

function BeerSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto max-w-site animate-pulse px-gutter pb-section pt-32 md:pt-44">
      <div className="h-4 w-40 rounded bg-foam/10" />
      <div className="mt-6 h-16 w-2/3 rounded bg-foam/10" />
      <div className="mt-6 h-24 w-full max-w-xl rounded bg-foam/5" />
    </div>
  );
}

async function BeerContent({ params }: Pick<PageProps<"/tienda/[slug]">, "params">) {
  const beer = await getBeerBySlug((await params).slug);
  if (!beer) notFound();
  const products = (await getCatalog()).filter((x) => x.beerId === beer.id);
  const ids = new Set(products.map((x) => x.id));
  const [ratings, published] = await Promise.all([getRatings(), getPublishedReviews()]);
  const mine = ratings.filter((r) => ids.has(r.productId));
  const count = mine.reduce((a, r) => a + r.count, 0);
  // Estrellas en Google solo con suficientes reseñas reales (las mismas que el home exige para mostrarlas).
  const rating = count >= config.reviewsMinToShow() ? { count, average: mine.reduce((a, r) => a + r.sum, 0) / count } : null;

  const jsonLd = productJsonLd(
    {
      name: beer.name,
      slug: beer.slug,
      description: beer.description,
      image: beer.image.src,
      abv: beer.specs.abv,
      volumeMl: beer.specs.volumeMl,
      offers: products
        .filter((x) => x.status === "available" && x.priceCents !== null && !x.mix)
        .map((x) => ({ sku: x.id, name: x.name, priceCents: x.priceCents!, inStock: x.stock !== 0 })),
      rating,
      reviews: rating
        ? published
            .filter((r) => ids.has(r.productId))
            .map((r) => ({ author: r.authorName, rating: r.rating, body: r.body, date: r.createdAt }))
        : [],
    },
    site,
    siteUrl(),
  );

  const stats = [
    { label: p.abv, value: `${beer.specs.abv}%` },
    { label: p.ibu, value: `${beer.specs.ibu} IBU` },
    { label: p.srm, value: String(beer.specs.srm) },
    { label: p.volume, value: `${beer.specs.volumeMl} ml` },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }}
      />

      <section aria-labelledby="beer-title" className="relative overflow-hidden pb-section pt-32 md:pt-44">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-0 size-[60rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ruby/40 blur-[140px]"
        />
        <div className="relative mx-auto grid max-w-site gap-12 px-gutter lg:grid-cols-[2fr_3fr] lg:items-center">
          <div className="relative mx-auto aspect-[1/2] w-full max-w-[16rem] lg:max-w-xs">
            <div
              aria-hidden
              className="absolute inset-x-0 bottom-0 h-1/3 rounded-full bg-[radial-gradient(ellipse_at_50%_80%,rgb(212_165_55/0.25),transparent_65%)]"
            />
            <Image
              src={beer.image.src}
              alt={beer.image.alt}
              fill
              priority
              sizes="(min-width: 1024px) 20rem, 60vw"
              className="object-contain"
            />
          </div>

          <div>
            <Link href="/tienda" className="inline-flex min-h-11 items-center text-sm text-foam-muted hover:text-foam">
              ← {p.back}
            </Link>
            <p className="mt-4 flex items-center gap-3 text-eyebrow uppercase text-gold">
              <span aria-hidden className="h-px w-10 bg-gold-deep" />
              {beer.style}
            </p>
            <h1 id="beer-title" className="mt-4 font-display text-display-lg font-light text-balance">
              {beer.name}
            </h1>
            <p className="mt-6 max-w-xl text-xl text-foam">{beer.tagline}</p>
            <p className="mt-4 max-w-xl text-foam-muted">{beer.description}</p>

            <dl className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map((s) => (
                <div key={s.label} className="rounded-lg border border-gold/15 bg-stout/60 p-4">
                  <dt className="text-xs uppercase tracking-[0.16em] text-foam-faint">{s.label}</dt>
                  <dd className="mt-1 font-display text-2xl tabular-nums text-gold">{s.value}</dd>
                </div>
              ))}
            </dl>

            {products.length > 0 && (
              <a
                href="#presentaciones"
                className="mt-10 inline-flex min-h-13 items-center rounded-md bg-gold px-6 font-semibold text-ink transition-colors hover:bg-gold-soft"
              >
                {p.presentations}
              </a>
            )}
          </div>
        </div>
      </section>

      <section aria-label={beer.name} className="mx-auto grid max-w-site gap-14 px-gutter pb-section lg:grid-cols-3">
        <NoteList title={p.notes} items={beer.notes} />
        <NoteList title={p.ingredients} items={beer.ingredients} />
        <div>
          <NoteList title={p.pairings} items={beer.pairings} />
          <h2 className="mt-10 text-eyebrow uppercase text-gold">{p.serving}</h2>
          <p className="mt-3 text-foam-muted">{beer.serving}</p>
        </div>
      </section>

      {products.length > 0 && (
        <section
          id="presentaciones"
          aria-labelledby="presentaciones-title"
          className="mx-auto max-w-site scroll-mt-28 px-gutter pb-section"
        >
          <h2 id="presentaciones-title" className="font-display text-display-md font-light">
            {p.presentations}
          </h2>
          <div className="mt-10">
            <ProductGrid products={products} beerId={beer.id} />
          </div>
        </section>
      )}

    </>
  );
}

function NoteList({ title, items }: { title: string; items: readonly BeerNote[] }) {
  return (
    <div>
      <h2 className="text-eyebrow uppercase text-gold">{title}</h2>
      <ul className="mt-5 space-y-5">
        {items.map((n) => (
          <li key={n.id} className="border-l border-gold/25 pl-4">
            <h3 className="font-display text-xl text-foam">{n.title}</h3>
            <p className="mt-1 text-foam-muted">{n.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
