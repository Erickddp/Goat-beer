"use client";

import { useCallback, useEffect, useState } from "react";
import type { Api } from "./styles";

/**
 * Reseñas por aprobar (GET/PATCH /api/admin/reviews). Se publican tal cual o se ocultan: el texto no se edita.
 */
type Status = "pending" | "published" | "rejected";

interface AdminReview {
  id: string;
  order_number: string;
  product_name: string | null;
  rating: number;
  body: string;
  author_name: string;
  city: string | null;
  status: Status;
  created_at: string;
}

const TABS: { id: Status; label: string }[] = [
  { id: "pending", label: "Por aprobar" },
  { id: "published", label: "Publicadas" },
  { id: "rejected", label: "Ocultas" },
];

export default function ReviewsModeration({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [tab, setTab] = useState<Status>("pending");
  const [data, setData] = useState<{ reviews: AdminReview[]; counts: Record<Status, number> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ reviews: AdminReview[]; counts: Record<Status, number> }>(`/api/admin/reviews?status=${tab}`).then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  }, [api, tab]);
  useEffect(load, [load, reloadKey]);

  const moderate = async (id: string, status: "published" | "rejected") => {
    setBusy(id);
    try {
      await api(`/api/admin/reviews/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="ov-reviews">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ov-reviews" className="text-eyebrow uppercase text-foam-faint">Reseñas</h2>
        <p className="text-sm text-foam-faint">En el home aparecen desde 3 publicadas; antes se ven las de ejemplo.</p>
      </div>
      <div role="tablist" aria-label="Reseñas" className="mt-3 flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-9 cursor-pointer rounded-md border px-3 text-sm ${tab === t.id ? "border-gold bg-gold/15 text-foam" : "border-foam/15 text-foam-muted"}`}
          >
            {t.label}
            {data && data.counts[t.id] > 0 && <span className="ml-2 tabular-nums text-gold">{data.counts[t.id]}</span>}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-ruby-bright">{error}</p>}
      {data && data.reviews.length === 0 && <p className="mt-3 text-sm text-foam-muted">Nada por aquí.</p>}
      <ul className="mt-3 grid gap-3">
        {data?.reviews.map((r) => (
          <li key={r.id} className="rounded-lg border border-foam/10 p-4">
            <p className="text-gold" aria-label={`${r.rating} de 5 estrellas`}>
              {"★".repeat(r.rating)}
              <span className="text-foam/20">{"★".repeat(5 - r.rating)}</span>
            </p>
            <blockquote className="mt-2 whitespace-pre-line text-foam">“{r.body}”</blockquote>
            <p className="mt-2 text-sm text-foam-muted">
              {r.author_name}
              {r.city && ` · ${r.city}`} · pedido #{r.order_number}
              {r.product_name && ` · ${r.product_name}`} · {new Date(r.created_at).toLocaleDateString("es-MX")}
            </p>
            <div className="mt-3 flex gap-2">
              {r.status !== "published" && (
                <button
                  type="button"
                  disabled={busy === r.id}
                  onClick={() => moderate(r.id, "published")}
                  className="min-h-10 cursor-pointer rounded-md bg-gold px-4 text-sm font-semibold text-ink disabled:opacity-50"
                >
                  Publicar
                </button>
              )}
              {r.status !== "rejected" && (
                <button
                  type="button"
                  disabled={busy === r.id}
                  onClick={() => moderate(r.id, "rejected")}
                  className="min-h-10 cursor-pointer rounded-md border border-foam/20 px-4 text-sm disabled:opacity-50"
                >
                  Ocultar
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
