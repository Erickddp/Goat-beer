"use client";

import { useEffect } from "react";
import type { Product } from "@/content/products";
import type { Beer } from "@/content/beers";
import { useCatalog } from "@/lib/catalog/store";
import { useCart } from "@/lib/cart/store";
import type { StoreStatus } from "@/lib/settings";

/** Pasa el catálogo del servidor al navegador y ajusta el carrito guardado (productos retirados, stock). */
export default function CatalogSync({ products, beers, store }: { products: Product[]; beers: Beer[]; store: StoreStatus }) {
  useEffect(() => {
    useCatalog.getState().setProducts(products, beers, store);
    // Si el carrito aún no se lee de localStorage, ajustarlo ahora guardaría uno vacío encima.
    // En ese caso lo ajusta onRehydrateStorage en cuanto termine de leerse.
    if (useCart.persist.hasHydrated()) useCart.getState().reconcile();
  }, [products, beers, store]);
  return null;
}
