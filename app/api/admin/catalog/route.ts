import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { listAdminCatalog, listCoupons, recentAudit } from "@/lib/catalog/admin";

/**
 * GET /api/admin/catalog — productos (incluidos ocultos) con precio, estado, existencias, apartado
 * y vendidos en 30 días; zonas de entrega; cupones; últimos cambios del panel.
 * Cabecera: Authorization: Bearer <ADMIN_TOKEN>
 */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const [catalog, coupons, audit] = await Promise.all([listAdminCatalog(), listCoupons(), recentAudit(20)]);
  return NextResponse.json({ ...catalog, coupons, audit }, { headers: { "Cache-Control": "no-store" } });
}
