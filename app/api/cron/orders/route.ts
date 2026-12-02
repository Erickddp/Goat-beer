import { NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { config } from "@/lib/config";
import { hasBearer, purgeRateLimits } from "@/lib/security";
import { expireStaleOrders, getOrderById, ordersPendingNotification } from "@/lib/orders/repo";
import { notifyOrder } from "@/lib/notify";

/**
 * GET /api/cron/orders — mantenimiento de pedidos.
 * Vercel Cron manda `Authorization: Bearer <CRON_SECRET>` solo (ver vercel.json).
 * En Vercel Hobby el cron corre una vez al día; para vencer reservas cada pocos minutos,
 * programa un nodo Schedule en n8n que llame a esta URL con la misma cabecera.
 *
 * 1. Vence pedidos `pending` con la reserva expirada y suelta su inventario.
 * 2. Reintenta los avisos de pedidos pagados que no se pudieron enviar.
 * 3. Limpia contadores viejos del límite de peticiones.
 */
export async function GET(request: Request) {
  if (!hasBearer(request, config.cronSecret())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ ok: true, skipped: "sin base de datos" });

  const expired = await expireStaleOrders(200);
  let notified = 0;
  for (const { id } of await ordersPendingNotification(20)) {
    const o = await getOrderById(id);
    if (!o) continue;
    if (await notifyOrder(id, o.status === "pending" ? "order.created" : "order.paid")) notified++;
  }
  const purged = await purgeRateLimits();
  return NextResponse.json({ ok: true, expired, notified, purged });
}
