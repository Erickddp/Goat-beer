import { NextResponse, type NextRequest } from "next/server";
import { listOrders, orderCounts } from "@/lib/orders/repo";
import { isOrderStatus } from "@/lib/orders/status";
import { adminGuard } from "@/lib/admin";

/**
 * GET /api/admin/orders?status=paid,preparing&review=1&limit=50&before=ISO&counts=1&q=ana
 * Cabecera: Authorization: Bearer <ADMIN_TOKEN>
 * Para n8n, una hoja de cálculo o el futuro panel del negocio.
 */
export async function GET(request: NextRequest) {
  const denied = await adminGuard(request);
  if (denied) return denied;

  const q = request.nextUrl.searchParams;
  const statuses = (q.get("status") ?? "").split(",").filter(isOrderStatus);
  const before = q.get("before") ? new Date(q.get("before")!) : undefined;
  const orders = await listOrders({
    statuses,
    needsReview: q.get("review") === "1",
    limit: Number(q.get("limit") ?? 50),
    search: (q.get("q") ?? "").slice(0, 60),
    before: before && !Number.isNaN(before.getTime()) ? before : undefined,
  });
  const counts = q.get("counts") === "1" ? await orderCounts() : undefined;
  return NextResponse.json({ orders, counts }, { headers: { "Cache-Control": "no-store" } });
}
