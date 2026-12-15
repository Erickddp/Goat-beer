"use client";

import { useRef } from "react";
import type { Product } from "@/content/products";
import type { Beer } from "@/content/beers";
import { useListing } from "@/lib/catalog/use-listing";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor } from "@/lib/i18n/config";
import BeerCard from "./BeerCard";
import ProductCard from "./ProductCard";
import MixPackCard from "./MixPackCard";
import ComingSoonCard from "./ComingSoonCard";

/** Igual a `comingSoonImage` de content/beers.ts (sin importar ese archivo al cliente). */
const SILHOUETTE = "/media/_derived/bottle-cutout.png";
import { useGridReveal } from "./ProductGrid";
import { useSectionMotion } from "@/lib/useSectionMotion";
import { gsap } from "@/lib/gsap";
import StorePausedNotice from "./StorePausedNotice";

/**
 * Columnas según cuántos productos hay: con dos no se estiran a 4 columnas angostas
 * (quedaba un hueco), y con cuatro o más se usa la cuadrícula completa.
 */
const COLUMNS: Record<number, string> = {
  1: "mx-auto max-w-md",
  2: "mx-auto max-w-5xl sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 xl:grid-cols-4",
};

/**
 * Vitrina: arriba lo que se puede comprar (una tarjeta por cerveza con selector, surtidos); abajo, en
 * tarjetas compactas, lo que viene. En celular así la compra queda a un pulgar y no detrás de 3 pantallas
 * de siluetas.
 */
export default function ShopGrid({
  beers,
  products,
  limit,
}: {
  beers: Beer[];
  products: Product[];
  limit?: number;
}) {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLUListElement>(null);
  const listing = useListing({ beers, products });
  useGridReveal(root);
  const soonRoot = useRef<HTMLDivElement>(null);
  // Las que vienen entran en cascada desde la derecha, como botellas que se acomodan en el anaquel.
  useSectionMotion(soonRoot, (q) => {
    gsap.from(q("[data-soon]"), {
      opacity: 0,
      x: 40,
      duration: 0.9,
      stagger: 0.09,
      ease: "expo.out",
      scrollTrigger: { trigger: soonRoot.current, start: "top 85%" },
    });
  });
  const ready = listing.filter((l) => l.status !== "coming-soon");
  const soon = listing.filter((l) => l.status === "coming-soon");
  const shown = limit ? ready.slice(0, limit) : ready;
  return (
    <>
      <StorePausedNotice className="mb-6" />
      {shown.length > 0 && (
        <ul ref={root} className={`grid gap-6 ${COLUMNS[Math.min(shown.length, 4)] ?? COLUMNS[4]}`}>
          {shown.map((l) => (
            <li key={l.kind === "beer" ? `beer:${l.beer.id}` : l.product.id} data-grid-item>
              {l.kind === "beer" ? (
                <BeerCard listing={l} />
              ) : l.kind === "mix" ? (
                <MixPackCard listing={l} />
              ) : (
                <ProductCard product={l.product} />
              )}
            </li>
          ))}
        </ul>
      )}

      {soon.length > 0 && (
        <div ref={soonRoot} className={shown.length > 0 ? "mt-14" : ""}>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
            <h3 className="font-display text-2xl font-light text-foam">{t.shop.soonHeading}</h3>
            <p className="text-sm text-foam-muted">{t.shop.soonBody}</p>
          </div>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {soon.map((l) =>
              l.kind === "beer" ? (
                <li key={`beer:${l.beer.id}`} data-soon>
                  <ComingSoonCard
                    name={l.beer.name}
                    style={l.beer.style}
                    description={l.beer.tagline}
                    href={pathFor(locale, "beer", l.beer.slug)}
                    badge={t.header.soon}
                    photo={l.beer.image.src !== SILHOUETTE ? l.beer.image : null}
                  />
                </li>
              ) : (
                <li key={l.product.id} data-soon>
                  <ComingSoonCard
                    name={l.product.name}
                    style={l.product.style}
                    description={l.product.shortDescription}
                    badge={t.header.soon}
                  />
                </li>
              ),
            )}
          </ul>
        </div>
      )}
    </>
  );
}
