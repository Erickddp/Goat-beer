"use client";

import type { Product } from "@/content/products";
import type { BeerListing } from "@/lib/catalog/listing";
import { usePresentation } from "@/lib/catalog/use-listing";
import ProductCard from "./ProductCard";
import PresentationPicker from "./PresentationPicker";

/**
 * Una tarjeta por cerveza con selector de presentación. Capa delgada a propósito: la lógica vive en
 * `listing.ts` + `usePresentation`, así un rediseño cambia este archivo y nada más.
 */
export default function BeerCard({ listing }: { listing: BeerListing }) {
  const { product, options, select } = usePresentation(listing);
  const { beer } = listing;
  // Cerveza "próximamente" sin presentaciones todavía: tarjeta de anuncio con su ficha.
  const shown: Product = product ?? {
    id: beer.id,
    slug: beer.slug,
    name: beer.name,
    style: beer.style,
    shortDescription: beer.tagline,
    unitsPerPack: 1,
    priceCents: null,
    currency: "MXN",
    status: "coming-soon",
    specs: beer.specs,
    image: beer.image,
    beerId: beer.id,
  };
  return (
    <ProductCard
      product={shown}
      title={beer.name}
      description={beer.tagline || shown.shortDescription}
      picker={
        options.length > 1 ? (
          <PresentationPicker options={options} value={product?.id ?? null} onChange={select} />
        ) : null
      }
    />
  );
}
