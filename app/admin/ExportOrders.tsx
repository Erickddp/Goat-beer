"use client";

import { useState } from "react";
import { input } from "./styles";

/** Descarga el CSV de pedidos (GET /api/admin/orders/export) con la clave de la sesión del panel. */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Ciudad_Juarez" }).format(new Date());
const monthStart = () => `${today().slice(0, 8)}01`;

export default function ExportOrders({ token }: { token: string }) {
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/export?from=${from}&to=${to}${all ? "&all=1" : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Error ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `pedidos-${from}-a-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="ov-export">
      <h2 id="ov-export" className="text-eyebrow uppercase text-foam-faint">Descargar pedidos (CSV)</h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm text-foam-muted">
          Desde
          <input type="date" className={input} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm text-foam-muted">
          Hasta
          <input type="date" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm text-foam-muted">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Incluir no pagados
        </label>
        <button
          type="button"
          disabled={busy || !from || !to}
          onClick={download}
          className="min-h-11 cursor-pointer rounded-md border border-gold/60 px-5 text-sm text-foam hover:border-gold disabled:opacity-50"
        >
          {busy ? "Preparando…" : "Descargar"}
        </button>
      </div>
      <p className="mt-2 text-xs text-foam-faint">Una fila por producto, con totales del pedido. Abre en Excel o Google Sheets.</p>
      {error && <p role="alert" className="mt-2 text-sm text-ruby-bright">{error}</p>}
    </section>
  );
}
