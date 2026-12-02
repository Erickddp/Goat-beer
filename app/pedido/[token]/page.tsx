import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { site, whatsappUrl } from "@/content/site";
import { formatPrice } from "@/content/products";
import { hasDatabase } from "@/lib/db";
import { getOrderByToken, applyMercadoPagoPayment } from "@/lib/orders/repo";
import { publicOrder } from "@/lib/orders/public";
import { isPaidLike } from "@/lib/orders/status";
import { getPayment } from "@/lib/payments/mercadopago";
import { config } from "@/lib/config";
import { ClearCart } from "./ClearCart";
import { LiveRefresh } from "./LiveRefresh";

const STEPS = [
  { key: "paid", label: "Pagado" },
  { key: "preparing", label: "Preparando" },
  { key: "shipped", label: "En camino" },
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

  let order = await getOrderByToken(token);
  if (!order) notFound();

  // Al volver de Mercado Pago el webhook puede tardar: se consulta el pago directamente.
  const paymentId = typeof query.payment_id === "string" ? query.payment_id : null;
  if (order.status === "pending" && order.payment_provider === "mercadopago" && paymentId && config.mpAccessToken()) {
    try {
      const payment = await getPayment(paymentId);
      if (payment.external_reference === order.id) {
        await applyMercadoPagoPayment(payment, "return");
        order = (await getOrderByToken(token)) ?? order;
      }
    } catch (err) {
      console.error("[pedido] sincronizar pago:", err);
    }
  }

  const o = publicOrder(order);
  const paid = isPaidLike(o.status);
  const manualPending = o.status === "pending" && o.paymentProvider === "manual";
  const wa = whatsappUrl(`¡Hola! Soy ${o.customerFirstName}. Mi pedido es el #${o.number} 🐐`);

  let lead: string;
  if (paid) lead = `¡Salud, ${o.customerFirstName}! Tu pago quedó confirmado. La cabra ya está en eso.`;
  else if (manualPending) lead = "Recibimos tu pedido. Te escribimos por WhatsApp para acordar el pago y la entrega.";
  else if (o.status === "pending") lead = "Estamos esperando la confirmación de tu pago. Esta página se actualiza sola en cuanto llegue.";
  else if (o.status === "expired") lead = "El tiempo para pagar este pedido se terminó. Puedes armarlo de nuevo en la tienda.";
  else lead = `Estado: ${o.statusLabel}.`;

  return (
    <>
      {(paid || manualPending) && <ClearCart />}
      <LiveRefresh token={token} status={o.status} />
      <p className="text-sm uppercase tracking-[0.2em] text-gold">Pedido #{o.number}</p>
      <h1 className="mt-3 font-display text-display-md font-light" aria-live="polite">
        {o.statusLabel}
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
          <li key={i.productId} className="flex justify-between gap-4 py-3">
            <span>
              {i.quantity} × {i.name}
            </span>
            <span className="tabular-nums">{formatPrice(i.unitPriceCents * i.quantity)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-4 py-3 text-foam-muted">
          <span>Envío a {o.neighborhood}</span>
          <span className="tabular-nums">{formatPrice(o.totals.shippingCents)}</span>
        </li>
        <li className="flex justify-between gap-4 py-3 text-lg">
          <span>Total</span>
          <span className="tabular-nums text-gold">{formatPrice(o.totals.totalCents)}</span>
        </li>
      </ul>

      <div className="mt-10 flex flex-wrap gap-4">
        {o.status === "pending" && o.paymentUrl && (
          <a
            href={o.paymentUrl}
            className="inline-flex min-h-12 items-center rounded-md bg-gold px-6 font-medium text-ink transition-colors hover:bg-gold-soft"
          >
            Ir a pagar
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
          href={o.status === "expired" ? "/tienda" : "/"}
          className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-foam/50"
        >
          {o.status === "expired" ? "Volver a la tienda" : "Volver al inicio"}
        </Link>
      </div>

      <p className="mt-12 text-sm text-foam-muted">
        Al entregar pediremos una identificación oficial. {site.legal.responsibleDrinking} {site.legal.underageNotice}
      </p>
    </>
  );
}
