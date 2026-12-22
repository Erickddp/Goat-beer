"use client";

import { pesosToCents } from "@/lib/catalog/admin-validate";
import { input } from "./styles";

/**
 * Editor de precios por volumen y de paquete armable ("arma tu six") dentro de la tarjeta de producto.
 * Controlado: el estado vive en ProductEditor, que arma el PATCH con `volumeMixBody`.
 */
export interface TierRow {
  qty: string;
  price: string;
}
export interface MixRow {
  itemId: string;
  label: string;
  beerId: string;
}
export interface VolumeMixState {
  tiers: TierRow[];
  mixOn: boolean;
  mixSize: string;
  options: MixRow[];
}

interface Saved {
  price_tiers: { minQty: number; priceCents: number }[];
  mix_size: number | null;
  mix_options: { item_id: string; label: string; beer_id: string | null }[];
}

const pesos = (c: number) => (c / 100).toFixed(2);

export const initialVolumeMix = (p: Saved): VolumeMixState => ({
  tiers: p.price_tiers.map((t) => ({
    qty: String(t.minQty),
    price: pesos(t.priceCents),
  })),
  mixOn: p.mix_size !== null,
  mixSize: String(p.mix_size ?? 6),
  options: p.mix_options.map((o) => ({
    itemId: o.item_id,
    label: o.label,
    beerId: o.beer_id ?? "",
  })),
});

/** Lo que cambió, listo para el PATCH; `invalid` si algo no se puede guardar todavía. */
export function volumeMixBody(
  s: VolumeMixState,
  p: Saved,
): { body: Record<string, unknown>; invalid: boolean } {
  const body: Record<string, unknown> = {};
  const tiers = s.tiers.map((t) => ({
    minQty: /^\d{1,4}$/.test(t.qty) ? Number(t.qty) : NaN,
    priceCents: pesosToCents(t.price),
  }));
  const tiersInvalid = tiers.some(
    (t) => !(t.minQty >= 2) || typeof t.priceCents !== "number",
  );
  const cleanTiers = (tiersInvalid ? [] : tiers)
    .map((t) => ({ minQty: t.minQty, priceCents: t.priceCents as number }))
    .sort((a, b) => a.minQty - b.minQty);
  if (
    !tiersInvalid &&
    JSON.stringify(cleanTiers) !== JSON.stringify(p.price_tiers)
  )
    body.priceTiers = cleanTiers;

  const size = s.mixOn
    ? /^\d{1,2}$/.test(s.mixSize)
      ? Number(s.mixSize)
      : NaN
    : null;
  const sizeInvalid = size !== null && !(size >= 2 && size <= 48);
  if (!sizeInvalid && size !== p.mix_size) body.mixSize = size;
  const opts = s.mixOn
    ? s.options.map((o) => ({
        itemId: o.itemId,
        label: o.label.trim(),
        beerId: o.beerId || null,
      }))
    : [];
  const optsInvalid =
    opts.some((o) => !o.itemId || !o.label) ||
    new Set(opts.map((o) => o.itemId)).size !== opts.length;
  const savedOpts = p.mix_options.map((o) => ({
    itemId: o.item_id,
    label: o.label,
    beerId: o.beer_id,
  }));
  if (!optsInvalid && JSON.stringify(opts) !== JSON.stringify(savedOpts))
    body.mixOptions = opts;
  return { body, invalid: tiersInvalid || sizeInvalid || optsInvalid };
}

export default function ProductVolumeMix({
  value: s,
  onChange,
  items,
  beers,
  hasRecipe,
}: {
  value: VolumeMixState;
  onChange: (next: VolumeMixState) => void;
  items: { id: string; name: string }[];
  beers: { id: string; name: string }[];
  hasRecipe: boolean;
}) {
  const set = (patch: Partial<VolumeMixState>) => onChange({ ...s, ...patch });
  const unused = items.filter(
    (it) => !s.options.some((o) => o.itemId === it.id),
  );

  return (
    <>
      <fieldset className="mt-4">
        <legend className="text-sm text-foam-muted">
          Precio por volumen (opcional)
        </legend>
        <p className="mt-1 text-xs text-foam-faint">
          Desde cierta cantidad de esta presentación, el precio por unidad baja.
          Ej.: desde 2 six, $330 c/u.
        </p>
        <ul className="mt-2 space-y-2">
          {s.tiers.map((t, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-foam-faint">Desde</span>
              <input
                className={`${input} mt-0 !w-16`}
                inputMode="numeric"
                aria-label="Desde cuántas"
                value={t.qty}
                aria-invalid={!/^\d{1,4}$/.test(t.qty) || Number(t.qty) < 2}
                onChange={(e) =>
                  set({
                    tiers: s.tiers.map((x, k) =>
                      k === i ? { ...x, qty: e.target.value } : x,
                    ),
                  })
                }
              />
              <span className="text-foam-faint">a $</span>
              <input
                className={`${input} mt-0 !w-24`}
                inputMode="decimal"
                aria-label="Precio por unidad"
                value={t.price}
                aria-invalid={typeof pesosToCents(t.price) !== "number"}
                onChange={(e) =>
                  set({
                    tiers: s.tiers.map((x, k) =>
                      k === i ? { ...x, price: e.target.value } : x,
                    ),
                  })
                }
              />
              <span className="text-foam-faint">c/u</span>
              <button
                type="button"
                onClick={() =>
                  set({ tiers: s.tiers.filter((_, k) => k !== i) })
                }
                className="ml-auto min-h-9 cursor-pointer rounded px-2 text-foam-muted hover:text-ruby-bright"
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
        {s.tiers.length < 6 && (
          <button
            type="button"
            onClick={() =>
              set({
                tiers: [
                  ...s.tiers,
                  {
                    qty: String((Number(s.tiers.at(-1)?.qty) || 1) + 1),
                    price: "",
                  },
                ],
              })
            }
            className="mt-2 min-h-9 cursor-pointer text-sm text-gold hover:underline"
          >
            + Agregar escalón
          </button>
        )}
      </fieldset>

      <fieldset className="mt-4">
        <legend className="sr-only">Paquete armable</legend>
        <label className="flex items-center gap-2 text-sm text-foam-muted">
          <input
            type="checkbox"
            checked={s.mixOn}
            disabled={hasRecipe && !s.mixOn}
            onChange={(e) => set({ mixOn: e.target.checked })}
          />
          Paquete armable: el cliente elige las botellas (arma tu six)
        </label>
        {hasRecipe && !s.mixOn && (
          <p className="mt-1 text-xs text-foam-faint">
            Para hacerlo armable, primero quita su receta fija.
          </p>
        )}
        {s.mixOn && (
          <div className="mt-2 space-y-2">
            <label className="flex items-center gap-2 text-sm text-foam-muted">
              Botellas por paquete
              <input
                className={`${input} mt-0 !w-16`}
                inputMode="numeric"
                value={s.mixSize}
                aria-invalid={
                  !/^\d{1,2}$/.test(s.mixSize) || Number(s.mixSize) < 2
                }
                onChange={(e) => set({ mixSize: e.target.value })}
              />
            </label>
            <ul className="space-y-2">
              {s.options.map((o, i) => (
                <li
                  key={o.itemId}
                  className="grid grid-cols-[1fr_auto] gap-2 rounded border border-foam/10 p-2"
                >
                  <span className="truncate text-sm text-foam">
                    {items.find((it) => it.id === o.itemId)?.name ?? o.itemId}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      set({ options: s.options.filter((_, k) => k !== i) })
                    }
                    className="min-h-9 cursor-pointer rounded px-2 text-sm text-foam-muted hover:text-ruby-bright"
                  >
                    Quitar
                  </button>
                  <input
                    className={`${input} mt-0`}
                    aria-label="Nombre que ve el cliente"
                    placeholder="Nombre que ve el cliente"
                    maxLength={80}
                    value={o.label}
                    aria-invalid={!o.label.trim()}
                    onChange={(e) =>
                      set({
                        options: s.options.map((x, k) =>
                          k === i ? { ...x, label: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <select
                    className={`${input} mt-0`}
                    aria-label="Cerveza"
                    value={o.beerId}
                    onChange={(e) =>
                      set({
                        options: s.options.map((x, k) =>
                          k === i ? { ...x, beerId: e.target.value } : x,
                        ),
                      })
                    }
                  >
                    <option value="">Sin cerveza</option>
                    {beers.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            {unused.length > 0 && (
              <select
                className={input}
                value=""
                aria-label="Agregar botella al paquete"
                onChange={(e) => {
                  const it = items.find((x) => x.id === e.target.value);
                  if (it)
                    set({
                      options: [
                        ...s.options,
                        {
                          itemId: it.id,
                          label: it.name.replace(/\s*\d+\s*ml$/i, ""),
                          beerId: "",
                        },
                      ],
                    });
                }}
              >
                <option value="">+ Agregar botella que se puede elegir…</option>
                {unused.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
              </select>
            )}
            <p className="text-xs text-foam-faint">
              Cada opción descuenta de su pieza de inventario. Si una cerveza
              está oculta o en &ldquo;próximamente&rdquo;, su opción no aparece.
            </p>
          </div>
        )}
      </fieldset>
    </>
  );
}
