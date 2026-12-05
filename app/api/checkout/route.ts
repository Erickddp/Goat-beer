import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { getCatalogFresh } from "@/lib/catalog/server";
import { reconcileLines } from "@/lib/cart/logic";
import type { CartLine, CheckoutResult } from "@/lib/cart/types";
import { hasDatabase } from "@/lib/db";
import { checkoutMode, config, siteUrl } from "@/lib/config";
import { parseCheckoutBody } from "@/lib/orders/validate";
import { quoteErrorMessage } from "@/lib/orders/pricing";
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
  if (length > MAX_BODY_BYTES) return error("Solicitud demasiado grande.", 413);

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return error("Solicitud demasiado grande.", 413);
    body = JSON.parse(text);
  } catch {
    return error("Solicitud inválida.", 400);
  }

  const limit = await rateLimit(request, "checkout", config.checkoutRateLimit(), config.checkoutRateWindowSeconds());
  if (!limit.ok) return error("Demasiados intentos. Espera unos minutos y vuelve a intentar.", 429);

  const parsed = parseCheckoutBody(body);
  if (parsed.kind === "invalid") {
    return NextResponse.json<CheckoutResult>(
      { status: "error", message: parsed.message, fieldErrors: parsed.fieldErrors },
      { status: 400 },
    );
  }

  const mode = checkoutMode();
  if (parsed.kind === "cart-only" || mode === "preview" || !hasDatabase()) {
    return validateCartOnly(parsed.kind === "cart-only" ? parsed.lines : parsed.input.lines);
  }

  if (mode === "mercadopago" && !config.mpAccessToken()) {
    await reportError({ source: "server", scope: "checkout-config", error: new Error("CHECKOUT_MODE=mercadopago sin MP_ACCESS_TOKEN"), path: "/api/checkout" });
    return error("El pago en línea no está disponible en este momento. Pide por WhatsApp.", 503);
  }

  // Suelta reservas vencidas antes de apartar (el cron también lo hace, pero en Vercel Hobby corre una vez al día).
  await expireStaleOrders(20).catch((err) => reportError({ source: "server", scope: "checkout", error: err, path: "/api/checkout" }));

  let created;
  try {
    created = await createOrder({ ...parsed.input, clientHash: clientHash(request) }, mode === "manual" ? "manual" : "mercadopago");
  } catch (err) {
    await reportError({ source: "server", scope: "checkout", error: err, path: "/api/checkout" });
    return error("No pudimos crear tu pedido. Intenta de nuevo en un momento.", 503);
  }
  if (!created.ok) {
    const coupon = created.errors.find((e) => e.code === "coupon_invalid");
    const message = quoteErrorMessage(coupon ? [coupon] : created.errors);
    return NextResponse.json<CheckoutResult>(
      { status: "error", message, ...(coupon && { fieldErrors: { couponCode: message } }) },
      { status: 409 },
    );
  }

  const { order, reused } = created;
  const orderUrl = `${siteUrl()}/pedido/${order.public_token}`;

  if (reused && order.status !== "pending") {
    if (isPaidLike(order.status)) return redirect(orderUrl, order.public_token);
    return error("Ese intento de compra ya venció. Vuelve a intentarlo.", 409);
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
    return error("No pudimos conectar con Mercado Pago. Intenta de nuevo o pide por WhatsApp.", 502);
  }
}

/** Modo preview: valida contra el catálogo vigente y responde "muy pronto". */
async function validateCartOnly(lines: CartLine[]) {
  let catalog;
  try {
    // La pausa también aplica en la demo: el carrito no avanza aunque los pagos aún no estén conectados.
    if (hasDatabase()) {
      const store = await readStoreStatus();
      if (store.paused) return error(quoteErrorMessage([{ code: "store_paused", message: store.message }]), 409);
    }
    catalog = await getCatalogFresh();
  } catch (err) {
    await reportError({ source: "server", scope: "checkout", error: err, path: "/api/checkout" });
    return error("No pudimos revisar el inventario. Intenta de nuevo en un momento.", 503);
  }
  const { lines: valid, removed, reduced } = reconcileLines(lines, catalog);
  if (valid.length === 0) return error("No hay productos disponibles en tu carrito.", 400);
  if (removed.length > 0 || reduced.length > 0) {
    return error("Tu carrito cambió: algunos productos se agotaron o ya no están disponibles. Revísalo de nuevo.", 409);
  }
  return NextResponse.json<CheckoutResult>({
    status: "coming_soon",
    message: "Los pagos en línea llegan muy pronto.",
  });
}

function redirect(url: string, orderToken: string) {
  return NextResponse.json<CheckoutResult>({ status: "redirect", url, orderToken });
}

function error(message: string, status: number) {
  return NextResponse.json<CheckoutResult>({ status: "error", message }, { status });
}
