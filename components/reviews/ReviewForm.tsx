"use client";

import { useState, type FormEvent } from "react";
import { StarIcon } from "@/components/ui/Icons";
import { useLocale, useT } from "@/lib/i18n/client";
import PhotoField from "./PhotoField";

/**
 * Reseña con foto y perfil. La usan la página del pedido entregado (POST /api/orders/[token]/review, "compra
 * verificada") y el home (POST /api/reviews, sin pedido).
 * Entra por aprobar; el negocio la publica tal cual o no la publica.
 */
type Errors = Partial<Record<"rating" | "body" | "authorName" | "city" | "consent" | "instagram" | "photo" | "avatar", string>>;

export interface ReviewOption {
  id: string;
  name: string;
}

export function ReviewForm({
  endpoint,
  optionField,
  options,
  firstName = "",
  initialRating = 0,
  className = "",
}: {
  endpoint: string;
  /** Con qué nombre viaja lo elegido en `options`: presentación del pedido o cerveza. */
  optionField: "productId" | "beerId";
  options: ReviewOption[];
  firstName?: string;
  /** Estrellas ya elegidas antes de abrir el formulario (las de la invitación del home). */
  initialRating?: number;
  className?: string;
}) {
  const t = useT();
  const r = t.reviewForm;
  const locale = useLocale();
  const [rating, setRating] = useState(initialRating);
  const [body, setBody] = useState("");
  const [authorName, setAuthorName] = useState(firstName ? `${firstName} ` : "");
  const [city, setCity] = useState("");
  const [option, setOption] = useState(options[0]?.id ?? "");
  const [instagram, setInstagram] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  /** Al corregir un campo se quita su aviso, sin esperar a volver a enviar. */
  const clear = (key: keyof Errors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, body, authorName, city, [optionField]: option, instagram, photo, avatar, consent, locale, website }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; fieldErrors?: Errors };
      if (!res.ok) {
        setErrors(data.fieldErrors ?? {});
        setError(data.error ?? r.error);
        return;
      }
      setErrors({});
      setSent(true);
    } catch {
      setError(r.networkError);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div role="status" className={className}>
        <h2 id="review-form-title" className="pr-12 font-display text-2xl font-light">{r.thanksTitle}</h2>
        <p className="mt-3 text-foam-muted">{r.thanks}</p>
      </div>
    );
  }

  const field = "mt-1 block w-full rounded-md border border-foam/15 bg-ink/60 px-3 py-2 text-base text-foam focus:border-gold focus:outline-none";
  return (
    <form id="resena" onSubmit={submit} className={className} noValidate>
      <h2 id="review-form-title" className="pr-12 font-display text-2xl font-light">{r.title}</h2>
      <p className="mt-2 text-sm text-foam-muted">{r.intro}</p>

      <fieldset className="mt-6">
        <legend className="text-sm text-foam-muted">{r.rating}</legend>
        <div className="mt-2 flex gap-1" role="radiogroup" aria-label={r.rating}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={r.stars(n)}
              onClick={() => {
                setRating(n);
                clear("rating");
              }}
              className="grid size-11 cursor-pointer place-items-center text-gold"
            >
              <StarIcon filled={n <= rating} className="size-7" />
            </button>
          ))}
        </div>
        {errors.rating && <p className="mt-1 text-sm text-ruby-bright">{errors.rating}</p>}
      </fieldset>

      {options.length > 1 && (
        <label className="mt-4 block text-sm text-foam-muted">
          {r.which}
          <select className={field} value={option} onChange={(e) => setOption(e.target.value)}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="mt-4 block text-sm text-foam-muted">
        {r.body}
        <textarea
          className={`${field} min-h-28`}
          maxLength={600}
          value={body}
          onChange={(e) => {
              setBody(e.target.value);
              clear("body");
            }}
          aria-invalid={!!errors.body}
          placeholder={r.bodyPlaceholder}
        />
        {errors.body && <span className="mt-1 block text-ruby-bright">{errors.body}</span>}
      </label>

      <PhotoField kind="photo" value={photo} error={errors.photo} onChange={(src) => {
          setPhoto(src);
          clear("photo");
        }} />

      <div className="mt-6 flex items-start gap-4">
        <PhotoField kind="avatar" value={avatar} error={errors.avatar} onChange={(src) => {
          setAvatar(src);
          clear("avatar");
        }} />
        <label className="block min-w-0 flex-1 text-sm text-foam-muted">
          {r.name}
          <input className={field} maxLength={40} value={authorName} onChange={(e) => {
              setAuthorName(e.target.value);
              clear("authorName");
            }} aria-invalid={!!errors.authorName} placeholder="Ana R." />
          {errors.authorName && <span className="mt-1 block text-ruby-bright">{errors.authorName}</span>}
        </label>
      </div>
      <p className="mt-2 text-xs text-foam-faint">{r.avatarHint}</p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-foam-muted">
          {r.instagram}
          <input
            className={field}
            maxLength={120}
            value={instagram}
            onChange={(e) => {
              setInstagram(e.target.value);
              clear("instagram");
            }}
            aria-invalid={!!errors.instagram}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={r.instagramPlaceholder}
          />
          {errors.instagram && <span className="mt-1 block text-ruby-bright">{errors.instagram}</span>}
        </label>
        <label className="block text-sm text-foam-muted">
          {r.city}
          <input className={field} maxLength={40} value={city} onChange={(e) => setCity(e.target.value)} placeholder={r.defaultCity} />
        </label>
      </div>

      {/* Trampa para robots: fuera de la vista y del teclado. */}
      <div aria-hidden className="absolute -left-[9999px]">
        <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      <label className="mt-4 flex items-start gap-3 text-sm text-foam-muted">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-gold" checked={consent} onChange={(e) => {
            setConsent(e.target.checked);
            clear("consent");
          }} aria-invalid={!!errors.consent} />
        <span>
          {r.consent}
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
        {busy ? r.sending : r.submit}
      </button>
    </form>
  );
}
