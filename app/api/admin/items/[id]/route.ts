import { jsonOrNull } from "@/lib/security";
import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { updateItem } from "@/lib/catalog/admin";
import { parseItemPatch } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";

/**
 * PATCH /api/admin/items/[id] — { "stock": 240, "note": "Llegó lote 4" } · { "addStock": 48 } · { "lowStockAt": 24 }
 * `stock: null` = sin control. No puede quedar por debajo de lo apartado por pedidos en pago.
 * Todas las presentaciones que usan la pieza (botella, six, caja, surtidos) se ajustan solas.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/items/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const parsed = parseItemPatch(await jsonOrNull(request));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = await updateItem(id, parsed.value);
  if (!result.ok) {
    if (result.reason === "not_found") return NextResponse.json({ error: "Pieza no encontrada." }, { status: 404 });
    const n = result.reserved;
    return NextResponse.json(
      { error: `Hay ${n} apartadas por pedidos en pago: las existencias no pueden ser menos de ${n}.` },
      { status: 409 },
    );
  }
  if (result.changed) revalidateTag(CATALOG_TAG, { expire: 0 });
  if (result.changed) after(() => checkStockAlerts());
  return NextResponse.json(result);
}
