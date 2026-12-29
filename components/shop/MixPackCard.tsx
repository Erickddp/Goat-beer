"use client";

import { useState } from "react";
import type { MixListing } from "@/lib/catalog/listing";
import { mixCount, mixSummary, type MixSelection } from "@/lib/cart/mix";
import { MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { useT } from "@/lib/i18n/client";
import ProductCard from "./ProductCard";

/**
 * "Arma tu six": contadores por cerveza hasta llenar el paquete. Capa delgada sobre `MixListing`
 * (lib/catalog/listing.ts); la validación real (tamaño, opciones, inventario) la hace el servidor.
 * Sin precio todavía, la mezcla se pide por DM y puede llevar estilos que aún no salen (con su aviso "Pronto");
 * con precio se paga en línea, y ahí solo entran los que ya están a la venta.
 */
export default function MixPackCard({ listing }: { listing: MixListing }) {
  const t = useT();
  const { product, size, options } = listing;
  const [picked, setMix] = useState<Record<string, number>>({});
  const byDm = product.priceCents === null;
  const pickable = options.filter((o) => !o.soldOut && (byDm || !o.soon));
  // Si el catálogo cambia con la mezcla a medias, lo que ya no se puede elegir deja de contar.
  const onlyPickable = (m: Record<string, number>) =>
    Object.fromEntries(Object.entries(m).filter(([id]) => pickable.some((o) => o.id === id)));
  const mix = onlyPickable(picked);
  // "3 de cada estilo": solo si el reparto es exacto y alcanza de todas.
  const each = pickable.length > 1 && size % pickable.length === 0 ? size / pickable.length : 0;
  const canEven = each > 0 && pickable.every((o) => o.available === null || o.available >= each);
  const total = mixCount(mix);
  const left = size - total;

  const change = (id: string, delta: number) =>
    // Todo se calcula desde el estado más reciente: con toques muy seguidos, `mix` puede ir un paso atrás.
    setMix((prev) => {
      const m = onlyPickable(prev);
      const next = Math.max(0, (m[id] ?? 0) + delta);
      if (delta > 0 && mixCount(m) >= size) return m;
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
        {canEven && (
          <button
            type="button"
            onClick={() => setMix(Object.fromEntries(pickable.map((o) => [o.id, each])))}
            className="mt-3 min-h-11 cursor-pointer rounded-pill border border-gold/40 px-4 text-sm text-foam transition-colors hover:border-gold hover:text-gold"
          >
            {t.shop.mix.even(each)}
          </button>
        )}
        <ul className="mt-3 space-y-2">
          {options.map((o) => {
            const n = mix[o.id] ?? 0;
            const noMore = left === 0 || !pickable.includes(o) || (o.available !== null && n >= o.available);
            return (
              <li key={o.id} className="flex items-center justify-between gap-3">
                <span className={`text-sm ${o.soldOut ? "text-foam-faint line-through" : "text-foam-muted"}`}>
                  {o.label}
                  {o.soldOut && <span className="ml-2 no-underline">· {t.shop.mix.soldOut}</span>}
                  {o.soon && <span className="ml-2 text-xs text-gold">{t.shop.mix.soon}</span>}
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
                    disabled={noMore}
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
        {byDm && options.some((o) => o.soon) && <p className="mt-1 text-xs text-foam-faint">{t.shop.mix.soonNote}</p>}
      </fieldset>
    ) : null;

  return (
    <ProductCard
      product={product}
      picker={picker}
      dmMessage={
        left === 0
          ? t.shop.mix.dmMessage(product.name, mixSummary(mix, Object.fromEntries(options.map((o) => [o.id, o.label]))))
          : undefined
      }
      mix={total > 0 ? (mix as MixSelection) : null}
      onAdded={() => setMix({})}
    />
  );
}
