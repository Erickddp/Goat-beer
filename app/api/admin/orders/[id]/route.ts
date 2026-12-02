import { NextResponse, after } from "next/server";
import { hasDatabase } from "@/lib/db";
import { config } from "@/lib/config";
import { hasBearer } from "@/lib/security";
import { getOrderById, getOrderEvents, transitionOrder } from "@/lib/orders/repo";
import { allowedNext, isOrderStatus } from "@/lib/orders/status";
import { notifyOrder } from "@/lib/notify";

/**
 * GET   /api/admin/orders/[id] — pedido completo con historial y estados siguientes posibles.
 * PATCH /api/admin/orders/[id] — { "status": "preparing", "note": "Sale a las 6" }
 * Cabecera: Authorization: Bearer <ADMIN_TOKEN>
 *
 * Pedidos manuales (WhatsApp): el negocio los marca `paid` al recibir la transferencia o el efectivo.
 * Cancelar o reembolsar antes de enviar regresa el inventario; después de enviar, no.
 */
async function guard(request: Request) {
  if (!hasBearer(request, config.adminToken())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "Sin base de datos." }, { status: 503 });
  return null;
}

export async function GET(request: Request, ctx: RouteContext<"/api/admin/orders/[id]">) {
  const denied = await guard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const order = await getOrderById(id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  return NextResponse.json(
    { order, events: await getOrderEvents(id), allowedNext: allowedNext(order.status) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/orders/[id]">) {
  const denied = await guard(request);
  if (denied) return denied;
  const { id } = await ctx.params;

  let body: { status?: unknown; note?: unknown; notifyCustomer?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }
  if (!isOrderStatus(body.status)) return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
  const note = typeof body.note === "string" ? body.note.slice(0, 500) : null;

  const result = await transitionOrder(id, body.status, "admin", note);
  if (!result.ok) {
    if (result.reason === "not_found") return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
    return NextResponse.json(
      { error: `No se puede pasar de "${result.from}" a "${body.status}".`, allowedNext: allowedNext(result.from!) },
      { status: 409 },
    );
  }

  if (result.changed) {
    const event = result.order.status === "paid" ? "order.paid" : "order.status_changed";
    if (event === "order.paid" || body.notifyCustomer !== false) after(() => notifyOrder(id, event));
  }
  return NextResponse.json({ order: result.order, changed: result.changed });
}
