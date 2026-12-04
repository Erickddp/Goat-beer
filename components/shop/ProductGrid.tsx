"use client";

import { useRef, type RefObject } from "react";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { useSectionMotion } from "@/lib/useSectionMotion";
import type { Product } from "@/content/products";
import { useCatalog } from "@/lib/catalog/store";
import ProductCard from "./ProductCard";

/**
 * Rejilla de productos. Entrada "vitrina": cada tarjeta se descubre de abajo
 * hacia arriba (clip-path) mientras sube, en lotes según van entrando.
 */
/** Entrada "vitrina" para cualquier rejilla con elementos `[data-grid-item]`. */
export function useGridReveal(root: RefObject<HTMLElement | null>) {
  useSectionMotion(root, (q) => {
        const items = q("[data-grid-item]");
        gsap.set(items, { clipPath: "inset(100% 0% 0% 0%)", y: 80 });
        ScrollTrigger.batch(items, {
          start: "top 90%",
          once: true,
          onEnter: (batch) =>
            gsap.to(batch, {
              clipPath: "inset(0% 0% 0% 0%)",
              y: 0,
              duration: 1.3,
              ease: "expo.out",
              stagger: 0.1,
              // Quitar el clip al final: el tilt 3D necesita salir del recorte
              onComplete: () => gsap.set(batch, { clearProps: "clipPath" }),
            }),
        });
  });
}

/** Todas las presentaciones como tarjetas sueltas (página de una cerveza). */
export default function ProductGrid({ products: initial, beerId }: { products?: Product[]; beerId?: string }) {
  const root = useRef<HTMLUListElement>(null);
  // El servidor manda el catálogo en el HTML; después se sigue el del store (mismo origen).
  const synced = useCatalog((s) => (s.synced ? s.products : null));
  const all = synced ?? initial ?? [];
  // En la página de una cerveza solo van sus presentaciones (también cuando llega el catálogo del store).
  const products = beerId ? all.filter((p) => p.beerId === beerId) : all;
  useGridReveal(root);

  return (
    <ul ref={root} className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
      {products.map((p) => (
        <li key={p.id} data-grid-item>
          <ProductCard product={p} beerLink={!beerId} />
        </li>
      ))}
    </ul>
  );
}
