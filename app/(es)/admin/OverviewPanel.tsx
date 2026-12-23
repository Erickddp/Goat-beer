"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { input, type Api } from "./styles";
import ReviewsModeration from "./ReviewsModeration";
import ExportOrders from "./ExportOrders";
import { BackupsPanel, ErrorsPanel } from "./SiteHealth";

/**
 * Resumen del dueño (GET /api/admin/overview): ventas, lo que hay que atender, inventario con alertas
 * (sumar existencias y ajustar el aviso ahí mismo) y el interruptor para pausar la tienda.
 */
type Level = "out" | "low" | "ok";

interface StockRow {
  id: string;
  name: string;
  unit: string;
  stock: number | null;
  reserved: number;
  free: number | null;
  threshold: number;
  lowStockAt: number | null;
  level: Level | null;
  sold30d: number;
  daysLeft: number | null;
  products: { id: string; name: string; available: number | null }[];
}

interface Overview {
  store: { paused: boolean; message: string | null };
  sales: Record<"today" | "week" | "month", { count: number; totalCents: number }>;
  orders: { awaitingPayment: number; toFulfill: number; shipped: number; needsReview: number };
  stock: StockRow[];
  lowStockDefault: number;
  top: { productId: string; name: string; units: number; revenueCents: number }[];
}

const money = (cents: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(cents / 100);

const LEVEL: Record<Level, { label: string; cls: string }> = {
  out: { label: "Agotado", cls: "bg-ruby-bright/25 text-foam border-ruby-bright/60" },
  low: { label: "Quedan pocas", cls: "bg-gold/15 text-gold border-gold/50" },
  ok: { label: "Bien", cls: "text-foam-muted border-foam/15" },
};

export default function OverviewPanel({
  api,
  reloadKey,
  onGo,
}: {
  api: Api; reloadKey: number; onGo: (s: "pedidos" | "tienda", tab?: "todo" | "route" | "pending" | "review") => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Overview>("/api/admin/overview").then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  }, [api]);

  useEffect(load, [load, reloadKey]);

  if (error) return <p role="alert" className="mt-8 rounded-md bg-ruby/25 px-4 py-3 text-sm">{error}</p>;
  if (!data) return <p className="mt-8 text-foam-muted">Cargando resumen…</p>;

  const alerts = data.stock.filter((s) => s.level === "out" || s.level === "low");
  return (
    <div className="mt-8 grid gap-8">
      <StoreSwitch api={api} store={data.store} onSaved={load} />

      <section aria-labelledby="ov-sales">
        <h2 id="ov-sales" className="text-eyebrow uppercase text-foam-faint">Ventas pagadas</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {([["today", "Hoy"], ["week", "7 días"], ["month", "30 días"]] as const).map(([k, label]) => (
            <div key={k} className="rounded-lg border border-gold/15 bg-stout/40 p-4">
              <p className="text-sm text-foam-muted">{label}</p>
              <p className="mt-1 font-display text-3xl tabular-nums text-gold">{money(data.sales[k].totalCents)}</p>
              <p className="text-sm text-foam-faint">{data.sales[k].count} {data.sales[k].count === 1 ? "pedido" : "pedidos"}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="ov-orders">
        <h2 id="ov-orders" className="text-eyebrow uppercase text-foam-faint">Por atender</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["Por preparar o entregar", data.orders.toFulfill, "todo"],
              ["En camino", data.orders.shipped, "route"],
              ["Esperando pago", data.orders.awaitingPayment, "pending"],
              ["Revisar", data.orders.needsReview, "review"],
            ] as const
          ).map(([label, n, tab]) => (
            <button
              key={label}
              type="button"
              onClick={() => onGo("pedidos", tab)}
              className="cursor-pointer rounded-lg border border-foam/10 p-4 text-left transition-colors hover:border-gold/50"
            >
              <p className="font-display text-3xl tabular-nums text-foam">{n}</p>
              <p className="text-sm text-foam-muted">{label}</p>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="ov-stock">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ov-stock" className="text-eyebrow uppercase text-foam-faint">Inventario</h2>
          <p className="text-sm text-foam-faint">
            {alerts.length === 0 ? "Todo con existencias." : `${alerts.length} con alerta`} · aviso general en {data.lowStockDefault} o menos
          </p>
        </div>
        <ul className="mt-3 grid gap-3">
          {data.stock.map((row) => (
            <StockCard key={row.id} row={row} api={api} onSaved={load} defaultThreshold={data.lowStockDefault} />
          ))}
        </ul>
        <button type="button" onClick={() => onGo("tienda")} className="mt-3 cursor-pointer text-sm text-gold underline-offset-4 hover:underline">
          Editar piezas, recetas y precios en Tienda →
        </button>
      </section>

      <ErrorsPanel api={api} reloadKey={reloadKey} />

      <ReviewsModeration api={api} reloadKey={reloadKey} />

      <ExportOrders />

      <BackupsPanel api={api} reloadKey={reloadKey} />

      {data.top.length > 0 && (
        <section aria-labelledby="ov-top">
          <h2 id="ov-top" className="text-eyebrow uppercase text-foam-faint">Lo más vendido (30 días)</h2>
          <ol className="mt-3 divide-y divide-foam/10 rounded-lg border border-foam/10">
            {data.top.map((t, i) => (
              <li key={t.productId} className="flex items-baseline justify-between gap-4 px-4 py-3">
                <span>
                  <span className="mr-3 tabular-nums text-gold">{i + 1}</span>
                  {t.name}
                </span>
                <span className="text-sm tabular-nums text-foam-muted">
                  {t.units} · {money(t.revenueCents)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function StoreSwitch({ api, store, onSaved }: { api: Api; store: Overview["store"]; onSaved: () => void }) {
  const [message, setMessage] = useState(store.message ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (paused: boolean) => {
    if (paused && !window.confirm("¿Pausar la tienda? Nadie podrá pagar hasta que la reanudes.")) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/admin/settings", { method: "PATCH", body: JSON.stringify({ paused, message: message.trim() || null }) });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="ov-store"
      className={`rounded-lg border p-5 ${store.paused ? "border-ruby-bright/60 bg-ruby/20" : "border-gold/20 bg-stout/40"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="ov-store" className="font-display text-xl">
            {store.paused ? "Tienda en pausa" : "Tienda abierta"}
          </h2>
          <p className="text-sm text-foam-muted">
            {store.paused ? "Se ve, pero nadie puede pagar." : "Los clientes pueden comprar."}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => save(!store.paused)}
          className={`min-h-11 cursor-pointer rounded-md px-5 text-sm font-semibold disabled:opacity-50 ${
            store.paused ? "bg-gold text-ink hover:bg-gold-soft" : "border border-ruby-bright/60 text-foam hover:bg-ruby/30"
          }`}
        >
          {store.paused ? "Reabrir la tienda" : "Pausar ventas"}
        </button>
      </div>
      <label className="mt-4 block text-sm text-foam-muted">
        Mensaje para los clientes mientras esté en pausa (opcional)
        <input
          className={input}
          value={message}
          maxLength={280}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="La tienda está en pausa por hoy. Escríbenos por Instagram y te avisamos cuando volvamos."
        />
      </label>
      {store.paused && message.trim() !== (store.message ?? "") && (
        <button type="button" disabled={busy} onClick={() => save(true)} className="mt-2 cursor-pointer text-sm text-gold hover:underline">
          Guardar mensaje
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-ruby-bright">{error}</p>}
    </section>
  );
}

function StockCard({ row, api, onSaved, defaultThreshold }: { row: StockRow; api: Api; onSaved: () => void; defaultThreshold: number }) {
  const [add, setAdd] = useState("");
  const [threshold, setThreshold] = useState(row.lowStockAt === null ? "" : String(row.lowStockAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/items/${encodeURIComponent(row.id)}`, { method: "PATCH", body: JSON.stringify(body) });
      setAdd("");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(add);
    if (!Number.isInteger(n) || n < 1) return setError("Escribe cuántas llegaron.");
    void patch({ addStock: n, note: "Reposición desde Resumen" });
  };

  const onThreshold = (e: FormEvent) => {
    e.preventDefault();
    const v = threshold.trim();
    if (v !== "" && (!Number.isInteger(Number(v)) || Number(v) < 0)) return setError("El aviso debe ser un número entero.");
    void patch({ lowStockAt: v === "" ? null : Number(v) });
  };

  const lv = row.level ? LEVEL[row.level] : null;
  return (
    <li className="rounded-lg border border-foam/10 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">{row.name}</p>
          <p className="text-sm text-foam-muted">
            {row.free === null ? (
              "Sin control de existencias"
            ) : (
              <>
                <span className="tabular-nums text-foam">{row.free}</span> disponibles
                {row.reserved > 0 && <> · {row.reserved} apartadas</>}
                {row.sold30d > 0 && <> · {row.sold30d} vendidas en 30 días</>}
                {row.daysLeft !== null && <> · alcanza para ~{row.daysLeft} {row.daysLeft === 1 ? "día" : "días"}</>}
              </>
            )}
          </p>
          {row.products.length > 0 && row.free !== null && (
            <p className="mt-1 text-xs text-foam-faint">
              {row.products.map((p) => `${p.name}: ${p.available ?? "∞"}`).join(" · ")}
            </p>
          )}
        </div>
        {lv && <span className={`rounded-pill border px-3 py-1 text-xs font-semibold ${lv.cls}`}>{lv.label}</span>}
      </div>

      <div className="mt-3 flex flex-wrap gap-4">
        <form onSubmit={onAdd} className="flex items-end gap-2">
          <label className="text-xs text-foam-muted">
            Llegaron ({row.unit})
            <input
              className={`${input} !w-28`}
              inputMode="numeric"
              value={add}
              onChange={(e) => setAdd(e.target.value.replace(/\D/g, ""))}
              placeholder="48"
            />
          </label>
          <button type="submit" disabled={busy || !add} className="min-h-10 cursor-pointer rounded-md bg-gold px-4 text-sm font-semibold text-ink disabled:opacity-40">
            Sumar
          </button>
        </form>
        <form onSubmit={onThreshold} className="flex items-end gap-2">
          <label className="text-xs text-foam-muted">
            Avisar con
            <input
              className={`${input} !w-24`}
              inputMode="numeric"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value.replace(/\D/g, ""))}
              placeholder={String(defaultThreshold)}
            />
          </label>
          <button
            type="submit"
            disabled={busy || threshold === (row.lowStockAt === null ? "" : String(row.lowStockAt))}
            className="min-h-10 cursor-pointer rounded-md border border-foam/20 px-4 text-sm disabled:opacity-40"
          >
            Guardar
          </button>
        </form>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-ruby-bright">{error}</p>}
    </li>
  );
}
