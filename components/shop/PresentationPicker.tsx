"use client";

import { useId } from "react";
import { formatPrice } from "@/content/products";
import type { PresentationOption } from "@/lib/catalog/listing";
import t from "@/content/i18n/es";

/**
 * Selector de presentación (botella, six, caja…). Radios nativos: teclado y lector de pantalla gratis.
 * Solo dibuja: qué opciones hay, precios y ahorro vienen de `lib/catalog/listing.ts`.
 */
export default function PresentationPicker({
  options,
  value,
  onChange,
}: {
  options: readonly PresentationOption[];
  value: string | null;
  onChange(productId: string): void;
}) {
  const name = useId();
  return (
    <fieldset className="mt-5">
      <legend className="text-eyebrow uppercase text-foam-faint">{t.shop.presentation}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => {
          const unit = o.unitsPerPack > 1 && o.unitPriceCents !== null ? formatPrice(o.unitPriceCents) : null;
          const off = o.soldOut || o.status !== "available";
          return (
            <label key={o.productId} className="relative cursor-pointer">
              <input
                type="radio"
                name={name}
                value={o.productId}
                checked={value === o.productId}
                onChange={() => onChange(o.productId)}
                className="peer absolute inset-0 z-10 cursor-pointer appearance-none opacity-0"
              />
              <span
                className={`flex min-h-11 flex-col justify-center rounded-md border px-3 py-1.5 text-sm transition-colors duration-200 peer-checked:border-gold peer-checked:bg-gold/10 peer-checked:text-foam peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold ${
                  off ? "border-foam/10 text-foam-faint line-through" : "border-foam/20 text-foam-muted hover:border-gold/60"
                }`}
              >
                <span>{o.label}</span>
                {(unit || o.savingsPct > 0) && (
                  <span className="text-[0.7rem] tabular-nums text-foam-faint">
                    {[unit && t.shop.perBottle(unit), o.savingsPct > 0 && t.shop.savings(o.savingsPct)].filter(Boolean).join(" · ")}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
