"use client";

import { useState } from "react";
import type { MixListing } from "@/lib/catalog/listing";
import { mixCount, type MixSelection } from "@/lib/cart/mix";
import { MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { useT } from "@/lib/i18n/client";
import ProductCard from "./ProductCard";

/**
 * "Arma tu six": contadores por cerveza hasta llenar el paquete. Capa delgada sobre `MixListing`
 * (lib/catalog/listing.ts); la validación real (tamaño, opciones, inventario) la hace el servidor.
 */
export default function MixPackCard({ listing }: { listing: MixListing }) {
  const t = useT();
  const { product, size, options } = listing;
  const [mix, setMix] = useState<Record<string, number>>({});
  const total = mixCount(mix);
  const left = size - total;

  const change = (id: string, delta: number) =>
    setMix((m) => {
      const next = Math.max(0, (m[id] ?? 0) + delta);
      if (delta > 0 && total >= size) return m;
      const out = { ...m, [id]: next };
      if (next === 0) delete out[id];
      return out;
    });

  const picker =
    listing.status === "available" ? (
      <fieldset className="mt-4">
        <legend className="flex w-full items-baseline justify-between text-sm">
          <span className="text-foam">{t.shop.mix.title}</span>
          <span aria-live="polite" className={`tabular-nums ${left === 0 ? "text-gold" : "text-foam-faint"}`}>
            {t.shop.mix.progress(total, size)}
          </span>
        </legend>
        <div
          aria-hidden
          className="mt-2 h-1 overflow-hidden rounded-pill bg-foam/10"
        >
          <div className="h-full bg-gold transition-[width] duration-300" style={{ width: `${(total / size) * 100}%` }} />
        </div>
        <ul className="mt-3 space-y-2">
          {options.map((o) => {
            const n = mix[o.id] ?? 0;
            const noMore = left === 0 || (o.available !== null && n >= o.available);
            return (
              <li key={o.id} className="flex items-center justify-between gap-3">
                <span className={`text-sm ${o.soldOut ? "text-foam-faint line-through" : "text-foam-muted"}`}>
                  {o.label}
                  {o.soldOut && <span className="ml-2 no-underline">· {t.shop.mix.soldOut}</span>}
                </span>
                <span className="flex items-center rounded-pill border border-foam/15">
                  <button
                    type="button"
                    onClick={() => change(o.id, -1)}
                    disabled={n === 0}
                    aria-label={t.shop.mix.less(o.label)}
                    className="grid size-10 cursor-pointer place-items-center text-foam-muted hover:text-gold disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <MinusIcon className="size-4" />
                  </button>
                  <span className="w-6 text-center font-display tabular-nums">{n}</span>
                  <button
                    type="button"
                    onClick={() => change(o.id, 1)}
                    disabled={noMore || o.soldOut}
                    aria-label={t.shop.mix.more(o.label)}
                    className="grid size-10 cursor-pointer place-items-center text-foam-muted hover:text-gold disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <PlusIcon className="size-4" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-foam-faint">{left === 0 ? t.shop.mix.complete : t.shop.mix.missing(left)}</p>
      </fieldset>
    ) : null;

  return (
    <ProductCard
      product={product}
      picker={picker}
      mix={total > 0 ? (mix as MixSelection) : null}
      onAdded={() => setMix({})}
    />
  );
}
