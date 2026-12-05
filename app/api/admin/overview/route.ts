import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { ownerOverview } from "@/lib/inventory/overview";

/** GET /api/admin/overview — resumen del dueño: ventas, pedidos pendientes, inventario con alertas y lo más vendido. */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  return NextResponse.json(await ownerOverview(), { headers: { "cache-control": "no-store" } });
}
