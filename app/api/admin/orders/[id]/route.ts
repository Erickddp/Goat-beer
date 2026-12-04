import { readJson } from "@/lib/security";
import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { getOrderById, getOrderEvents, setNeedsReview, transitionOrder } from "@/lib/orders/repo";
import { adminGuard } from "@/lib/admin";
import { allowedNext, isOrderStatus } from "@/lib/orders/status";
import { notifyOrder } from "@/lib/notify";

/**
 * GET   /api/admin/orders/[id] — pedido completo con historial y estados siguientes posibles.
 * PATCH /api/admin/orders/[id] — { "status": "preparing", "note": "Sale a las 6" }
 *                                o { "reviewed": true } para quitar la marca de revisión.
 * Cabecera: Authorization: Bearer <ADMIN_TOKEN>
 *
 * Pedidos manuales (WhatsApp): el negocio los marca `paid` al recibir la transferencia o el efectivo.
 * Cancelar o reembolsar antes de enviar regresa el inventario; después de enviar, no.
 */
const guard = adminGuard;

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

  let body: { status?: unknown; note?: unknown; notifyCustomer?: unknown; reviewed?: unknown } = {};
  const read = await readJson(request);
  if (!read.ok) return NextResponse.json({ error: "JSON inválido." }, { status: read.status });
  if (typeof read.body === "object" && read.body !== null) body = read.body as typeof body;
  if (body.status === undefined && typeof body.reviewed === "boolean") {
    if (!(await setNeedsReview(id, !body.reviewed))) {
      return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
    }
    return NextResponse.json({ order: await getOrderById(id), changed: true });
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
  if (result.changed) after(() => checkStockAlerts());
  return NextResponse.json({ order: result.order, changed: result.changed });
}
