import { NextResponse, type NextRequest } from "next/server";
import { hasDatabase } from "@/lib/db";
import { config } from "@/lib/config";
import { hasBearer } from "@/lib/security";
import { listOrders } from "@/lib/orders/repo";
import { isOrderStatus } from "@/lib/orders/status";

/**
 * GET /api/admin/orders?status=paid&review=1&limit=50&before=ISO
 * Cabecera: Authorization: Bearer <ADMIN_TOKEN>
 * Para n8n, una hoja de cálculo o el futuro panel del negocio.
 */
export async function GET(request: NextRequest) {
  if (!hasBearer(request, config.adminToken())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "Sin base de datos." }, { status: 503 });

  const q = request.nextUrl.searchParams;
  const status = q.get("status");
  const before = q.get("before") ? new Date(q.get("before")!) : undefined;
  const orders = await listOrders({
    status: isOrderStatus(status) ? status : undefined,
    needsReview: q.get("review") === "1",
    limit: Number(q.get("limit") ?? 50),
    before: before && !Number.isNaN(before.getTime()) ? before : undefined,
  });
  return NextResponse.json({ orders }, { headers: { "Cache-Control": "no-store" } });
}
