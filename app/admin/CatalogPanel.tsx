"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { pesosToCents } from "@/lib/catalog/admin-validate";

/**
 * Pestaña "Tienda" del panel: precios, disponibilidad, existencias y zonas de entrega.
 * Habla con /api/admin/catalog, /api/admin/products/[id] y /api/admin/zones/[id].
 */

type ProductStatus = "available" | "coming-soon" | "hidden";

interface Product {
  id: string;
  name: string;
  units_per_pack: number;
  price_cents: number | null;
  status: ProductStatus;
  stock: number | null;
  reserved: number | null;
  sold_30d: number;
}

interface Zone {
  id: string;
  name: string;
  shipping_cents: number | null;
  min_order_cents: number | null;
  active: boolean;
}

interface AuditRow {
  entity: string;
  entity_id: string;
  changes: Record<string, { from: unknown; to: unknown }>;
  note: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<ProductStatus, string> = {
  available: "A la venta",
  "coming-soon": "Próximamente",
  hidden: "Oculto",
};

const FIELD_LABEL: Record<string, string> = {
  price_cents: "precio",
  status: "estado",
  stock: "existencias",
  shipping_cents: "envío",
  min_order_cents: "mínimo",
  active: "activa",
  name: "nombre",
  sort_order: "orden",
  created: "creada",
};

const LOW_STOCK = 5;

const centsToPesos = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));
const money = (c: number) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const when = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    timeZone: "America/Ciudad_Juarez",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

function describe(field: string, v: unknown): string {
  if (v === null || v === undefined) return field === "stock" ? "sin control" : "por confirmar";
  if (field.endsWith("_cents") && typeof v === "number") return money(v);
  if (field === "status" && typeof v === "string") return STATUS_LABEL[v as ProductStatus] ?? v;
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (typeof v === "object") return "—";
  return String(v);
}

type Api = <T>(path: string, init?: RequestInit) => Promise<T>;

export default function CatalogPanel({ api }: { api: Api }) {
  const [data, setData] = useState<{ products: Product[]; zones: Zone[]; audit: AuditRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      api<{ products: Product[]; zones: Zone[]; audit: AuditRow[] }>("/api/admin/catalog").then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [api],
  );

  useEffect(() => {
    let alive = true;
    api<{ products: Product[]; zones: Zone[]; audit: AuditRow[] }>("/api/admin/catalog").then(
      (d) => alive && setData(d),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [api]);

  if (!data) return <p className="mt-8 text-foam-muted">{error ?? "Cargando la tienda…"}</p>;

  return (
    <div className="mt-8 space-y-12">
      <section aria-labelledby="cat-products">
        <h2 id="cat-products" className="font-display text-2xl font-light">
          Productos
        </h2>
        <p className="mt-1 text-sm text-foam-muted">
          Los cambios se ven en la tienda en la siguiente visita. Lo que se cobra siempre sale de aquí.
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {data.products.map((p) => (
            <ProductEditor
              key={`${p.id}-${p.price_cents}-${p.status}-${p.stock}`}
              product={p}
              api={api}
              onSaved={reload}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="cat-zones">
        <h2 id="cat-zones" className="font-display text-2xl font-light">
          Zonas de entrega
        </h2>
        <p className="mt-1 text-sm text-foam-muted">Una zona sin costo de envío no acepta pedidos.</p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {data.zones.map((z) => (
            <ZoneEditor
              key={`${z.id}-${z.shipping_cents}-${z.min_order_cents}-${z.active}`}
              zone={z}
              api={api}
              onSaved={reload}
            />
          ))}
        </div>
      </section>

      {data.audit.length > 0 && (
        <section aria-labelledby="cat-audit">
          <h2 id="cat-audit" className="font-display text-2xl font-light">
            Últimos cambios
          </h2>
          <ol className="mt-4 space-y-2 border-l border-gold/20 pl-4 text-sm">
            {data.audit.map((a, i) => (
              <li key={i}>
                <span className="text-foam">
                  {data.products.find((p) => p.id === a.entity_id)?.name ??
                    data.zones.find((z) => z.id === a.entity_id)?.name ??
                    a.entity_id}
                </span>
                <span className="text-foam-faint"> · {when(a.created_at)}</span>
                <p className="text-foam-muted">
                  {Object.entries(a.changes)
                    .map(([k, c]) => `${FIELD_LABEL[k] ?? k}: ${describe(k, c.from)} → ${describe(k, c.to)}`)
                    .join(" · ")}
                  {a.note && ` — ${a.note}`}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

const input =
  "mt-1 block w-full rounded-md border border-foam/15 bg-ink/60 px-3 py-2 text-foam focus:border-gold focus:outline-none aria-[invalid=true]:border-ruby-bright";

function ProductEditor({ product: p, api, onSaved }: { product: Product; api: Api; onSaved: () => void }) {
  const id = useId();
  const [price, setPrice] = useState(centsToPesos(p.price_cents));
  const [status, setStatus] = useState<ProductStatus>(p.status);
  const [stock, setStock] = useState(p.stock === null ? "" : String(p.stock));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const priceCents = pesosToCents(price);
  const stockValue = stock.trim() === "" ? null : /^\d+$/.test(stock.trim()) ? Number(stock.trim()) : undefined;
  const dirty = priceCents !== p.price_cents || status !== p.status || stockValue !== p.stock;
  const invalid = priceCents === undefined || stockValue === undefined;
  const available = p.stock === null ? null : p.stock - (p.reserved ?? 0);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const body: Record<string, unknown> = {};
    if (priceCents !== p.price_cents) body.priceCents = priceCents;
    if (status !== p.status) body.status = status;
    if (stockValue !== p.stock) body.stock = stockValue;
    if (note.trim()) body.note = note.trim();
    try {
      await api(`/api/admin/products/${p.id}`, { method: "PATCH", body: JSON.stringify(body) });
      setMsg({ ok: true, text: "Guardado." });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      setBusy(false);
    }
  };

  return (
    <article className="rounded-md border border-foam/10 bg-stout/60 p-4" aria-labelledby={`${id}-name`}>
      <div className="flex items-start justify-between gap-3">
        <h3 id={`${id}-name`} className="font-display text-lg leading-tight">
          {p.name}
        </h3>
        {available !== null && available <= LOW_STOCK && p.status === "available" && (
          <span className="shrink-0 rounded-pill bg-ruby/50 px-2 py-0.5 text-xs">
            {available === 0 ? "Agotado" : `Quedan ${available}`}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-foam-faint">
        {p.units_per_pack} {p.units_per_pack === 1 ? "botella" : "botellas"} · vendidos en 30 días: {p.sold_30d}
        {p.reserved ? ` · apartados ahora: ${p.reserved}` : ""}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="text-sm text-foam-muted">
          Precio (MXN)
          <input
            className={input}
            inputMode="decimal"
            placeholder="Por confirmar"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            aria-invalid={priceCents === undefined}
          />
        </label>
        <label className="text-sm text-foam-muted">
          Existencias
          <input
            className={input}
            inputMode="numeric"
            placeholder="Sin control"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            aria-invalid={stockValue === undefined}
            aria-describedby={`${id}-stock-hint`}
          />
        </label>
        <label className="col-span-2 text-sm text-foam-muted">
          En la tienda
          <select className={input} value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)}>
            {(Object.keys(STATUS_LABEL) as ProductStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p id={`${id}-stock-hint`} className="mt-2 text-xs text-foam-faint">
        Existencias = lo que tienes físicamente sin vender. Vacío = vender sin límite.
      </p>

      {dirty && (
        <label className="mt-3 block text-sm text-foam-muted">
          Nota (opcional)
          <input
            className={input}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Llegó lote 3"
          />
        </label>
      )}
      {status === "available" && priceCents === null && (
        <p className="mt-2 text-xs text-gold-soft">Sin precio se muestra pero no se puede cobrar.</p>
      )}
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`mt-3 text-sm ${msg.ok ? "text-gold-soft" : "text-ruby-bright"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!dirty || invalid || busy}
        className="mt-4 min-h-11 w-full cursor-pointer rounded-md bg-gold px-4 text-sm font-semibold text-ink transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? "Guardando…" : "Guardar"}
      </button>
    </article>
  );
}

function ZoneEditor({ zone: z, api, onSaved }: { zone: Zone; api: Api; onSaved: () => void }) {
  const [shipping, setShipping] = useState(centsToPesos(z.shipping_cents));
  const [min, setMin] = useState(centsToPesos(z.min_order_cents));
  const [active, setActive] = useState(z.active);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const shippingCents = pesosToCents(shipping);
  const minCents = pesosToCents(min);
  const dirty = shippingCents !== z.shipping_cents || minCents !== z.min_order_cents || active !== z.active;
  const invalid = shippingCents === undefined || minCents === undefined;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/admin/zones/${z.id}`, {
        method: "PATCH",
        body: JSON.stringify({ shippingCents, minOrderCents: minCents, active }),
      });
      setMsg({ ok: true, text: "Guardado." });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      setBusy(false);
    }
  };

  return (
    <article className="rounded-md border border-foam/10 bg-stout/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg">{z.name}</h3>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-foam-muted">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="size-5 accent-[#d4a537]"
          />
          Activa
        </label>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="text-sm text-foam-muted">
          Envío (MXN)
          <input
            className={input}
            inputMode="decimal"
            placeholder="Por confirmar"
            value={shipping}
            onChange={(e) => setShipping(e.target.value)}
            aria-invalid={shippingCents === undefined}
          />
        </label>
        <label className="text-sm text-foam-muted">
          Pedido mínimo
          <input
            className={input}
            inputMode="decimal"
            placeholder="Sin mínimo"
            value={min}
            onChange={(e) => setMin(e.target.value)}
            aria-invalid={minCents === undefined}
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-foam-faint">Envío en 0 = envío gratis.</p>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`mt-3 text-sm ${msg.ok ? "text-gold-soft" : "text-ruby-bright"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!dirty || invalid || busy}
        className="mt-4 min-h-11 w-full cursor-pointer rounded-md bg-gold px-4 text-sm font-semibold text-ink transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? "Guardando…" : "Guardar"}
      </button>
    </article>
  );
}
