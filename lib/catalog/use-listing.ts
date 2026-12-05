"use client";

/**
 * Hooks sin diseño para cualquier vitrina: la UI decide cómo se ve, esto decide qué hay y qué se elige.
 * - `useListing(server?)`: vitrina agrupada por cerveza con el catálogo vigente (servidor → store).
 * - `usePresentation(listing)`: presentación elegida de una cerveza (botella, six, caja…).
 */
import { useMemo, useState } from "react";
import type { Product } from "@/content/products";
import type { Beer } from "@/content/beers";
import { useCatalog } from "./store";
import { buildListing, selectedProduct, type BeerListing, type Listing } from "./listing";

export function useListing(server?: { beers: Beer[]; products: Product[] }, filter?: (l: Listing) => boolean): Listing[] {
  // El HTML sale con lo que mandó el servidor; ya en el navegador se sigue el store (mismo origen).
  const synced = useCatalog((s) => s.synced);
  const products = useCatalog((s) => s.products);
  const beers = useCatalog((s) => s.beers);
  const src = synced || !server ? { beers, products } : server;
  return useMemo(() => {
    const all = buildListing(src.beers, src.products);
    return filter ? all.filter(filter) : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `filter` suele ser una función en línea
  }, [src.beers, src.products]);
}

export function usePresentation(listing: BeerListing) {
  const [chosen, setChosen] = useState<string | null>(null);
  const product = selectedProduct(listing, chosen);
  const option = listing.options.find((o) => o.productId === product?.id) ?? null;
  return { product, option, options: listing.options, select: setChosen };
}
