import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { site, whatsappUrl } from "@/content/site";
import { formatPrice } from "@/content/products";
import { hasDatabase } from "@/lib/db";
import { getOrderByToken } from "@/lib/orders/repo";
import { publicOrder } from "@/lib/orders/public";
import { isPaidLike } from "@/lib/orders/status";
import { ClearCart } from "./ClearCart";
import { LiveRefresh } from "./LiveRefresh";
import { ReviewForm } from "./ReviewForm";
import { reviewOfOrder } from "@/lib/reviews/repo";

const stepsFor = (pickup: boolean) =>
  [
    { key: "paid", label: "Pagado" },
    { key: "preparing", label: "Preparando" },
    { key: "shipped", label: pickup ? "Listo para recoger" : "En camino" },
    { key: "delivered", label: "Entregado" },
  ] as const;

export const metadata: Metadata = {
  title: `Tu pedido · ${site.brand}`,
  robots: { index: false, follow: false },
};

/**
 * /pedido/[token] — estado del pedido. Aquí regresa Mercado Pago (back_urls) y aquí cae el modo manual.
 * TODO(frontend): diseño final. Esta versión es funcional y usa los tokens del sitio.
 */
export default function OrderPage({ params, searchParams }: PageProps<"/pedido/[token]">) {
  return (
    <main id="contenido" className="flex-1">
      <section className="mx-auto max-w-2xl px-gutter pb-section pt-36 md:pt-44">
        <Suspense fallback={<p className="text-foam-muted">Buscando tu pedido…</p>}>
          <OrderStatus params={params} searchParams={searchParams} />
        </Suspense>
      </section>
    </main>
  );
}

async function OrderStatus({ params, searchParams }: Pick<PageProps<"/pedido/[token]">, "params" | "searchParams">) {
  const { token } = await params;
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
  const wa = whatsappUrl(`¡Hola! Soy ${o.customerFirstName}. Mi pedido es el #${o.number} 🐐`);

  const until = o.reservedUntil ? formatUntil(new Date(o.reservedUntil)) : null;

  const pickup = o.fulfillment === "pickup";
  const STEPS = stepsFor(pickup);
  const LEADS: Record<typeof o.status, string> = {
    pending: manualPending
      ? "Recibimos tu pedido. Te escribimos por WhatsApp para acordar el pago y la entrega."
      : o.lastPaymentRejected
        ? `Tu pago no se aprobó. Pasa seguido: intenta con otra tarjeta u otro método.${until ? ` Tu cerveza sigue apartada ${until}` : ""}`
        : o.paymentPending
          ? `Ya generaste tu ficha de pago. En cuanto pagues en OXXO o por SPEI, esta página cambia sola.${until ? ` Tu cerveza queda apartada ${until}` : ""}`
          : `Estamos esperando la confirmación de tu pago; esta página se actualiza sola.${until ? ` Tu cerveza queda apartada ${until}` : ""}`,
    paid: `¡Salud, ${o.customerFirstName}! Tu pago quedó confirmado. La cabra ya está en eso; te avisamos por WhatsApp cuando ${pickup ? "esté lista para recoger" : "salga a ruta"}.`,
    preparing: `${o.customerFirstName}, ya estamos preparando tu pedido. Bien fría, como debe ser.`,
    shipped: pickup
      ? `Ya está listo en ${o.neighborhood}: trae una identificación oficial para recogerlo.`
      : "Tu pedido va en camino. Ten a la mano una identificación oficial para recibirlo.",
    delivered: "Entregado. Que la disfrutes, y si nos cuentas qué tal, mejor.",
    rejected: "Tu pago no se aprobó. Puedes intentarlo con otra tarjeta o escribirnos por WhatsApp.",
    expired: "El tiempo para pagar este pedido se terminó y liberamos la cerveza apartada. Puedes armarlo de nuevo en la tienda.",
    cancelled: "Este pedido se canceló. Si ya habías pagado, el reembolso va en camino por el mismo medio de pago.",
    refunded: "Te reembolsamos este pedido. Según tu banco, puede tardar unos días en reflejarse.",
  };
  const lead = LEADS[o.status];
  const heading = o.lastPaymentRejected ? "Pago no aprobado" : o.statusLabel;
  const retry = o.status === "pending" || o.status === "rejected";

  return (
    <>
      {(paid || manualPending) && <ClearCart />}
      <LiveRefresh token={token} status={o.status} paymentId={o.status === "pending" ? paymentId : null} />
      <p className="text-sm uppercase tracking-[0.2em] text-gold">Pedido #{o.number}</p>
      <h1 className="mt-3 font-display text-display-md font-light" aria-live="polite">
        {heading}
      </h1>
      <p className="mt-6 text-lg text-foam-muted">{lead}</p>

      {STEPS.some((s) => s.key === o.status) && (
        <ol className="mt-10 grid grid-cols-4 gap-2 text-xs sm:text-sm" aria-label="Avance del pedido">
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
            <span className="tabular-nums">{formatPrice(i.unitPriceCents * i.quantity)}</span>
          </li>
        ))}
        {o.totals.discountCents > 0 && (
          <li className="flex justify-between gap-4 py-3 text-foam-muted">
            <span>Descuento{o.couponCode && ` (${o.couponCode})`}</span>
            <span className="tabular-nums">−{formatPrice(o.totals.discountCents)}</span>
          </li>
        )}
        <li className="flex justify-between gap-4 py-3 text-foam-muted">
          <span>{pickup ? `Recoges en ${o.neighborhood}` : `Envío a ${o.neighborhood}`}</span>
          <span className="tabular-nums">{o.totals.shippingCents === 0 ? "Gratis" : formatPrice(o.totals.shippingCents)}</span>
        </li>
        <li className="flex justify-between gap-4 py-3 text-lg">
          <span>Total</span>
          <span className="tabular-nums text-gold">{formatPrice(o.totals.totalCents)}</span>
        </li>
      </ul>

      <div className="mt-10 flex flex-wrap gap-4">
        {retry && o.paymentUrl && (
          <a
            href={o.paymentUrl}
            className="inline-flex min-h-12 items-center rounded-md bg-gold px-6 font-medium text-ink transition-colors hover:bg-gold-soft"
          >
            {o.status === "rejected" || o.lastPaymentRejected ? "Intentar de nuevo" : "Ir a pagar"}
          </a>
        )}
        {wa && (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center rounded-md border border-gold/60 px-6 text-foam transition-colors hover:border-gold hover:text-gold-soft"
          >
            Escríbenos por WhatsApp
          </a>
        )}
        <Link
          href={o.status === "expired" || o.status === "cancelled" ? "/tienda" : "/"}
          className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-foam/50"
        >
          {o.status === "expired" || o.status === "cancelled" ? "Volver a la tienda" : "Volver al inicio"}
        </Link>
      </div>

      {o.status === "delivered" &&
        (review ? (
          <p className="mt-12 rounded-lg border border-gold/20 bg-stout/60 p-6 text-foam-muted">
            {review.status === "published"
              ? "Tu reseña ya está publicada. ¡Gracias por contarnos!"
              : "Gracias por tu reseña. La publicamos en cuanto la revisemos."}
          </p>
        ) : (
          <ReviewForm
            token={token}
            firstName={o.customerFirstName}
            items={[...new Map(o.items.map((i) => [i.productId, { productId: i.productId, name: i.name.replace(/ \(.*\)$/, "") }])).values()]}
          />
        ))}

      <p className="mt-12 text-sm text-foam-muted">
        Al entregar pediremos una identificación oficial. {site.legal.responsibleDrinking} {site.legal.underageNotice}
      </p>
    </>
  );
}

/** Termina la frase con punto: "hasta las 12:48 a.m." si es hoy (hora de Ciudad Juárez); si no, "hasta el lunes 7 a las 12:18 a. m.". */
function formatUntil(d: Date): string {
  const tz = "America/Ciudad_Juarez";
  const day = (x: Date) => x.toLocaleDateString("es-MX", { timeZone: tz });
  const time = d.toLocaleTimeString("es-MX", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const end = time.endsWith(".") ? "" : ".";
  if (day(d) === day(new Date())) return `hasta las ${time}${end}`;
  const date = d.toLocaleDateString("es-MX", { timeZone: tz, weekday: "long", day: "numeric" });
  return `hasta el ${date} a las ${time}${end}`;
}
