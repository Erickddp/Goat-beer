"use client";

import { useRef } from "react";
import type { Product } from "@/content/products";
import type { Beer } from "@/content/beers";
import { useListing } from "@/lib/catalog/use-listing";
import BeerCard from "./BeerCard";
import ProductCard from "./ProductCard";
import MixPackCard from "./MixPackCard";
import { useGridReveal } from "./ProductGrid";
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

/** Vitrina: una tarjeta por cerveza (con selector) y los productos sueltos (surtidos, próximamente). */
export default function ShopGrid({
  beers,
  products,
  limit,
}: {
  beers: Beer[];
  products: Product[];
  limit?: number;
}) {
  const root = useRef<HTMLUListElement>(null);
  const listing = useListing({ beers, products });
  useGridReveal(root);
  const shown = limit ? listing.slice(0, limit) : listing;
  return (
    <>
      <StorePausedNotice className="mb-6" />
      <ul ref={root} className={`grid gap-6 ${COLUMNS[Math.min(shown.length, 4)] ?? COLUMNS[4]}`}>
        {shown.map((l) => (
          <li
            key={l.kind === "beer" ? `beer:${l.beer.id}` : l.product.id}
            data-grid-item
          >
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
    </>
  );
}
