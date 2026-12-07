import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { getCatalogFresh } from "@/lib/catalog/server";
import { reconcileLines } from "@/lib/cart/logic";
import type { CartLine, CheckoutResult } from "@/lib/cart/types";
import { hasDatabase } from "@/lib/db";
import { checkoutMode, config, siteUrl } from "@/lib/config";
import { parseCheckoutBody } from "@/lib/orders/validate";
import { quoteErrorMessage } from "@/lib/orders/pricing";
import { apiMessages, localeOfBody } from "@/lib/i18n/api-messages";
import { pathFor, type Locale } from "@/lib/i18n/config";
import { readStoreStatus } from "@/lib/settings";
import { createOrder, expireStaleOrders, getOrderById, setPaymentUrl, transitionOrder } from "@/lib/orders/repo";
import { isPaidLike } from "@/lib/orders/status";
import { createPreference } from "@/lib/payments/mercadopago";
import { notifyOrder } from "@/lib/notify";
import { clientHash, rateLimit } from "@/lib/security";
import { reportError } from "@/lib/observability/report";

const MAX_BODY_BYTES = 16_000;

/**
 * POST /api/checkout — contrato en lib/cart/types.ts (CheckoutRequest → CheckoutResult).
 *
 * Modo (CHECKOUT_MODE):
 * - `preview` (por defecto): valida el carrito y responde `coming_soon`. Es lo que usa la demo.
 * - `manual` (plan B): crea el pedido, aparta inventario y manda a /pedido/[token] para cerrarlo por WhatsApp.
 * - `mercadopago`: crea el pedido y la preferencia de Checkout Pro; responde la URL de pago.
 *
 * Sin `customer`/`delivery` en el cuerpo, en cualquier modo, solo valida el carrito (modal actual).
 * Precios, envío, mínimo y stock se calculan SIEMPRE aquí; lo que mande el navegador es solo una petición.
 */
export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  // Antes de leer el cuerpo no sabemos el idioma: la ruta de la página (Referer) da la pista.
  let m = apiMessages(localeOfReferer(request));
  if (length > MAX_BODY_BYTES) return error(m.tooLarge, 413);

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return error(m.tooLarge, 413);
    body = JSON.parse(text);
  } catch {
    return error(m.badRequest, 400);
  }
  const locale = localeOfBody(body);
  m = apiMessages(locale);

  const limit = await rateLimit(request, "checkout", config.checkoutRateLimit(), config.checkoutRateWindowSeconds());
  if (!limit.ok) return error(m.tooMany, 429);

  const parsed = parseCheckoutBody(body);
  if (parsed.kind === "invalid") {
    return NextResponse.json<CheckoutResult>(
      { status: "error", message: parsed.message, fieldErrors: parsed.fieldErrors },
      { status: 400 },
    );
  }

  const mode = checkoutMode();
  if (parsed.kind === "cart-only" || mode === "preview" || !hasDatabase()) {
    return validateCartOnly(parsed.kind === "cart-only" ? parsed.lines : parsed.input.lines, locale);
  }

  if (mode === "mercadopago" && !config.mpAccessToken()) {
    await reportError({ source: "server", scope: "checkout-config", error: new Error("CHECKOUT_MODE=mercadopago sin MP_ACCESS_TOKEN"), path: "/api/checkout" });
    return error(m.paymentsDown, 503);
  }

  // Suelta reservas vencidas antes de apartar (el cron también lo hace, pero en Vercel Hobby corre una vez al día).
  await expireStaleOrders(20).catch((err) => reportError({ source: "server", scope: "checkout", error: err, path: "/api/checkout" }));

  let created;
  try {
    created = await createOrder({ ...parsed.input, clientHash: clientHash(request) }, mode === "manual" ? "manual" : "mercadopago");
  } catch (err) {
    await reportError({ source: "server", scope: "checkout", error: err, path: "/api/checkout" });
    return error(m.orderFailed, 503);
  }
  if (!created.ok) {
    const coupon = created.errors.find((e) => e.code === "coupon_invalid");
    const message = quoteErrorMessage(coupon ? [coupon] : created.errors, locale);
    return NextResponse.json<CheckoutResult>(
      { status: "error", message, ...(coupon && { fieldErrors: { couponCode: message } }) },
      { status: 409 },
    );
  }

  const { order, reused } = created;
  const orderUrl = `${siteUrl()}${pathFor(locale, "order", order.public_token)}`;

  if (reused && order.status !== "pending") {
    if (isPaidLike(order.status)) return redirect(orderUrl, order.public_token);
    return error(m.attemptExpired, 409);
  }

  // El pedido nuevo apartó inventario: puede haber dejado una pieza baja o agotada.
  if (!reused) after(() => checkStockAlerts());

  if (mode === "manual") {
    if (!reused) after(() => notifyOrder(order.id, "order.created"));
    return redirect(orderUrl, order.public_token);
  }

  if (order.payment_url) return redirect(order.payment_url, order.public_token);

  try {
    const full = await getOrderById(order.id);
    const pref = await createPreference({
      orderId: order.id,
      publicToken: order.public_token,
      locale,
      lines: (full?.items ?? []).map((i) => ({
        productId: i.product_id,
        name: i.product_name,
        unitPriceCents: i.unit_price_cents,
        quantity: i.quantity,
      })),
      shippingCents: order.shipping_cents,
      discountCents: order.discount_cents,
      orderNumber: order.id.replace(/-/g, "").slice(0, 6).toUpperCase(),
      customer: { name: order.customer_name, phone: order.customer_phone, email: order.customer_email },
      expiresAt: order.reserved_until ?? new Date(Date.now() + config.reservationMinutes() * 60_000),
    });
    await setPaymentUrl(order.id, pref.url);
    return redirect(pref.url, order.public_token);
  } catch (err) {
    await reportError({ source: "server", scope: "mercadopago", error: err, path: "/api/checkout" });
    await transitionOrder(order.id, "cancelled", "checkout", "No se pudo crear el pago en Mercado Pago.").catch(() => {});
    return error(m.mpFailed, 502);
  }
}

/** Modo preview: valida contra el catálogo vigente y responde "muy pronto". */
async function validateCartOnly(lines: CartLine[], locale: Locale) {
  let catalog;
  try {
    // La pausa también aplica en la demo: el carrito no avanza aunque los pagos aún no estén conectados.
    if (hasDatabase()) {
      const store = await readStoreStatus();
      if (store.paused) return error(quoteErrorMessage([{ code: "store_paused", message: store.message }], locale), 409);
    }
    catalog = await getCatalogFresh();
  } catch (err) {
    await reportError({ source: "server", scope: "checkout", error: err, path: "/api/checkout" });
    return error(apiMessages(locale).stockCheckFailed, 503);
  }
  const { lines: valid, removed, reduced } = reconcileLines(lines, catalog);
  if (valid.length === 0) return error(apiMessages(locale).cartNothingAvailable, 400);
  if (removed.length > 0 || reduced.length > 0) {
    return error(apiMessages(locale).cartChanged, 409);
  }
  return NextResponse.json<CheckoutResult>({
    status: "coming_soon",
    message: apiMessages(locale).paymentsSoon,
  });
}

function redirect(url: string, orderToken: string) {
  return NextResponse.json<CheckoutResult>({ status: "redirect", url, orderToken });
}

function error(message: string, status: number) {
  return NextResponse.json<CheckoutResult>({ status: "error", message }, { status });
}

/** Idioma de la página desde donde se compra (/en/… = inglés). Solo para los errores previos a leer el cuerpo. */
function localeOfReferer(request: Request): Locale {
  try {
    return new URL(request.headers.get("referer") ?? "").pathname.startsWith("/en") ? "en" : "es";
  } catch {
    return "es";
  }
}
