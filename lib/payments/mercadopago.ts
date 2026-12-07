/**
 * Cliente mínimo de Mercado Pago (Checkout Pro) por REST, sin SDK.
 * Credenciales: MP_ACCESS_TOKEN (de prueba o de producción). MP_API_URL solo se cambia para pruebas locales.
 */
import { pathFor, type Locale } from "@/lib/i18n/config";
import { config, siteUrl } from "../config.ts";

export interface MpPreferenceInput {
  orderId: string;
  publicToken: string;
  /** Idioma del pedido: Mercado Pago regresa a /pedido/… o /en/order/…. */
  locale?: Locale;
  lines: { productId: string; name: string; unitPriceCents: number; quantity: number }[];
  shippingCents: number;
  /** Descuento de cupón. Mercado Pago no acepta precios negativos: con descuento se manda una sola línea por el total. */
  discountCents?: number;
  /** Número corto del pedido, para el título de esa línea. */
  orderNumber?: string;
  customer: { name: string; phone: string; email: string | null };
  expiresAt: Date;
}

export interface MpPayment {
  id: number | string;
  status: string; // approved | pending | in_process | authorized | rejected | cancelled | refunded | charged_back
  status_detail?: string;
  external_reference?: string | null;
  transaction_amount: number;
  currency_id: string;
  payment_type_id?: string; // credit_card | debit_card | ticket (OXXO) | bank_transfer (SPEI) | account_money
  date_of_expiration?: string | null;
  date_approved?: string | null;
}

export class MercadoPagoError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function token(): string {
  const t = config.mpAccessToken();
  if (!t) throw new MercadoPagoError("Falta MP_ACCESS_TOKEN", 0);
  return t;
}

async function mpFetch<T>(path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token()}`,
    "Content-Type": "application/json",
  };
  if (init.idempotencyKey) headers["X-Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(`${config.mpApiUrl()}${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  if (!res.ok) throw new MercadoPagoError(`Mercado Pago ${res.status}: ${text.slice(0, 300)}`, res.status);
  return JSON.parse(text) as T;
}

const pesos = (cents: number) => Math.round(cents) / 100;

/** Crea la preferencia de Checkout Pro y devuelve la URL de pago. */
export async function createPreference(input: MpPreferenceInput): Promise<{ id: string; url: string }> {
  const back = `${siteUrl()}${pathFor(input.locale ?? "es", "order", input.publicToken)}`;
  let items = input.lines.map((l) => ({
    id: l.productId,
    title: l.name,
    quantity: l.quantity,
    unit_price: pesos(l.unitPriceCents),
    currency_id: "MXN",
    category_id: "food",
  }));
  if (input.shippingCents > 0) {
    items.push({
      id: "envio",
      title: "Envío a domicilio",
      quantity: 1,
      unit_price: pesos(input.shippingCents),
      currency_id: "MXN",
      category_id: "services",
    });
  }
  const discount = input.discountCents ?? 0;
  if (discount > 0) {
    const units = input.lines.reduce((s, l) => s + l.quantity, 0);
    const subtotal = input.lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
    items = [
      {
        id: "pedido",
        title: `Pedido Drunk G.O.A.T.${input.orderNumber ? ` #${input.orderNumber}` : ""} (${units} art., con descuento)`,
        quantity: 1,
        unit_price: pesos(subtotal - discount + input.shippingCents),
        currency_id: "MXN",
        category_id: "food",
      },
    ];
  }
  const phone = input.customer.phone.startsWith("52") ? input.customer.phone.slice(2) : input.customer.phone;
  const [first, ...rest] = input.customer.name.split(" ");

  const body = {
    items,
    payer: {
      name: first,
      surname: rest.join(" ") || undefined,
      email: input.customer.email ?? undefined,
      phone: { area_code: "", number: phone },
    },
    external_reference: input.orderId,
    notification_url: `${siteUrl()}/api/checkout/webhook?source_news=webhooks`,
    back_urls: { success: back, pending: back, failure: back },
    auto_return: "approved",
    expires: true,
    expiration_date_to: input.expiresAt.toISOString(),
    statement_descriptor: config.mpStatementDescriptor(),
    // Sin cuotas sin intereses ni pagos en efectivo de vencimiento largo hasta que el cliente decida (D5).
    payment_methods: { installments: 1 },
  };

  const pref = await mpFetch<{ id: string; init_point: string }>("/checkout/preferences", {
    method: "POST",
    body: JSON.stringify(body),
    idempotencyKey: `pref-${input.orderId}`,
  });
  return { id: pref.id, url: pref.init_point };
}

export async function getPayment(paymentId: string): Promise<MpPayment> {
  if (!/^\d{1,20}$/.test(paymentId)) throw new MercadoPagoError("payment_id inválido", 400);
  return mpFetch<MpPayment>(`/v1/payments/${paymentId}`);
}
