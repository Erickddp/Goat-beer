"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import type { Api } from "./styles";

/**
 * Reseñas por aprobar (GET/PATCH /api/admin/reviews). Se publican tal cual o se ocultan: el texto no se edita.
 */
type Status = "pending" | "published" | "rejected";

interface AdminReview {
  id: string;
  order_number: string | null;
  product_name: string | null;
  beer_name: string | null;
  instagram: string | null;
  has_photo: boolean;
  has_avatar: boolean;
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

  const remove = async (id: string) => {
    if (!window.confirm("¿Borrar esta reseña y sus fotos para siempre?")) return;
    setBusy(id);
    try {
      await api(`/api/admin/reviews/${id}`, { method: "DELETE" });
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
        <p className="text-sm text-foam-faint">Nada sale en el sitio hasta que lo publicas. Para pedir una, comparte el enlace del sitio con /#opinar al final.</p>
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
            {r.has_photo && (
              <a href={`/api/admin/reviews/${r.id}/photo`} target="_blank" rel="noopener noreferrer" className="relative mt-3 block aspect-[4/3] w-full max-w-xs overflow-hidden rounded-md">
                <Image src={`/api/admin/reviews/${r.id}/photo`} alt={`Foto que mandó ${r.author_name}`} fill unoptimized className="object-cover" />
              </a>
            )}
            <div className="mt-3 flex items-center gap-3">
              {r.has_avatar && (
                <Image src={`/api/admin/reviews/${r.id}/avatar`} alt="" width={40} height={40} unoptimized className="size-10 shrink-0 rounded-full object-cover" />
              )}
              <p className="min-w-0 break-words text-sm text-foam-muted">
                {r.author_name}
                {r.city && ` · ${r.city}`}
                {r.instagram && (
                  <>
                    {" · "}
                    <a href={`https://www.instagram.com/${r.instagram}/`} target="_blank" rel="noopener noreferrer nofollow" className="text-gold underline underline-offset-4">
                      @{r.instagram}
                    </a>
                  </>
                )}
                {(r.product_name ?? r.beer_name) && ` · ${r.product_name ?? r.beer_name}`} · {new Date(r.created_at).toLocaleDateString("es-MX")}
                <span className="block">{r.order_number ? `Compra verificada, pedido #${r.order_number}` : "Sin pedido en el sitio: confirma que sea cliente antes de publicarla"}</span>
              </p>
            </div>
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
              {r.status === "rejected" && (
                <button
                  type="button"
                  disabled={busy === r.id}
                  onClick={() => remove(r.id)}
                  className="min-h-10 cursor-pointer rounded-md px-4 text-sm text-ruby-bright disabled:opacity-50"
                >
                  Borrar
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
