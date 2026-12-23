"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import CatalogPanel from "./CatalogPanel";
import SitePhotosPanel from "./SitePhotosPanel";
import OverviewPanel from "./OverviewPanel";
import StatsPanel from "./StatsPanel";
import AccessPanel from "./AccessPanel";
import { input } from "./styles";
import InstallApp from "@/components/ui/InstallApp";

/** Para que el dueño tenga el panel como app en su teléfono (atajo "Panel" al mantener presionado el ícono). */
const INSTALL_COPY = {
  title: "Panel en tu teléfono",
  body: "Instala la app y entra al panel desde la pantalla de inicio.",
  button: "Instalar app",
  iosHint: "En Safari toca Compartir (el cuadro con la flecha) y luego \"Agregar a inicio\".",
};

type Section = "resumen" | "pedidos" | "tienda" | "portada" | "estadisticas" | "ajustes";
const SECTION_LABEL: Record<Section, string> = { resumen: "Resumen", pedidos: "Pedidos", tienda: "Tienda", portada: "Portada", estadisticas: "Estadísticas", ajustes: "Ajustes" };

/**
 * Panel del negocio sobre /api/admin/*. Se entra con Face ID / huella o con clave; la sesión es una cookie HttpOnly.
 * Pensado para el celular: lista por pestañas, detalle con WhatsApp del cliente y botones de estado.
 */

type Status =
  | "pending"
  | "paid"
  | "rejected"
  | "expired"
  | "preparing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded";

interface OrderSummary {
  id: string;
  status: Status;
  total_cents: number;
  customer_name: string;
  customer_phone: string;
  address: {
    street: string;
    neighborhood: string;
    postalCode: string;
    references: string | null;
  };
  payment_provider: "mercadopago" | "manual" | null;
  fulfillment: "delivery" | "pickup";
  needs_review: boolean;
  item_count: number;
  created_at: string;
}

interface OrderDetail extends OrderSummary {
  customer_email: string | null;
  notes: string | null;
  subtotal_cents: number;
  discount_cents: number;
  coupon_code: string | null;
  shipping_cents: number;
  payment_id: string | null;
  payment_status: string | null;
  reserved_until: string | null;
  paid_at: string | null;
  items: {
    product_id: string;
    product_name: string;
    unit_price_cents: number;
    quantity: number;
  }[];
}

interface OrderEvent {
  from_status: string | null;
  to_status: string;
  source: string;
  note: string | null;
  created_at: string;
}

const LABEL: Record<Status, string> = {
  pending: "Esperando pago",
  paid: "Pagado",
  rejected: "Rechazado",
  expired: "Vencido",
  preparing: "Preparando",
  shipped: "En camino",
  delivered: "Entregado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
};

const ACTION: Partial<Record<Status, string>> = {
  paid: "💵 Ya pagó",
  preparing: "🍺 Preparando",
  shipped: "🛵 En camino",
  delivered: "✅ Entregado",
  cancelled: "Cancelar pedido",
  refunded: "Reembolsado",
};

const SOURCE: Record<string, string> = {
  checkout: "sitio",
  webhook: "Mercado Pago",
  admin: "panel",
  cron: "automático",
  return: "regreso de pago",
  telegram: "Telegram",
};

export const TABS = [
  { id: "todo", label: "Por atender", query: "status=paid,preparing" },
  { id: "route", label: "En camino", query: "status=shipped" },
  { id: "pending", label: "Esperando pago", query: "status=pending" },
  { id: "review", label: "Revisar", query: "review=1" },
  { id: "all", label: "Todos", query: "" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

const DANGER: Status[] = ["cancelled", "refunded"];

const money = (cents: number) => (cents / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const orderNumber = (id: string) => id.replace(/-/g, "").slice(0, 6).toUpperCase();
const when = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    timeZone: "America/Ciudad_Juarez",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

function statusClass(s: Status) {
  if (s === "paid" || s === "preparing") return "bg-gold text-ink";
  if (s === "shipped") return "bg-gold/25 text-gold-soft";
  if (s === "delivered") return "bg-foam/15 text-foam";
  if (s === "pending") return "border border-foam/30 text-foam-muted";
  return "bg-ruby/50 text-foam";
}

/** Se carga solo en el navegador (ver AdminClient). La sesión vive en una cookie HttpOnly. */
export default function AdminPanel() {
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/session", { cache: "no-store" })
      .then((r) => alive && setAuthed(r.ok))
      .catch(() => alive && setAuthed(false));
    return () => {
      alive = false;
    };
  }, []);

  /** Cuando el servidor dice que la sesión terminó (401). */
  const expired = useCallback(() => setAuthed(false), []);
  const logout = useCallback(async () => {
    await fetch("/api/admin/session", { method: "DELETE" }).catch(() => {});
    setAuthed(false);
  }, []);

  if (authed === null) return <p className="text-foam-muted">Cargando…</p>;
  if (!authed) return <Login onIn={() => setAuthed(true)} />;
  return <Orders onExpired={expired} onLogout={logout} />;
}

function Login({ onIn }: { onIn: () => void }) {
  const [value, setValue] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"password" | "passkey" | null>(null);
  const [canPasskey] = useState(() => typeof window !== "undefined" && "PublicKeyCredential" in window);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("password");
    setError(null);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: value.trim(), remember }),
      });
      if (res.ok) return onIn();
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "No se pudo entrar.");
    } catch {
      setError("Sin conexión.");
    } finally {
      setBusy(null);
    }
  };

  const withPasskey = async () => {
    setBusy("passkey");
    setError(null);
    try {
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const opts = await fetch("/api/admin/passkeys/login/options", { method: "POST" });
      const optionsJSON = await opts.json();
      if (!opts.ok) throw new Error(optionsJSON.error ?? "No se pudo empezar.");
      const response = await startAuthentication({ optionsJSON });
      const res = await fetch("/api/admin/passkeys/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response, remember }),
      });
      if (res.ok) return onIn();
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "No se pudo entrar.");
    } catch (err) {
      const name = (err as Error).name;
      // Cancelar el Face ID no es un error que haya que gritar.
      setError(
        name === "NotAllowedError" || name === "AbortError"
          ? "No se usó Face ID ni huella. Si todavía no lo activas en este celular, entra con tu clave y actívalo en Ajustes."
          : (err as Error).message,
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <p className="text-eyebrow uppercase text-gold">Negocio</p>
      <h1 className="mt-3 font-display text-display-md font-light">Pedidos</h1>

      {canPasskey && (
        <>
          <button
            type="button"
            onClick={withPasskey}
            disabled={busy !== null}
            className="mt-8 flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-md bg-gold px-6 font-semibold text-ink transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FaceIcon />
            {busy === "passkey" ? "Esperando…" : "Entrar con Face ID o huella"}
          </button>
          <p className="mt-6 flex items-center gap-3 text-xs text-foam-faint">
            <span className="h-px flex-1 bg-foam/10" aria-hidden />o con tu clave<span className="h-px flex-1 bg-foam/10" aria-hidden />
          </p>
        </>
      )}

      <form onSubmit={submit}>
        {/* Usuario fijo y oculto: así el llavero del celular guarda la clave con un nombre reconocible. */}
        <input type="text" name="username" autoComplete="username" value="Panel Drunk G.O.A.T." readOnly hidden />
        <label htmlFor="admin-token" className={`${canPasskey ? "mt-6" : "mt-8"} block text-sm text-foam`}>
          Clave de acceso
        </label>
        <input
          id="admin-token"
          type="password"
          name="password"
          autoComplete="current-password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-2 block w-full rounded-md border border-foam/15 bg-ink/60 px-4 py-3 text-foam focus:border-gold focus:outline-none"
        />
        <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foam-muted">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-[var(--color-gold)]" />
          Recordar este dispositivo 30 días
        </label>
        {error && (
          <p role="alert" className="mt-3 text-sm text-ruby-bright">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy !== null || value.trim().length < 10}
          className={`mt-4 min-h-12 w-full cursor-pointer rounded-md px-6 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
            canPasskey ? "border border-gold/60 text-foam hover:border-gold" : "bg-gold text-ink hover:bg-gold-soft"
          }`}
        >
          {busy === "password" ? "Entrando…" : "Entrar"}
        </button>
      </form>
      <p className="mt-4 text-xs text-foam-faint">
        Usa tu clave del negocio o la llave maestra. Activa Face ID o huella en <span className="text-foam-muted">Ajustes</span> después de
        entrar. En un celular que no es tuyo, quita “Recordar”.
      </p>
    </div>
  );
}

function FaceIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.5 3.5 0 0 0 5 0" />
    </svg>
  );
}

function Orders({ onExpired, onLogout }: { onExpired: () => void; onLogout: () => void }) {
  const [tab, setTab] = useState<TabId>("todo");
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [counts, setCounts] = useState<{
    byStatus: Partial<Record<Status, number>>;
    review: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [section, setSection] = useState<Section>("resumen");
  /** Lo que se escribe en el buscador y lo que ya se mandó a buscar (con una pausa entre teclas). */
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const listTop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setTerm(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const showTab = (id: TabId) => {
    if (id !== tab) {
      setLoading(true);
      setOrders([]);
      setTab(id);
    }
    setSelected(null);
  };
  /** Del Resumen a una sección; en pedidos, a la pestaña que corresponde al número que se tocó. */
  const go = (s: Section, tabId?: TabId) => {
    setSection(s);
    if (tabId) {
      setSearch("");
      showTab(tabId);
    }
    window.scrollTo({ top: 0 });
  };
  /** En celular el detalle ocupa el lugar de la lista: se sube para que quede a la vista. */
  const select = (id: string | null) => {
    setSelected(id);
    if (window.matchMedia("(max-width: 1023.98px)").matches) {
      requestAnimationFrame(() => listTop.current?.scrollIntoView({ block: "start" }));
    }
  };

  const api = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const res = await fetch(path, {
        ...init,
        headers: {
          // Con FormData (fotos) el navegador pone el Content-Type con su separador.
          ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
          ...init?.headers,
        },
        cache: "no-store",
      });
      if (res.status === 401) {
        onExpired();
        throw new Error("La sesión terminó.");
      }
      const data = (await res.json().catch(() => ({}))) as T & {
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      return data;
    },
    [onExpired],
  );

  useEffect(() => {
    let alive = true;
    const query = TABS.find((t) => t.id === tab)!.query;
    const load = async () => {
      try {
        const data = await api<{
          orders: OrderSummary[];
          counts: typeof counts;
        }>(`/api/admin/orders?counts=1&limit=100${term ? `&q=${encodeURIComponent(term)}` : query ? `&${query}` : ""}`);
        if (!alive) return;
        setOrders(data.orders);
        setCounts(data.counts);
        setError(null);
      } catch (err) {
        if (alive) setError((err as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    // Se actualiza solo cada 30 s para ver pedidos nuevos.
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 30_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [api, tab, term, reloadKey]);

  const badge = (id: TabId) => {
    if (!counts) return null;
    const c = counts.byStatus;
    const n =
      id === "todo"
        ? (c.paid ?? 0) + (c.preparing ?? 0)
        : id === "route"
          ? (c.shipped ?? 0)
          : id === "pending"
            ? (c.pending ?? 0)
            : id === "review"
              ? counts.review
              : null;
    return n ? <span className="ml-2 rounded-pill bg-gold px-2 text-xs font-semibold text-ink">{n}</span> : null;
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-eyebrow uppercase text-gold">Negocio</p>
          <h1 className="mt-2 font-display text-display-md font-light">
            {SECTION_LABEL[section]}
          </h1>
          <InstallApp copy={INSTALL_COPY} className="mt-4" />
        </div>
        <div className="flex flex-wrap gap-2">
          <div role="group" aria-label="Sección" className="flex rounded-md border border-gold/30 p-1">
            {(["resumen", "pedidos", "tienda", "portada", "estadisticas"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={section === s}
                onClick={() => setSection(s)}
                className={`min-h-9 cursor-pointer rounded px-2.5 text-sm transition-colors sm:px-4 ${
                  section === s ? "bg-gold text-ink" : "text-foam-muted hover:text-foam"
                }`}
              >
                {SECTION_LABEL[s]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="min-h-11 cursor-pointer rounded-md border border-foam/20 px-4 text-sm text-foam hover:border-gold/60"
          >
            Actualizar
          </button>
          <button
            type="button"
            aria-pressed={section === "ajustes"}
            onClick={() => setSection("ajustes")}
            className={`min-h-11 cursor-pointer rounded-md border px-4 text-sm transition-colors ${
              section === "ajustes" ? "border-gold bg-gold/15 text-foam" : "border-foam/20 text-foam hover:border-gold/60"
            }`}
          >
            Ajustes
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-11 cursor-pointer rounded-md px-4 text-sm text-foam-muted hover:text-foam"
          >
            Salir
          </button>
        </div>
      </div>

      {section === "resumen" ? (
        <OverviewPanel api={api} reloadKey={reloadKey} onGo={go} />
      ) : section === "estadisticas" ? (
        <StatsPanel api={api} reloadKey={reloadKey} />
      ) : section === "ajustes" ? (
        <AccessPanel api={api} reloadKey={reloadKey} />
      ) : section === "tienda" ? (
        <CatalogPanel api={api} reloadKey={reloadKey} />
      ) : section === "portada" ? (
        <SitePhotosPanel api={api} reloadKey={reloadKey} />
      ) : (
        <>
          <div role="tablist" aria-label="Filtrar pedidos" className="mt-8 flex gap-2 overflow-x-auto pb-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={!term && tab === t.id}
                onClick={() => {
                  setSearch("");
                  showTab(t.id);
                }}
                className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-pill border px-4 text-sm transition-colors ${
                  !term && tab === t.id ? "border-gold bg-gold/15 text-foam" : "border-foam/15 text-foam-muted hover:text-foam"
                }`}
              >
                {t.label}
                {badge(t.id)}
              </button>
            ))}
          </div>

          <label className="mt-4 block max-w-md text-sm text-foam-muted">
            Buscar en todos los pedidos
            <input
              type="search"
              className={input}
              value={search}
              maxLength={60}
              placeholder="Nombre, teléfono o número de pedido"
              onChange={(e) => {
                setSearch(e.target.value);
                setSelected(null);
              }}
            />
          </label>

          {error && (
            <p role="alert" className="mt-4 rounded-md bg-ruby/25 px-4 py-3 text-sm text-foam">
              {error}
            </p>
          )}

          <div ref={listTop} className="mt-6 grid scroll-mt-24 gap-6 lg:grid-cols-[1fr_1.1fr]">
            <ul className={`space-y-3 ${selected ? "max-lg:hidden" : ""}`} aria-busy={loading}>
              {!loading && orders.length === 0 && <li className="py-10 text-center text-foam-muted">{term ? "Ningún pedido coincide." : "Nada por aquí."}</li>}
              {loading && orders.length === 0 && <li className="py-10 text-center text-foam-muted">Cargando…</li>}
              {orders.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => select(o.id)}
                    aria-current={selected === o.id}
                    className={`w-full cursor-pointer rounded-md border p-4 text-left transition-colors ${
                      selected === o.id ? "border-gold bg-stout" : "border-foam/10 bg-stout/60 hover:border-gold/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-display text-lg">
                        #{orderNumber(o.id)}
                        {o.needs_review && <span title="Revisar"> ⚠️</span>}
                      </span>
                      <span className={`rounded-pill px-3 py-0.5 text-xs ${statusClass(o.status)}`}>
                        {LABEL[o.status]}
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between gap-3 text-sm text-foam-muted">
                      <span className="truncate">
                        {o.customer_name} · {o.fulfillment === "pickup" ? "🏪 Recoge" : o.address.neighborhood}
                      </span>
                      <span className="tabular-nums text-foam">{money(o.total_cents)}</span>
                    </div>
                    <div className="mt-1 text-xs text-foam-faint">
                      {when(o.created_at)} · {o.item_count} art. ·{" "}
                      {o.payment_provider === "manual" ? "Cobro manual" : "Mercado Pago"}
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            {selected ? (
              <Detail
                key={selected}
                id={selected}
                api={api}
                onChanged={() => setReloadKey((k) => k + 1)}
                onClose={() => select(null)}
                reloadKey={reloadKey}
              />
            ) : (
              <p className="hidden self-start rounded-md border border-dashed border-foam/15 p-8 text-center text-foam-muted lg:block">
                Elige un pedido para ver el detalle.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Detail({
  id,
  api,
  onChanged,
  onClose,
  reloadKey,
}: {
  id: string;
  api: <T>(path: string, init?: RequestInit) => Promise<T>;
  onChanged: () => void;
  onClose: () => void;
  reloadKey: number;
}) {
  const [data, setData] = useState<{
    order: OrderDetail;
    events: OrderEvent[];
    allowedNext: Status[];
  } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api<{ order: OrderDetail; events: OrderEvent[]; allowedNext: Status[] }>(`/api/admin/orders/${id}`).then(
        (d) => {
          setData(d);
          setError(null);
        },
        (err: Error) => setError(err.message),
      ),
    [api, id],
  );

  useEffect(() => {
    let alive = true;
    api<{ order: OrderDetail; events: OrderEvent[]; allowedNext: Status[] }>(`/api/admin/orders/${id}`).then(
      (d) => alive && setData(d),
      (err: Error) => alive && setError(err.message),
    );
    return () => {
      alive = false;
    };
  }, [api, id, reloadKey]);

  const patch = async (body: Record<string, unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/orders/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setNote("");
      await load();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <button
      type="button"
      onClick={onClose}
      className="-mt-2 mb-2 min-h-11 cursor-pointer text-sm text-gold underline-offset-4 hover:underline lg:hidden"
    >
      ← Volver a la lista
    </button>
  );

  if (!data) {
    return (
      <div className="self-start">
        {back}
        <p className="text-foam-muted">{error ?? "Cargando…"}</p>
      </div>
    );
  }
  const o = data.order;
  const wa = `https://wa.me/${o.customer_phone}?text=${encodeURIComponent(`¡Hola, ${o.customer_name.split(" ")[0]}! Te escribimos de Drunk G.O.A.T. por tu pedido #${orderNumber(o.id)} 🐐`)}`;
  const pickup = o.fulfillment === "pickup";
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address.street}, ${o.address.neighborhood}, ${o.address.postalCode}, Ciudad Juárez`)}`;

  return (
    <article className="self-start rounded-md border border-gold/20 bg-stout p-5" aria-labelledby="order-detail-title">
      {back}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="order-detail-title" className="font-display text-2xl">
            #{orderNumber(o.id)}
          </h2>
          <p className="text-sm text-foam-muted">{when(o.created_at)}</p>
        </div>
        <span className={`rounded-pill px-3 py-1 text-xs ${statusClass(o.status)}`}>{pickup && o.status === "shipped" ? "Listo para recoger" : LABEL[o.status]}</span>
      </div>

      {o.needs_review && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-md bg-ruby/30 px-4 py-3 text-sm">
          <span>⚠️ Revisar: monto distinto, pago tardío o contracargo. Ve el historial.</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ reviewed: true })}
            className="shrink-0 cursor-pointer rounded-md border border-foam/30 px-3 py-1.5 hover:border-foam"
          >
            Ya lo revisé
          </button>
        </div>
      )}

      <dl className="mt-5 space-y-3 text-sm">
        <div>
          <dt className="text-foam-faint">Cliente</dt>
          <dd className="text-foam">{o.customer_name}</dd>
          <dd className="mt-1 flex flex-wrap gap-3">
            <a href={wa} target="_blank" rel="noopener noreferrer" className="text-gold underline underline-offset-2">
              WhatsApp
            </a>
            <a href={`tel:+${o.customer_phone}`} className="text-gold underline underline-offset-2">
              +{o.customer_phone}
            </a>
            {o.customer_email && (
              <a href={`mailto:${o.customer_email}`} className="text-gold underline underline-offset-2">
                {o.customer_email}
              </a>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-foam-faint">Entrega</dt>
          {pickup ? (
            <dd className="text-foam">🏪 Recoge en {o.address.neighborhood}</dd>
          ) : (
            <dd className="text-foam">
              {o.address.street}, {o.address.neighborhood}, CP {o.address.postalCode}
            </dd>
          )}
          {o.address.references && <dd className="text-foam-muted">Ref.: {o.address.references}</dd>}
          {!pickup && (
            <dd>
              <a href={maps} target="_blank" rel="noopener noreferrer" className="text-gold underline underline-offset-2">
                Abrir en el mapa
              </a>
            </dd>
          )}
        </div>
        {o.notes && (
          <div>
            <dt className="text-foam-faint">Notas</dt>
            <dd className="text-foam">{o.notes}</dd>
          </div>
        )}
      </dl>

      <ul className="mt-5 divide-y divide-foam/10 border-y border-foam/10 text-sm">
        {o.items.map((i) => (
          <li key={`${i.product_id}-${i.product_name}`} className="flex justify-between py-2">
            <span>
              {i.quantity} × {i.product_name}
            </span>
            <span className="tabular-nums">{money(i.unit_price_cents * i.quantity)}</span>
          </li>
        ))}
        {o.discount_cents > 0 && (
          <li className="flex justify-between py-2 text-foam-muted">
            <span>Descuento{o.coupon_code && ` (${o.coupon_code})`}</span>
            <span className="tabular-nums">−{money(o.discount_cents)}</span>
          </li>
        )}
        <li className="flex justify-between py-2 text-foam-muted">
          <span>{pickup ? "Recoge (sin envío)" : "Envío"}</span>
          <span className="tabular-nums">{o.shipping_cents === 0 ? "Gratis" : money(o.shipping_cents)}</span>
        </li>
        <li className="flex justify-between py-2 text-base">
          <span>Total</span>
          <span className="tabular-nums text-gold">{money(o.total_cents)}</span>
        </li>
      </ul>
      <p className="mt-2 text-xs text-foam-faint">
        {o.payment_provider === "manual" ? "Cobro manual (transferencia o al recibir)" : "Mercado Pago"}
        {o.payment_id && ` · pago ${o.payment_id}`}
        {o.payment_status && ` · ${o.payment_status}`}
      </p>

      {data.allowedNext.length > 0 && (
        <div className="mt-6">
          <label htmlFor="status-note" className="block text-sm text-foam-faint">
            Nota (opcional, queda en el historial)
          </label>
          <input
            id="status-note"
            type="text"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Sale con Luis a las 6"
            className="mt-1 block w-full rounded-md border border-foam/15 bg-ink/60 px-3 py-2 text-sm text-foam focus:border-gold focus:outline-none"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {data.allowedNext
              .filter((s) => ACTION[s])
              .map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    patch(
                      { status: s, note: note || undefined },
                      DANGER.includes(s)
                        ? `¿Marcar el pedido #${orderNumber(o.id)} como "${LABEL[s]}"? Si es Mercado Pago, el reembolso se hace en su panel.`
                        : s === "paid" && o.payment_provider === "mercadopago"
                          ? `Mercado Pago todavía no confirma el pago del pedido #${orderNumber(o.id)}. Márcalo solo si ya viste el dinero. ¿Continuar?`
                          : undefined,
                    )
                  }
                  className={`min-h-11 cursor-pointer rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-wait disabled:opacity-60 ${
                    DANGER.includes(s)
                      ? "border border-ruby-bright/60 text-ruby-bright hover:bg-ruby/30"
                      : "bg-gold text-ink hover:bg-gold-soft"
                  }`}
                >
                  {pickup && s === "shipped" ? "📦 Listo para recoger" : ACTION[s]}
                </button>
              ))}
          </div>
          <p className="mt-2 text-xs text-foam-faint">
            El cliente recibe aviso de “En camino”, “Entregado” y cancelaciones.
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-ruby-bright">
          {error}
        </p>
      )}

      <details className="mt-6 text-sm">
        <summary className="cursor-pointer text-foam-muted">Historial ({data.events.length})</summary>
        <ol className="mt-3 space-y-2 border-l border-gold/20 pl-4">
          {data.events.map((e, i) => (
            <li key={i}>
              <span className="text-foam">{LABEL[e.to_status as Status] ?? e.to_status}</span>
              <span className="text-foam-faint">
                {" "}
                · {when(e.created_at)} · {SOURCE[e.source] ?? e.source}
              </span>
              {e.note && <p className="text-foam-muted">{e.note}</p>}
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}
