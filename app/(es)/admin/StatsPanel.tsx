"use client";

import { useEffect, useId, useState } from "react";
import type { Api } from "./styles";

/**
 * Panel → Estadísticas (GET /api/admin/stats). Visitas propias sin cookies + ventas reales.
 * Gráficas: una serie por gráfica (oro de marca), un solo eje, tooltip al pasar/enfocar y tabla para leerlas.
 */
interface Period {
  visitors: number;
  pageviews: number;
  cartVisitors: number;
  checkoutVisitors: number;
  ordersCreated: number;
  ordersPaid: number;
  revenueCents: number;
  whatsappClicks: number;
  socialClicks: number;
}
interface Stats {
  days: number;
  from: string;
  to: string;
  current: Period;
  previous: Period;
  daily: { day: string; visitors: number; pageviews: number; orders: number; revenueCents: number }[];
  pages: { path: string; visitors: number; pageviews: number }[];
  sources: { source: string; visits: number }[];
  devices: { device: "mobile" | "tablet" | "desktop"; visitors: number }[];
  products: { productId: string; name: string; carts: number; unitsSold: number }[];
}

const RANGES = [
  { days: 7, label: "7 días" },
  { days: 30, label: "30 días" },
  { days: 90, label: "90 días" },
  { days: 365, label: "1 año" },
];
const n = (v: number) => new Intl.NumberFormat("es-MX").format(v);
const compact = (v: number) => new Intl.NumberFormat("es-MX", { notation: "compact", maximumFractionDigits: 1 }).format(v);
const mxn = (c: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(c / 100);
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : "—");
const dayLabel = (d: string, long = false) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "short", ...(long && { weekday: "short" }), timeZone: "UTC" });
const DEVICE: Record<string, string> = { mobile: "Celular", tablet: "Tableta", desktop: "Computadora" };
const PAGE: Record<string, string> = {
  "/": "Inicio",
  "/tienda": "Tienda",
  "/pedido": "Página de pedido",
  "/aviso-de-privacidad": "Aviso de privacidad",
  "/terminos": "Términos",
  "/en": "Inicio (inglés)",
  "/en/shop": "Tienda (inglés)",
  "/en/order": "Página de pedido (inglés)",
  "/en/privacy": "Aviso de privacidad (inglés)",
  "/en/terms": "Términos (inglés)",
};
/** Páginas de cerveza: /tienda/<slug> y /en/shop/<slug>. */
const pageLabel = (path: string) =>
  PAGE[path] ?? (path.startsWith("/en/shop/") ? `${path.slice(9)} (inglés)` : path.startsWith("/tienda/") ? path.slice(8) : path);

function Delta({ cur, prev, days }: { cur: number; prev: number; days: number }) {
  if (prev === 0) return <span className="text-xs text-foam-faint">{cur > 0 ? `nuevo vs. ${days} días previos` : " "}</span>;
  const d = Math.round(((cur - prev) / prev) * 100);
  if (d === 0) return <span className="text-xs text-foam-faint">= igual que los {days} días previos</span>;
  return (
    <span className={`text-xs ${d > 0 ? "text-gold-soft" : "text-ruby-bright"}`}>
      <span aria-hidden>{d > 0 ? "▲" : "▼"} </span>
      <span className="sr-only">{d > 0 ? "sube" : "baja"} </span>
      {Math.abs(d)}% <span className="text-foam-faint">vs. {days} días previos</span>
    </span>
  );
}

function Tile({ label, value, cur, prev, days }: { label: string; value: string; cur: number; prev: number; days: number }) {
  return (
    <div className="rounded-lg border border-foam/10 p-4">
      <p className="text-sm text-foam-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-foam">{value}</p>
      <Delta cur={cur} prev={prev} days={days} />
    </div>
  );
}

/** Columnas por día: una serie, base común, 2px entre barras, punta redondeada, tooltip al pasar o enfocar. */
function Columns({ title, data, format }: { title: string; data: { day: string; value: number }[]; format: (v: number) => string }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  const showEvery = Math.ceil(data.length / 5);
  return (
    <figure className="rounded-lg border border-foam/10 p-4" aria-labelledby={`${id}-t`}>
      <figcaption id={`${id}-t`} className="text-sm text-foam-muted">
        {title}
      </figcaption>
      <div className="relative mt-6 h-40 border-b border-foam/15" onMouseLeave={() => setHover(null)}>
        <div aria-hidden className="absolute inset-x-0 top-0 border-t border-foam/[0.07]" />
        <ol className="absolute inset-0 flex items-end gap-[2px]" aria-label={title}>
          {data.map((d, i) => (
            <li
              key={d.day}
              className="relative flex h-full flex-1 cursor-default items-end justify-center outline-none"
              tabIndex={0}
              aria-label={`${dayLabel(d.day, true)}: ${format(d.value)}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              <span
                className={`block w-full max-w-6 rounded-t-[4px] ${hover === i ? "bg-gold-soft" : "bg-gold"}`}
                style={{ height: d.value > 0 ? `max(2px, ${(d.value / max) * 100}%)` : 0 }}
              />
              {i === peak && d.value > 0 && hover === null && (
                <span className="pointer-events-none absolute -top-5 text-xs tabular-nums text-foam">{format(d.value)}</span>
              )}
            </li>
          ))}
        </ol>
        {hover !== null && (
          <div
            role="status"
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-foam/15 bg-ink px-3 py-2 text-xs shadow-lg"
            style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}
          >
            <span className="text-foam-muted">{dayLabel(data[hover].day, true)}</span>
            <span className="ml-2 font-semibold tabular-nums text-foam">{format(data[hover].value)}</span>
          </div>
        )}
      </div>
      <div aria-hidden className="mt-1 flex text-[11px] text-foam-faint">
        {data.map((d, i) => (
          <span key={d.day} className="flex-1 overflow-visible whitespace-nowrap text-center">
            {i % showEvery === 0 ? dayLabel(d.day) : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Lista con barra proporcional (una sola serie) y el número al final. */
function BarList({ title, rows, total }: { title: string; rows: { label: string; value: number; note?: string }[]; total?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="rounded-lg border border-foam/10 p-4">
      <h3 className="text-sm text-foam-muted">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-foam-faint">Aún sin datos.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((r) => (
            <li key={r.label} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-foam">{r.label}</span>
                <span className="shrink-0 tabular-nums text-foam">
                  {n(r.value)}
                  {total ? <span className="ml-1 text-foam-faint">({pct(r.value, total)})</span> : r.note ? <span className="ml-1 text-foam-faint">{r.note}</span> : null}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-foam/[0.06]">
                <div className="h-full rounded-full bg-gold/80" style={{ width: `${(r.value / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function StatsPanel({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<Stats>(`/api/admin/stats?days=${days}`).then(
      (d) => live && (setData(d), setError(null)),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [api, days, reloadKey]);

  const c = data?.current;
  const p = data?.previous;
  const funnel = c
    ? [
        { label: "Visitantes", value: c.visitors },
        { label: "Agregaron al carrito", value: c.cartVisitors },
        { label: "Empezaron a pagar", value: c.checkoutVisitors },
        { label: "Pedidos creados", value: c.ordersCreated },
        { label: "Pedidos pagados", value: c.ordersPaid },
      ]
    : [];

  return (
    <div className="mt-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Periodo" className="flex gap-2">
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              aria-pressed={days === r.days}
              onClick={() => setDays(r.days)}
              className={`min-h-9 cursor-pointer rounded-md border px-3 text-sm ${days === r.days ? "border-gold bg-gold/15 text-foam" : "border-foam/15 text-foam-muted"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        {data && (
          <p className="text-sm text-foam-faint">
            {dayLabel(data.from)} – {dayLabel(data.to)}
          </p>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-ruby-bright">{error}</p>}
      {!data && !error && <p className="text-foam-muted">Contando visitas…</p>}

      {data && c && p && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Visitantes" value={compact(c.visitors)} cur={c.visitors} prev={p.visitors} days={data.days} />
            <Tile label="Ventas" value={mxn(c.revenueCents)} cur={c.revenueCents} prev={p.revenueCents} days={data.days} />
            <Tile label="Pedidos pagados" value={n(c.ordersPaid)} cur={c.ordersPaid} prev={p.ordersPaid} days={data.days} />
            <Tile label="Clics a Instagram" value={n(c.socialClicks)} cur={c.socialClicks} prev={p.socialClicks} days={data.days} />
          </div>
          <p className="text-sm text-foam-muted">
            De cada 100 visitantes, <b className="text-foam">{c.visitors > 0 ? ((c.ordersPaid / c.visitors) * 100).toFixed(1) : "0"}</b> compran
            {c.ordersPaid > 0 && <> · ticket promedio {mxn(Math.round(c.revenueCents / c.ordersPaid))}</>} · {n(c.pageviews)} páginas vistas.
          </p>

          <div className="grid gap-3 lg:grid-cols-2">
            <Columns title="Visitantes por día" data={data.daily.map((d) => ({ day: d.day, value: d.visitors }))} format={n} />
            <Columns title="Ventas por día" data={data.daily.map((d) => ({ day: d.day, value: d.revenueCents }))} format={mxn} />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <BarList title="Del visitante al pedido pagado" rows={funnel} total={c.visitors} />
            <BarList title="De dónde llegan (primera página de cada visita)" rows={data.sources.map((s) => ({ label: s.source, value: s.visits }))} />
            <BarList title="Páginas más vistas (visitantes)" rows={data.pages.map((x) => ({ label: pageLabel(x.path), value: x.visitors }))} />
            <BarList
              title="Dispositivo"
              rows={data.devices.map((d) => ({ label: DEVICE[d.device], value: d.visitors }))}
              total={data.devices.reduce((s, d) => s + d.visitors, 0)}
            />
          </div>

          <section className="rounded-lg border border-foam/10 p-4">
            <h3 className="text-sm text-foam-muted">Productos: cuántos lo agregaron al carrito y cuántos se vendieron</h3>
            {data.products.length === 0 ? (
              <p className="mt-3 text-sm text-foam-faint">Aún sin datos.</p>
            ) : (
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="text-left text-foam-faint">
                    <th className="py-1 font-normal">Producto</th>
                    <th className="py-1 text-right font-normal">Al carrito</th>
                    <th className="py-1 text-right font-normal">Vendidos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-foam/10">
                  {data.products.map((x) => (
                    <tr key={x.productId}>
                      <td className="py-2 text-foam">{x.name}</td>
                      <td className="py-2 text-right tabular-nums">{n(x.carts)}</td>
                      <td className="py-2 text-right tabular-nums">{n(x.unitsSold)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <details className="rounded-lg border border-foam/10 p-4">
            <summary className="min-h-9 cursor-pointer text-sm text-gold">Ver los números día por día</summary>
            <div className="mt-3 max-h-80 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-ink">
                  <tr className="text-left text-foam-faint">
                    <th className="py-1 font-normal">Día</th>
                    <th className="py-1 text-right font-normal">Visitantes</th>
                    <th className="py-1 text-right font-normal">Páginas</th>
                    <th className="py-1 text-right font-normal">Pedidos</th>
                    <th className="py-1 text-right font-normal">Ventas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-foam/10 tabular-nums">
                  {[...data.daily].reverse().map((d) => (
                    <tr key={d.day}>
                      <td className="py-1.5">{dayLabel(d.day, true)}</td>
                      <td className="py-1.5 text-right">{n(d.visitors)}</td>
                      <td className="py-1.5 text-right">{n(d.pageviews)}</td>
                      <td className="py-1.5 text-right">{n(d.orders)}</td>
                      <td className="py-1.5 text-right">{mxn(d.revenueCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <p className="text-xs text-foam-faint">
            Sin cookies: se cuentan personas por día con un código que cambia a diario, no se guarda la IP y no se
            cuenta a quien activa &ldquo;No rastrear&rdquo;. Robots y vistas previas de enlaces no cuentan. Para saber qué
            publicación trae visitas, usa enlaces con <code className="text-foam">?utm_source=instagram</code>.
            {c.whatsappClicks > 0 && ` Clics a WhatsApp en el periodo: ${n(c.whatsappClicks)}.`}
          </p>
        </>
      )}
    </div>
  );
}
