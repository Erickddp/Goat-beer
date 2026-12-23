import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { whatsappUrl } from "@/content/site";
import { instagram } from "@/content/instagram";
import { InstagramGlyph } from "@/components/ui/Icons";
import { hasDatabase } from "@/lib/db";
import { getOrderByToken } from "@/lib/orders/repo";
import { publicOrder } from "@/lib/orders/public";
import { isPaidLike } from "@/lib/orders/status";
import { ClearCart } from "@/components/order/ClearCart";
import { LiveRefresh } from "@/components/order/LiveRefresh";
import { ReviewForm } from "@/components/reviews/ReviewForm";
import { reviewOfOrder } from "@/lib/reviews/repo";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { LOCALE_META, pathFor, type Locale } from "@/lib/i18n/config";

type Search = Record<string, string | string[] | undefined>;

/**
 * /pedido/[token] y /en/order/[token] — estado del pedido. Aquí regresa Mercado Pago (back_urls, en el idioma
 * en que se hizo el pedido) y aquí cae el modo manual.
 * TODO(frontend): diseño final. Esta versión es funcional y usa los tokens del sitio.
 */
export default function OrderPage({ token, searchParams, locale }: { token: Promise<string>; searchParams: Promise<Search>; locale: Locale }) {
  const t = getDictionary(locale);
  return (
    <main id="contenido" className="flex-1">
      <section className="mx-auto max-w-2xl px-gutter pb-section pt-36 md:pt-44">
        <Suspense fallback={<p className="text-foam-muted">{t.orderPage.loading}</p>}>
          <OrderStatus token={token} searchParams={searchParams} locale={locale} />
        </Suspense>
      </section>
    </main>
  );
}

async function OrderStatus({ token: tokenP, searchParams, locale }: { token: Promise<string>; searchParams: Promise<Search>; locale: Locale }) {
  const t = getDictionary(locale);
  const op = t.orderPage;
  const money = t.language.price;
  const token = await tokenP;
  const query = await searchParams;
  if (!hasDatabase()) notFound();

  const order = await getOrderByToken(token);
  if (!order) notFound();
  // Si viene de Mercado Pago, <LiveRefresh> confirma el pago con POST /api/orders/[token] (sin efectos al dibujar).
  const paymentId = typeof query.payment_id === "string" && /^\d{1,20}$/.test(query.payment_id) ? query.payment_id : null;

  const o = publicOrder(order);
  const review = o.status === "delivered" ? await reviewOfOrder(order.id) : null;
  const paid = isPaidLike(o.status);
  const manualPending = o.status === "pending" && o.paymentProvider === "manual";
  const wa = whatsappUrl(t.site.whatsappOrder(o.customerFirstName, o.number));
  const until = o.reservedUntil ? formatUntil(new Date(o.reservedUntil), locale, op) : "";

  const pickup = o.fulfillment === "pickup";
  const STEPS = [
    { key: "paid", label: op.steps.paid },
    { key: "preparing", label: op.steps.preparing },
    { key: "shipped", label: pickup ? op.steps.shippedPickup : op.steps.shipped },
    { key: "delivered", label: op.steps.delivered },
  ] as const;
  const LEADS: Record<typeof o.status, string> = {
    pending: manualPending
      ? op.leads.manual
      : o.lastPaymentRejected
        ? op.leads.rejectedRetry(until)
        : o.paymentPending
          ? op.leads.ticket(until)
          : op.leads.waiting(until),
    paid: op.leads.paid(o.customerFirstName, pickup),
    preparing: op.leads.preparing(o.customerFirstName),
    shipped: pickup ? op.leads.shippedPickup(o.neighborhood) : op.leads.shipped,
    delivered: op.leads.delivered,
    rejected: op.leads.rejected,
    expired: op.leads.expired,
    cancelled: op.leads.cancelled,
    refunded: op.leads.refunded,
  };
  const lead = LEADS[o.status];
  const heading = o.lastPaymentRejected
    ? op.rejectedHeading
    : pickup && o.status === "shipped"
      ? op.status.shippedPickup
      : op.status[o.status];
  const retry = o.status === "pending" || o.status === "rejected";

  return (
    <>
      {(paid || manualPending) && <ClearCart />}
      <LiveRefresh token={token} status={o.status} paymentId={o.status === "pending" ? paymentId : null} />
      <p className="text-sm text-gold">{op.eyebrow(o.number)}</p>
      <h1 className="mt-3 font-display text-display-md font-light" aria-live="polite">
        {heading}
      </h1>
      <p className="mt-6 text-lg text-foam-muted">{lead}</p>

      {STEPS.some((s) => s.key === o.status) && (
        <ol className="mt-10 grid grid-cols-4 gap-2 text-xs sm:text-sm" aria-label={op.progressAria}>
          {STEPS.map((step, i) => {
            const reached = i <= STEPS.findIndex((s) => s.key === o.status);
            return (
              <li key={step.key} className="flex flex-col gap-2">
                <span className={`h-1 rounded-full ${reached ? "bg-gold" : "bg-foam/15"}`} />
                <span className={reached ? "text-foam" : "text-foam-muted"}>{step.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      <ul className="mt-10 divide-y divide-foam/10 border-y border-foam/10">
        {o.items.map((i) => (
          <li key={`${i.productId}-${i.name}`} className="flex justify-between gap-4 py-3">
            <span>
              {i.quantity} × {i.name}
            </span>
            <span className="tabular-nums">{money(i.unitPriceCents * i.quantity)}</span>
          </li>
        ))}
        {o.totals.discountCents > 0 && (
          <li className="flex justify-between gap-4 py-3 text-foam-muted">
            <span>
              {op.discount}
              {o.couponCode && ` (${o.couponCode})`}
            </span>
            <span className="tabular-nums">−{money(o.totals.discountCents)}</span>
          </li>
        )}
        <li className="flex justify-between gap-4 py-3 text-foam-muted">
          <span>{pickup ? op.pickupAt(o.neighborhood) : op.shippingTo(o.neighborhood)}</span>
          <span className="tabular-nums">{o.totals.shippingCents === 0 ? op.free : money(o.totals.shippingCents)}</span>
        </li>
        <li className="flex justify-between gap-4 py-3 text-lg">
          <span>{op.total}</span>
          <span className="tabular-nums text-gold">{money(o.totals.totalCents)}</span>
        </li>
      </ul>

      <div className="mt-10 flex flex-wrap gap-4">
        {retry && o.paymentUrl && (
          <a
            href={o.paymentUrl}
            className="inline-flex min-h-12 items-center rounded-md bg-gold px-6 font-medium text-ink transition-colors hover:bg-gold-soft"
          >
            {o.status === "rejected" || o.lastPaymentRejected ? op.retry : op.pay}
          </a>
        )}
        {wa && (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center rounded-md border border-gold/60 px-6 text-foam transition-colors hover:border-gold hover:text-gold-soft"
          >
            {op.whatsapp}
          </a>
        )}
        <a
          href={instagram.dmUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center gap-2 rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-[#E1306C]"
        >
          <InstagramGlyph className="size-5" />
          {op.instagram}
        </a>
        <Link
          href={o.status === "expired" || o.status === "cancelled" ? pathFor(locale, "shop") : pathFor(locale, "home")}
          className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-foam/50"
        >
          {o.status === "expired" || o.status === "cancelled" ? op.backShop : op.backHome}
        </Link>
      </div>

      {o.status === "delivered" &&
        (review ? (
          <p className="mt-12 rounded-lg border border-gold/20 bg-stout/60 p-6 text-foam-muted">
            {review.status === "published" ? op.reviewPublished : op.reviewPending}
          </p>
        ) : (
          <ReviewForm
            endpoint={`/api/orders/${token}/review`}
            optionField="productId"
            className="relative mt-12 rounded-lg border border-gold/20 bg-stout/60 p-6"
            firstName={o.customerFirstName}
            options={[...new Map(o.items.map((i) => [i.productId, { id: i.productId, name: i.name.replace(/ \(.*\)$/, "") }])).values()]}
          />
        ))}

      <p className="mt-12 text-sm text-foam-muted">
        {op.idNotice} {t.site.responsibleDrinking} {t.site.underageNotice}
      </p>
    </>
  );
}

/**
 * Termina la frase con punto: "hasta las 12:48 a.m." si es hoy (hora de Ciudad Juárez); si no, "hasta el lunes 7 a las 12:18 a. m.".
 * En inglés: "until 12:48 PM today." / "until Monday 7 at 12:18 PM." (hora de Ciudad Juárez, la misma que El Paso).
 */
function formatUntil(d: Date, locale: Locale, op: Dictionary["orderPage"]): string {
  const tz = "America/Ciudad_Juarez";
  const intl = LOCALE_META[locale].intl;
  const day = (x: Date) => x.toLocaleDateString(intl, { timeZone: tz });
  const time = d.toLocaleTimeString(intl, { timeZone: tz, hour: "numeric", minute: "2-digit" });
  if (day(d) === day(new Date())) return endWithPeriod(op.untilToday(time));
  const date = d.toLocaleDateString(intl, { timeZone: tz, weekday: "long", day: "numeric" });
  return endWithPeriod(op.untilDate(date, time));
}

const endWithPeriod = (s: string) => (s.endsWith(".") ? s : `${s}.`);
