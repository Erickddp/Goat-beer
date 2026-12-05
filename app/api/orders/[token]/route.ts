import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { hasDatabase } from "@/lib/db";
import { config } from "@/lib/config";
import { applyMercadoPagoPayment, getOrderByToken } from "@/lib/orders/repo";
import { publicOrder } from "@/lib/orders/public";
import { getPayment } from "@/lib/payments/mercadopago";
import { notifyOrder } from "@/lib/notify";
import { jsonOrNull, rateLimit } from "@/lib/security";
import { reportError } from "@/lib/observability/report";

/** GET /api/orders/[token] — estado público de un pedido (sin datos de contacto completos). */
export async function GET(_request: Request, ctx: RouteContext<"/api/orders/[token]">) {
  if (!hasDatabase()) return NextResponse.json({ error: "No disponible." }, { status: 404 });
  const { token } = await ctx.params;
  const order = await getOrderByToken(token);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  return NextResponse.json(publicOrder(order), { headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/orders/[token] — { "paymentId": "123" }
 * Al volver de Mercado Pago el webhook puede tardar: /pedido llama aquí con el `payment_id` del regreso.
 * Se consulta el pago real a la API (nunca se confía en la URL) y se aplica igual que el webhook,
 * incluido el aviso al negocio si con esto quedó pagado.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[token]">) {
  if (!hasDatabase()) return NextResponse.json({ error: "No disponible." }, { status: 404 });
  const limit = await rateLimit(request, "order-sync", 30, 600);
  if (!limit.ok) return NextResponse.json({ error: "Demasiados intentos." }, { status: 429 });

  const { token } = await ctx.params;
  const body = ((await jsonOrNull(request, 2_048)) ?? {}) as { paymentId?: unknown };
  const paymentId = typeof body.paymentId === "string" || typeof body.paymentId === "number" ? String(body.paymentId) : "";

  let order = await getOrderByToken(token);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });

  if (order.status === "pending" && order.payment_provider === "mercadopago" && /^\d{1,20}$/.test(paymentId) && config.mpAccessToken()) {
    try {
      const payment = await getPayment(paymentId);
      if (payment.external_reference === order.id) {
        const result = await applyMercadoPagoPayment(payment, "return");
        if (result.becamePaid) {
          const id = order.id;
          after(() => notifyOrder(id, "order.paid"));
          after(() => checkStockAlerts());
        }
        order = (await getOrderByToken(token)) ?? order;
      }
    } catch (err) {
      await reportError({ source: "server", scope: "payment-sync", error: err, path: "/api/orders/[token]" });
    }
  }
  return NextResponse.json(publicOrder(order), { headers: { "Cache-Control": "no-store" } });
}
