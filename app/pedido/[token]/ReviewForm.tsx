"use client";

import { useState, type FormEvent } from "react";
import { StarIcon } from "@/components/ui/Icons";

/**
 * Reseña del comprador, solo en pedidos entregados (POST /api/orders/[token]/review).
 * Entra por aprobar; el negocio la publica tal cual o no la publica.
 * TODO(frontend): diseño final.
 */
type Errors = Partial<Record<"rating" | "body" | "authorName" | "city" | "consent", string>>;

export function ReviewForm({
  token,
  items,
  firstName,
}: {
  token: string;
  items: { productId: string; name: string }[];
  firstName: string;
}) {
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [authorName, setAuthorName] = useState(firstName ? `${firstName} ` : "");
  const [city, setCity] = useState("Ciudad Juárez");
  const [productId, setProductId] = useState(items[0]?.productId ?? "");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${token}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, body, authorName, city, productId, consent }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; fieldErrors?: Errors };
      if (!res.ok) {
        setErrors(data.fieldErrors ?? {});
        setError(data.error ?? "No pudimos enviar tu reseña.");
        return;
      }
      setSent(true);
    } catch {
      setError("No pudimos enviar tu reseña. Revisa tu conexión.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <p role="status" className="mt-12 rounded-lg border border-gold/30 bg-stout/60 p-6 text-foam">
        ¡Gracias! Tu reseña llegó a la cabra. La publicamos en cuanto la revisemos.
      </p>
    );
  }

  const field = "mt-1 block w-full rounded-md border border-foam/15 bg-ink/60 px-3 py-2 text-foam focus:border-gold focus:outline-none";
  return (
    <form id="resena" onSubmit={submit} className="mt-12 rounded-lg border border-gold/20 bg-stout/60 p-6" noValidate>
      <h2 className="font-display text-2xl font-light">¿Qué tal estuvo?</h2>
      <p className="mt-2 text-sm text-foam-muted">Tu opinión ayuda a otros fronterizos a escoger. Revisamos cada reseña antes de publicarla.</p>

      <fieldset className="mt-6">
        <legend className="text-sm text-foam-muted">Calificación</legend>
        <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Calificación">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} de 5 estrellas`}
              onClick={() => setRating(n)}
              className="grid size-11 cursor-pointer place-items-center text-gold"
            >
              <StarIcon filled={n <= rating} className="size-7" />
            </button>
          ))}
        </div>
        {errors.rating && <p className="mt-1 text-sm text-ruby-bright">{errors.rating}</p>}
      </fieldset>

      {items.length > 1 && (
        <label className="mt-4 block text-sm text-foam-muted">
          ¿De cuál nos cuentas?
          <select className={field} value={productId} onChange={(e) => setProductId(e.target.value)}>
            {items.map((i) => (
              <option key={i.productId} value={i.productId}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="mt-4 block text-sm text-foam-muted">
        Tu reseña
        <textarea
          className={`${field} min-h-28`}
          maxLength={600}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-invalid={!!errors.body}
          placeholder="Sabor, con qué la acompañaste, cómo llegó…"
        />
        {errors.body && <span className="mt-1 block text-ruby-bright">{errors.body}</span>}
      </label>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-foam-muted">
          Nombre con el que se publica
          <input className={field} maxLength={40} value={authorName} onChange={(e) => setAuthorName(e.target.value)} aria-invalid={!!errors.authorName} placeholder="Ana R." />
          {errors.authorName && <span className="mt-1 block text-ruby-bright">{errors.authorName}</span>}
        </label>
        <label className="block text-sm text-foam-muted">
          Ciudad (opcional)
          <input className={field} maxLength={40} value={city} onChange={(e) => setCity(e.target.value)} />
        </label>
      </div>

      <label className="mt-4 flex items-start gap-3 text-sm text-foam-muted">
        <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={!!errors.consent} />
        <span>
          Autorizo que publiquen mi reseña con este nombre en el sitio de Drunk G.O.A.T. Brewery.
          {errors.consent && <span className="mt-1 block text-ruby-bright">{errors.consent}</span>}
        </span>
      </label>

      {error && (
        <p role="alert" className="mt-4 rounded-md bg-ruby/25 px-4 py-3 text-sm text-foam">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="mt-6 inline-flex min-h-12 cursor-pointer items-center rounded-md bg-gold px-6 font-semibold text-ink transition-colors hover:bg-gold-soft disabled:opacity-60"
      >
        {busy ? "Enviando…" : "Enviar reseña"}
      </button>
    </form>
  );
}
