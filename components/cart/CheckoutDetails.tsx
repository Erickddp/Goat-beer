"use client";

import { lineLabel } from "@/lib/cart/logic";
import { lineKey } from "@/lib/cart/mix";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useCart } from "@/lib/cart/store";
import { findProduct, useCatalog } from "@/lib/catalog/store";
import type { CheckoutField, CheckoutFieldErrors, CheckoutRequest, CheckoutResult } from "@/lib/cart/types";
import Dialog from "@/components/ui/Dialog";
import { CloseIcon, ArrowIcon } from "@/components/ui/Icons";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor } from "@/lib/i18n/config";

/** Datos de contacto recordados en este navegador para la siguiente compra (nunca se mandan solos). */
const SAVED_KEY = "goat-checkout-contact";

interface FormState {
  name: string;
  phone: string;
  email: string;
  method: "delivery" | "pickup";
  zoneId: string;
  street: string;
  neighborhood: string;
  postalCode: string;
  references: string;
  notes: string;
  ageConfirmed: boolean;
  termsAccepted: boolean;
}

type Quote =
  | {
      ok: true;
      subtotalCents: number;
      discountCents: number;
      shippingCents: number;
      totalCents: number;
      freeShippingRemainingCents: number | null;
      coupon: { code: string } | null;
      couponError: string | null;
    }
  | { ok: false; message: string };

const EMPTY: FormState = {
  name: "",
  phone: "",
  email: "",
  method: "delivery",
  zoneId: "",
  street: "",
  neighborhood: "",
  postalCode: "",
  references: "",
  notes: "",
  ageConfirmed: false,
  termsAccepted: false,
};

function loadSaved(): Partial<FormState> {
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as Record<string, unknown>;
    const pick = (k: keyof FormState) => (typeof v[k] === "string" ? (v[k] as string) : "");
    return {
      name: pick("name"),
      phone: pick("phone"),
      email: pick("email"),
      street: pick("street"),
      neighborhood: pick("neighborhood"),
      postalCode: pick("postalCode"),
      references: pick("references"),
    };
  } catch {
    return {};
  }
}

function save(f: FormState) {
  try {
    const { name, phone, email, street, neighborhood, postalCode, references } = f;
    window.localStorage.setItem(
      SAVED_KEY,
      JSON.stringify({ name, phone, email, street, neighborhood, postalCode, references }),
    );
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * Paso de datos de entrega (modos `manual` y `mercadopago`).
 * El total que se ve viene de POST /api/checkout/quote; el que se cobra lo vuelve a calcular el servidor.
 */
export default function CheckoutDetails() {
  const { detailsOpen, closeDetails } = useCart();
  return (
    <Dialog open={detailsOpen} onClose={closeDetails} labelledBy="checkout-details-title" variant="drawer">
      {/* Se monta al abrir: cada apertura empieza con clave de intento nueva y datos recordados. */}
      {detailsOpen && <DetailsForm />}
    </Dialog>
  );
}

function DetailsForm() {
  const t = useT();
  const locale = useLocale();
  const { closeDetails, open: openCart, lines, zones, checkoutMode } = useCart();
  const products = useCatalog((s) => s.products);
  const [form, setForm] = useState<FormState>(() => {
    const first = zones.find((z) => z.kind === "delivery") ?? zones[0];
    return { ...EMPTY, ...loadSaved(), method: first?.kind ?? "delivery", zoneId: first?.id ?? "" };
  });
  /** Código que se escribe vs. el que se mandó a cotizar (se aplica con el botón, no a cada tecla). */
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState("");
  const [couponOpen, setCouponOpen] = useState(false);
  const [errors, setErrors] = useState<CheckoutFieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  /** Última cotización y para qué zona/carrito se pidió: si no coincide con lo actual, se está calculando. */
  const [quoted, setQuoted] = useState<{ key: string; quote: Quote | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idemKey = useRef<string>(newKey());
  const formRef = useRef<HTMLFormElement>(null);

  const quoteKey = JSON.stringify([form.zoneId, lines, coupon]);
  const quoting = quoted?.key !== quoteKey;
  const quote = quoted?.quote ?? null;

  // Cotización con la zona elegida (y cada vez que cambie el carrito).
  useEffect(() => {
    if (!form.zoneId || lines.length === 0) return;
    const ctrl = new AbortController();
    fetch("/api/checkout/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines, zoneId: form.zoneId, couponCode: coupon || undefined, locale }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { quote?: Quote } | null) => setQuoted({ key: quoteKey, quote: data?.quote ?? null }))
      .catch(() => {
        if (!ctrl.signal.aborted) setQuoted({ key: quoteKey, quote: null });
      });
    return () => ctrl.abort();
  }, [form.zoneId, lines, coupon, quoteKey, locale]);

  // Al volver con "Atrás" desde Mercado Pago, Safari y Chrome reviven la página tal cual: el botón no debe
  // quedarse en "Apartando tu cerveza…", y el siguiente intento es un pedido nuevo.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setSubmitting(false);
      idemKey.current = newKey();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const set = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    const field = fieldOf(key);
    if (field) setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
    setMessage(null);
  }, []);

  const chooseMethod = (method: FormState["method"]) => {
    const z = zones.find((x) => x.kind === method);
    if (!z) return;
    setForm((f) => ({ ...f, method, zoneId: z.id }));
    setErrors({});
  };

  const applyCoupon = () => {
    setCoupon(couponInput.trim());
    setErrors((e) => (e.couponCode ? { ...e, couponCode: undefined } : e));
  };
  const removeCoupon = () => {
    setCoupon("");
    setCouponInput("");
    setErrors((e) => (e.couponCode ? { ...e, couponCode: undefined } : e));
  };

  const backToCart = () => {
    closeDetails();
    openCart();
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const body: CheckoutRequest = {
      lines,
      locale,
      customer: { name: form.name, phone: form.phone, email: form.email || undefined },
      delivery:
        form.method === "pickup"
          ? { method: "pickup", zoneId: form.zoneId }
          : {
              method: "delivery",
              zoneId: form.zoneId,
              street: form.street,
              neighborhood: form.neighborhood,
              postalCode: form.postalCode,
              references: form.references || undefined,
            },
      couponCode: coupon || undefined,
      notes: form.notes || undefined,
      ageConfirmed: form.ageConfirmed,
      termsAccepted: form.termsAccepted,
      idempotencyKey: idemKey.current,
    };
    let result: CheckoutResult;
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      result = (await res.json()) as CheckoutResult;
    } catch {
      result = { status: "error", message: t.checkout.networkError };
    }

    if (result.status === "redirect") {
      save(form);
      // Se queda en "enviando" mientras el navegador cambia de página.
      window.location.assign(result.url);
      return;
    }
    setSubmitting(false);
    if (result.status === "error") {
      setErrors(result.fieldErrors ?? {});
      if (result.fieldErrors?.couponCode) setCouponOpen(true);
      setMessage(result.message);
      // Un intento rechazado por stock o mínimo puede reintentarse: clave nueva.
      if (!result.fieldErrors) idemKey.current = newKey();
      requestAnimationFrame(() => {
        const first = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
        (first ?? formRef.current?.querySelector<HTMLElement>("[role='alert']"))?.focus();
      });
    } else {
      // El servidor dejó de cobrar (volvió a preview): modal "muy pronto".
      closeDetails();
      useCart.setState({ checkoutOpen: true, checkoutMessage: result.message || null });
    }
  };

  const zone = zones.find((z) => z.id === form.zoneId) ?? null;
  const online = checkoutMode === "mercadopago";
  const pickup = form.method === "pickup";
  const hasPickup = zones.some((z) => z.kind === "pickup");
  const hasDelivery = zones.some((z) => z.kind === "delivery");
  const methodZones = zones.filter((z) => z.kind === form.method);
  const okQuote = !quoting && quote?.ok ? quote : null;
  /** Si no se puede cobrar (se agotó, falta para el mínimo), el motivo va junto al botón apagado, no solo en el resumen. */
  const footerMessage = !quoting && quote && !quote.ok ? quote.message : message;
  const couponError = errors.couponCode ?? okQuote?.couponError ?? null;

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      className="flex h-full flex-col border-l border-gold/15 bg-stout/95 backdrop-blur-xl"
    >
      <header className="flex items-start justify-between gap-4 border-b border-gold/10 px-6 py-5">
        <div>
          <p className="text-eyebrow text-gold">{t.checkout.eyebrow}</p>
          <h2 id="checkout-details-title" className="mt-1 font-display text-2xl font-light">
            {pickup ? t.checkout.titlePickup : t.checkout.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={closeDetails}
          aria-label={t.checkout.close}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-foam-muted transition-colors duration-200 hover:bg-foam/5 hover:text-foam"
        >
          <CloseIcon className="size-5" />
        </button>
      </header>

      <div className="flex-1 space-y-8 overflow-y-auto overscroll-contain px-6 py-6">
        <p className="text-foam-muted">{pickup ? t.checkout.introPickup : t.checkout.intro}</p>

        {hasPickup && hasDelivery && (
          <fieldset>
            <legend className="mb-3 text-eyebrow text-foam-faint">{t.checkout.methodLegend}</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {(["delivery", "pickup"] as const).map((m) => (
                <label
                  key={m}
                  className={`flex min-h-12 cursor-pointer items-center justify-center rounded-md border px-3 text-center text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold ${
                    form.method === m
                      ? "border-gold bg-gold/10 text-foam"
                      : "border-foam/15 text-foam-muted hover:border-gold/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="checkout-method"
                    value={m}
                    checked={form.method === m}
                    onChange={() => chooseMethod(m)}
                    className="sr-only"
                  />
                  {m === "delivery" ? t.checkout.methodDelivery : t.checkout.methodPickup}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="space-y-4">
          <legend className="text-eyebrow text-foam-faint">{t.checkout.contact}</legend>
          <Field label={t.checkout.name} error={errors["customer.name"]} required>
            {(p) => (
              <input
                {...p}
                type="text"
                autoComplete="name"
                maxLength={80}
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
              />
            )}
          </Field>
          <Field label={t.checkout.phone} hint={t.checkout.phoneHint} error={errors["customer.phone"]} required>
            {(p) => (
              <input
                {...p}
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                maxLength={20}
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            )}
          </Field>
          <Field label={t.checkout.email} hint={t.checkout.emailHint} error={errors["customer.email"]}>
            {(p) => (
              <input
                {...p}
                type="email"
                autoComplete="email"
                maxLength={120}
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            )}
          </Field>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-eyebrow text-foam-faint">
            {pickup ? t.checkout.pickupTitle : t.checkout.address}
          </legend>
          {methodZones.length > 1 ? (
            <Field label={pickup ? t.checkout.pickupPoint : t.checkout.zone} error={errors["delivery.zoneId"]} required>
              {(p) => (
                <select {...p} value={form.zoneId} onChange={(e) => set("zoneId", e.target.value)}>
                  {methodZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : (
            zone && (
              <p className="text-sm text-foam-muted">
                {pickup ? t.checkout.pickupPoint : t.checkout.zone}: <span className="text-foam">{zone.name}</span>
              </p>
            )
          )}
          {zone?.details && (
            <p className="whitespace-pre-line rounded-md bg-ink/40 px-4 py-3 text-sm text-foam-muted">{zone.details}</p>
          )}
          {errors["delivery.zoneId"] && methodZones.length <= 1 && (
            <p className="text-sm text-ruby-bright">{errors["delivery.zoneId"]}</p>
          )}
          {pickup ? (
            <p className="text-sm text-foam-faint">{t.checkout.pickupNote}</p>
          ) : (
            <>
              <Field label={t.checkout.street} error={errors["delivery.street"]} required>
                {(p) => (
                  <input
                    {...p}
                    type="text"
                    autoComplete="street-address"
                    maxLength={160}
                    value={form.street}
                    onChange={(e) => set("street", e.target.value)}
                  />
                )}
              </Field>
              <div className="grid grid-cols-[1fr_8rem] gap-3">
                <Field label={t.checkout.neighborhood} error={errors["delivery.neighborhood"]} required>
                  {(p) => (
                    <input
                      {...p}
                      type="text"
                      autoComplete="address-level3"
                      maxLength={80}
                      value={form.neighborhood}
                      onChange={(e) => set("neighborhood", e.target.value)}
                    />
                  )}
                </Field>
                <Field label={t.checkout.postalCode} error={errors["delivery.postalCode"]} required>
                  {(p) => (
                    <input
                      {...p}
                      type="text"
                      inputMode="numeric"
                      autoComplete="postal-code"
                      maxLength={5}
                      value={form.postalCode}
                      onChange={(e) => set("postalCode", e.target.value.replace(/\D/g, ""))}
                    />
                  )}
                </Field>
              </div>
              <Field label={t.checkout.references} error={errors["delivery.references"]}>
                {(p) => (
                  <input
                    {...p}
                    type="text"
                    maxLength={240}
                    placeholder={t.checkout.referencesPlaceholder}
                    value={form.references}
                    onChange={(e) => set("references", e.target.value)}
                  />
                )}
              </Field>
            </>
          )}
          <Field label={t.checkout.notes} error={errors.notes}>
            {(p) => (
              <textarea
                {...p}
                rows={2}
                maxLength={500}
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
              />
            )}
          </Field>
        </fieldset>

        <div>
          {couponOpen || coupon ? (
            <div>
              <label htmlFor="checkout-coupon" className="mb-1.5 block text-sm text-foam">
                {t.checkout.coupon}
              </label>
              <div className="flex gap-2">
                <input
                  id="checkout-coupon"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={32}
                  value={couponInput}
                  readOnly={Boolean(coupon)}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (couponInput.trim()) applyCoupon();
                    }
                  }}
                  aria-invalid={Boolean(couponError)}
                  aria-describedby="checkout-coupon-msg"
                  className={`${inputClass} uppercase tracking-wider ${couponError ? "border-ruby-bright" : "border-foam/15"}`}
                />
                <button
                  type="button"
                  onClick={coupon ? removeCoupon : applyCoupon}
                  disabled={!coupon && !couponInput.trim()}
                  className="min-h-12 shrink-0 cursor-pointer rounded-md border border-gold/40 px-4 text-sm text-gold transition-colors hover:border-gold hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {coupon ? t.checkout.couponRemove : t.checkout.couponApply}
                </button>
              </div>
              <p id="checkout-coupon-msg" aria-live="polite" className="mt-1 min-h-5 text-sm">
                {couponError ? (
                  <span className="text-ruby-bright">{couponError}</span>
                ) : okQuote?.coupon ? (
                  <span className="text-gold">{t.checkout.couponApplied(okQuote.coupon.code)}</span>
                ) : null}
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCouponOpen(true)}
              className="cursor-pointer text-sm text-gold underline underline-offset-4 hover:text-gold-soft"
            >
              {t.checkout.couponToggle}
            </button>
          )}
        </div>

        <section aria-labelledby="checkout-summary" className="rounded-md border border-gold/15 bg-ink/40 p-4">
          <h3 id="checkout-summary" className="text-eyebrow text-foam-faint">
            {t.checkout.summary}
          </h3>
          <ul className="mt-3 space-y-1 text-sm text-foam-muted">
            {lines.map((l) => (
              <li key={lineKey(l)}>
                {l.quantity} × {lineLabel(l, findProduct(products, l.productId))}
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1 border-t border-gold/10 pt-3 text-sm" aria-live="polite" aria-busy={quoting}>
            {!quoting && quote?.ok ? (
              <>
                <Row label={t.checkout.subtotal} value={t.language.price(quote.subtotalCents)} />
                {quote.discountCents > 0 && (
                  <Row
                    label={`${t.checkout.discount}${quote.coupon ? ` (${quote.coupon.code})` : ""}`}
                    value={`−${t.language.price(quote.discountCents)}`}
                  />
                )}
                <Row
                  label={pickup ? t.checkout.pickupShipping : t.checkout.shipping}
                  value={quote.shippingCents === 0 ? t.checkout.free : t.language.price(quote.shippingCents)}
                />
                <div className="flex items-baseline justify-between pt-2">
                  <dt className="text-foam">{t.checkout.total}</dt>
                  <dd className="font-display text-2xl tabular-nums text-gold">{t.language.price(quote.totalCents)}</dd>
                </div>
              </>
            ) : !quoting && quote && !quote.ok ? (
              <p className="rounded-md bg-ruby/25 px-3 py-2 text-foam">{quote.message}</p>
            ) : (
              <p className="text-foam-faint">{t.checkout.quoting}</p>
            )}
            {okQuote && !pickup && okQuote.freeShippingRemainingCents !== null ? (
              <p className="pt-1 text-xs text-gold">
                {t.checkout.freeShippingLeft(t.language.price(okQuote.freeShippingRemainingCents) ?? "")}
              </p>
            ) : okQuote && !pickup && zone?.freeShippingFromCents != null && okQuote.shippingCents === 0 ? (
              <p className="pt-1 text-xs text-gold">{t.checkout.freeShippingReached}</p>
            ) : null}
            {zone?.minUnits ? <p className="pt-1 text-xs text-foam-faint">{t.checkout.minUnits(zone.minUnits)}</p> : null}
            {zone?.minOrderCents ? (
              <p className="pt-1 text-xs text-foam-faint">
                {t.checkout.minOrder(t.language.price(zone.minOrderCents) ?? "")}
              </p>
            ) : null}
          </dl>
        </section>

        <div className="space-y-3">
          <Check checked={form.ageConfirmed} onChange={(v) => set("ageConfirmed", v)} error={errors.ageConfirmed}>
            {t.checkout.ageConfirm}
          </Check>
          <Check checked={form.termsAccepted} onChange={(v) => set("termsAccepted", v)} error={errors.termsAccepted}>
            {t.checkout.termsConfirm}{" "}
            <Link
              href={pathFor(locale, "terms")}
              target="_blank"
              className="text-gold underline underline-offset-2 hover:text-gold-soft"
            >
              {t.checkout.terms}
            </Link>{" "}
            {t.checkout.and}{" "}
            <Link
              href={pathFor(locale, "privacy")}
              target="_blank"
              className="text-gold underline underline-offset-2 hover:text-gold-soft"
            >
              {t.checkout.privacy}
            </Link>
            .
          </Check>
        </div>

        {/* Va aquí y no en el pie fijo: en celular el pie se comía media pantalla y casi no se veía el formulario. */}
        <div>
          <p className="text-sm text-foam-faint">{online ? t.checkout.payOnlineNote : t.checkout.payManualNote}</p>
          <button
            type="button"
            onClick={backToCart}
            className="mt-3 min-h-11 cursor-pointer text-sm text-gold underline-offset-4 hover:underline"
          >
            {t.checkout.back}
          </button>
          <p className="mt-2 text-xs text-foam-faint">{t.checkout.legal}</p>
        </div>
      </div>

      <footer className="border-t border-gold/10 px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        {footerMessage && (
          <p role="alert" tabIndex={-1} className="mb-4 rounded-md bg-ruby/25 px-4 py-3 text-sm text-foam outline-none">
            {footerMessage}
          </p>
        )}
        {okQuote && (
          <p className="mb-3 flex items-baseline justify-between text-sm text-foam-muted">
            {t.checkout.total}
            <span className="font-display text-xl tabular-nums text-foam">{t.language.price(okQuote.totalCents)}</span>
          </p>
        )}
        <button
          type="submit"
          disabled={submitting || (!quoting && quote !== null && !quote.ok)}
          aria-disabled={submitting}
          className="flex min-h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-gold px-6 font-semibold text-ink transition-[background-color,box-shadow] duration-200 hover:bg-gold-soft hover:shadow-gold-glow disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? t.checkout.submitting : online ? t.checkout.payOnline : t.checkout.payManual}
          {!submitting && <ArrowIcon className="size-4" />}
        </button>
      </footer>
    </form>
  );
}

function fieldOf(key: keyof FormState): CheckoutField | null {
  switch (key) {
    case "name":
    case "phone":
    case "email":
      return `customer.${key}`;
    case "zoneId":
    case "street":
    case "neighborhood":
    case "postalCode":
    case "references":
      return `delivery.${key}`;
    case "method":
      return null;
    case "notes":
    case "ageConfirmed":
    case "termsAccepted":
      return key;
  }
}

const inputClass =
  "block w-full rounded-md border bg-ink/60 px-4 py-3 text-foam placeholder:text-foam-faint/70 transition-colors focus:border-gold focus:outline-none aria-[invalid=true]:border-ruby-bright";

function Field({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: (props: {
    id: string;
    name: string;
    required?: boolean;
    "aria-invalid": boolean;
    "aria-describedby"?: string;
    className: string;
  }) => ReactNode;
}) {
  const t = useT();
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-foam">
        {label}
        {required && <span className="sr-only"> ({t.checkout.required})</span>}
      </label>
      {children({
        id,
        name: id,
        required,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy,
        className: `${inputClass} ${error ? "border-ruby-bright" : "border-foam/15"}`,
      })}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-foam-faint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1 text-sm text-ruby-bright">
          {error}
        </p>
      )}
    </div>
  );
}

function Check({
  checked,
  onChange,
  error,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
          className="mt-1 size-5 shrink-0 cursor-pointer accent-[#d4a537]"
        />
        <label htmlFor={id} className="cursor-pointer text-sm text-foam-muted">
          {children}
        </label>
      </div>
      {error && (
        <p id={`${id}-err`} className="ml-8 mt-1 text-sm text-ruby-bright">
          {error}
        </p>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between text-foam-muted">
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
