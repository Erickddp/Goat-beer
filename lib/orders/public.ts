/**
 * Vista pública de un pedido (para /pedido/[token] y GET /api/orders/[token]).
 * Quien tenga el enlace ve el estado y el resumen, pero no el teléfono ni la dirección completos.
 */
import type { OrderWithItems } from "./repo.ts";
import { STATUS_LABEL_ES, type OrderStatus } from "./status.ts";

export interface PublicOrder {
  number: string;
  status: OrderStatus;
  statusLabel: string;
  paymentProvider: "mercadopago" | "manual" | null;
  paymentUrl: string | null;
  /** El último intento de pago fue rechazado y el pedido sigue abierto para reintentar. */
  lastPaymentRejected: boolean;
  /** El último pago quedó pendiente (OXXO / SPEI): el comprador ya generó su ficha. */
  paymentPending: boolean;
  reservedUntil: string | null;
  totals: { subtotalCents: number; discountCents: number; shippingCents: number; totalCents: number; currency: string };
  couponCode: string | null;
  fulfillment: "delivery" | "pickup";
  items: { productId: string; name: string; quantity: number; unitPriceCents: number }[];
  customerFirstName: string;
  phoneLast4: string;
  neighborhood: string;
  createdAt: string;
}

export function publicOrder(o: OrderWithItems): PublicOrder {
  return {
    number: o.id.replace(/-/g, "").slice(0, 6).toUpperCase(),
    status: o.status,
    statusLabel: o.fulfillment === "pickup" && o.status === "shipped" ? "Listo para recoger" : STATUS_LABEL_ES[o.status],
    paymentProvider: o.payment_provider,
    paymentUrl: o.status === "pending" ? o.payment_url : null,
    lastPaymentRejected: o.status === "pending" && (o.payment_status === "rejected" || o.payment_status === "cancelled"),
    paymentPending: o.status === "pending" && (o.payment_status === "pending" || o.payment_status === "in_process"),
    reservedUntil: o.status === "pending" && o.reserved_until ? new Date(o.reserved_until).toISOString() : null,
    totals: {
      subtotalCents: o.subtotal_cents,
      discountCents: o.discount_cents,
      shippingCents: o.shipping_cents,
      totalCents: o.total_cents,
      currency: o.currency,
    },
    couponCode: o.coupon_code,
    fulfillment: o.fulfillment,
    items: o.items.map((i) => ({
      productId: i.product_id,
      name: i.product_name,
      quantity: i.quantity,
      unitPriceCents: i.unit_price_cents,
    })),
    customerFirstName: o.customer_name.split(" ")[0] ?? "",
    phoneLast4: o.customer_phone.slice(-4),
    neighborhood: o.address.neighborhood,
    createdAt: new Date(o.created_at).toISOString(),
  };
}
