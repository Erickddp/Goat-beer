import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { listAdminCatalog, recentAudit } from "@/lib/catalog/admin";

/**
 * GET /api/admin/catalog — productos (incluidos ocultos) con precio, estado, existencias, apartado
 * y vendidos en 30 días; zonas de entrega; últimos cambios del panel.
 * Cabecera: Authorization: Bearer <ADMIN_TOKEN>
 */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const [catalog, audit] = await Promise.all([listAdminCatalog(), recentAudit(20)]);
  return NextResponse.json({ ...catalog, audit }, { headers: { "Cache-Control": "no-store" } });
}
