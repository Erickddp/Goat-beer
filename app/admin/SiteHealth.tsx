"use client";

import { useCallback, useEffect, useState } from "react";
import type { Api } from "./styles";

/**
 * Salud del sitio en el Resumen del panel:
 * - Errores sin revisar (GET/PATCH /api/admin/errors). Ya vienen sin datos personales.
 * - Respaldos de la base (GET/POST /api/admin/backups, descarga en /api/admin/backups/[name]).
 */

interface ErrorRow {
  id: string;
  source: "server" | "client" | "job";
  scope: string;
  message: string;
  path: string | null;
  count: number;
  first_seen: string;
  last_seen: string;
}

const SOURCE: Record<ErrorRow["source"], string> = { server: "Servidor", client: "Navegador", job: "Tarea automática" };
/** Nombres para el dueño; lo que no esté aquí se muestra tal cual. */
const SCOPE: Record<string, string> = {
  window: "error de JavaScript",
  promise: "error de JavaScript",
  boundary: "pantalla de error",
  render: "al mostrar la página",
  route: "en la API",
  action: "en una acción",
  checkout: "al crear el pedido",
  quote: "al calcular el total",
  webhook: "aviso de Mercado Pago",
  "webhook-config": "configuración de Mercado Pago",
  "checkout-config": "configuración del pago",
  mercadopago: "al conectar con Mercado Pago",
  "payment-sync": "al confirmar un pago",
  catalog: "al leer el catálogo",
  uploads: "al subir una foto",
  "stock-alerts": "alertas de inventario",
  "backup-prune": "limpieza de respaldos",
};
const scopeLabel = (s: string) => SCOPE[s] ?? (s.startsWith("notify-") ? "aviso de pedido" : s.startsWith("cron") ? "tarea diaria" : s);

const when = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", { timeZone: "America/Ciudad_Juarez", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function ErrorsPanel({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [errors, setErrors] = useState<ErrorRow[] | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<{ errors: ErrorRow[] }>("/api/admin/errors").then(
      (d) => {
        setErrors(d.errors);
        setFail(null);
      },
      (e: Error) => setFail(e.message),
    );
  }, [api]);
  useEffect(load, [load, reloadKey]);

  const resolve = async (body: { ids: string[] } | { all: true }) => {
    setBusy(true);
    try {
      await api("/api/admin/errors", { method: "PATCH", body: JSON.stringify(body) });
      load();
    } catch (e) {
      setFail((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!errors && !fail) return null;
  return (
    <section aria-labelledby="ov-errors">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ov-errors" className="text-eyebrow uppercase text-foam-faint">
          Errores del sitio
          {errors && errors.length > 0 && <span className="ml-2 tabular-nums text-ruby-bright">{errors.length}</span>}
        </h2>
        {errors && errors.length > 1 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => resolve({ all: true })}
            className="min-h-9 cursor-pointer text-sm text-gold underline-offset-4 hover:underline disabled:opacity-50"
          >
            Marcar todos como revisados
          </button>
        )}
      </div>
      {fail && <p role="alert" className="mt-3 text-sm text-ruby-bright">{fail}</p>}
      {errors?.length === 0 && <p className="mt-3 text-sm text-foam-muted">Sin errores pendientes. Todo fluye como buena stout.</p>}
      <ul className="mt-3 grid gap-3">
        {errors?.map((e) => (
          <li key={e.id} className="rounded-lg border border-ruby/60 bg-ruby/10 p-4">
            <p className="text-sm text-foam-muted">
              {SOURCE[e.source]} · {scopeLabel(e.scope)}
              {e.path && <> · <code className="text-foam">{e.path}</code></>}
            </p>
            <p className="mt-2 break-words font-mono text-sm text-foam">{e.message}</p>
            <p className="mt-2 text-xs text-foam-faint">
              {e.count === 1 ? "1 vez" : `${e.count} veces`} · última: {when(e.last_seen)}
              {e.count > 1 && ` · primera: ${when(e.first_seen)}`}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => resolve({ ids: [e.id] })}
              className="mt-3 min-h-10 cursor-pointer rounded-md border border-foam/20 px-4 text-sm hover:border-gold/60 disabled:opacity-50"
            >
              Revisado
            </button>
          </li>
        ))}
      </ul>
      {errors && errors.length > 0 && (
        <p className="mt-2 text-xs text-foam-faint">Si un error revisado vuelve a pasar, reaparece aquí y te llega otro aviso.</p>
      )}
    </section>
  );
}

interface BackupInfo {
  configured: boolean;
  storage: "blob" | "local";
  keepDays: number;
  status: {
    lastAttemptAt: string | null;
    lastOkAt: string | null;
    ok: boolean | null;
    name: string | null;
    size: number | null;
    counts: Record<string, number> | null;
    error: string | null;
  };
  backups: { name: string; date: string; size: number }[];
  listError: string | null;
}

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const COUNT_LABEL: Record<string, string> = {
  orders: "pedidos",
  order_items: "renglones",
  products: "productos",
  inventory_items: "piezas",
  reviews: "reseñas",
  coupons: "cupones",
};

export function BackupsPanel({ api, token, reloadKey }: { api: Api; token: string; reloadKey: number }) {
  const [info, setInfo] = useState<BackupInfo | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<BackupInfo>("/api/admin/backups").then(
      (d) => {
        setInfo(d);
        setFail(null);
      },
      (e: Error) => setFail(e.message),
    );
  }, [api]);
  useEffect(load, [load, reloadKey]);

  const runNow = async () => {
    setBusy(true);
    setFail(null);
    try {
      await api("/api/admin/backups", { method: "POST" });
    } catch (e) {
      setFail((e as Error).message);
    } finally {
      setBusy(false);
      load();
    }
  };

  const download = async (name: string) => {
    try {
      const res = await fetch(`/api/admin/backups/${encodeURIComponent(name)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Error ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFail((e as Error).message);
    }
  };

  if (!info && !fail) return null;
  const s = info?.status;
  return (
    <section aria-labelledby="ov-backups">
      <h2 id="ov-backups" className="text-eyebrow uppercase text-foam-faint">Respaldos de la base</h2>
      {info && !info.configured && (
        <p className="mt-3 rounded-lg border border-gold/30 p-4 text-sm text-foam-muted">
          Los respaldos automáticos están apagados: falta la variable <code className="text-foam">BACKUP_ENCRYPTION_KEY</code> en Vercel
          (una frase de 24+ caracteres que guardes en un lugar seguro; sin ella no se pueden abrir los respaldos).
        </p>
      )}
      {s && info?.configured && (
        <div className={`mt-3 rounded-lg border p-4 ${s.ok === false ? "border-ruby/60 bg-ruby/10" : "border-foam/10"}`}>
          {s.ok === false ? (
            <p className="text-foam">
              <span aria-hidden>⚠️ </span>El último intento ({s.lastAttemptAt && when(s.lastAttemptAt)}) falló: <span className="font-mono text-sm">{s.error}</span>
            </p>
          ) : s.lastOkAt ? (
            <p className="text-foam">
              <span aria-hidden>✅ </span>Último respaldo: {when(s.lastOkAt)}
              {s.size !== null && <span className="text-foam-muted"> · {kb(s.size)}</span>}
            </p>
          ) : (
            <p className="text-foam-muted">Todavía no hay respaldos. El primero se hace esta madrugada, o ya mismo con el botón.</p>
          )}
          {s.counts && (
            <p className="mt-1 text-sm text-foam-muted">
              {Object.entries(s.counts)
                .sort(([a], [b]) => Object.keys(COUNT_LABEL).indexOf(a) - Object.keys(COUNT_LABEL).indexOf(b))
                .map(([t, n]) => `${n} ${COUNT_LABEL[t] ?? t}`)
                .join(" · ")}
            </p>
          )}
          {s.ok === false && s.lastOkAt && <p className="mt-1 text-sm text-foam-muted">El último bueno es del {when(s.lastOkAt)}.</p>}
        </div>
      )}
      {info?.configured && (
        <button
          type="button"
          disabled={busy}
          onClick={runNow}
          className="mt-3 min-h-11 cursor-pointer rounded-md border border-gold/60 px-5 text-sm text-foam hover:border-gold disabled:opacity-50"
        >
          {busy ? "Respaldando…" : "Respaldar ahora"}
        </button>
      )}
      {fail && <p role="alert" className="mt-3 text-sm text-ruby-bright">{fail}</p>}
      {info && info.backups.length > 0 && (
        <details className="mt-3">
          <summary className="min-h-9 cursor-pointer text-sm text-gold">Respaldos guardados ({info.backups.length})</summary>
          <ul className="mt-2 divide-y divide-foam/10 rounded-lg border border-foam/10">
            {info.backups.map((b) => (
              <li key={b.name} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className="text-foam">
                  {when(b.date)} <span className="text-foam-faint">· {kb(b.size)}</span>
                </span>
                <button type="button" onClick={() => download(b.name)} className="min-h-9 cursor-pointer text-gold underline-offset-4 hover:underline">
                  Descargar
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="mt-2 text-xs text-foam-faint">
        Copia diaria cifrada; se guardan {info?.keepDays ?? 30} días{info?.storage === "local" ? " (en esta computadora)" : ""}. Para restaurar:
        docs/plan/respaldos-y-errores.md.
      </p>
    </section>
  );
}
