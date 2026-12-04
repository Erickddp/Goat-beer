import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { updateProduct } from "@/lib/catalog/admin";
import { parseProductPatch } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";

/**
 * PATCH /api/admin/products/[id] — { "priceCents": 35000, "status": "available", "stock": 40, "note": "Llegó lote 3" }
 * `priceCents: null` = precio por confirmar · `stock: null` = sin control de stock.
 * La tienda muestra el cambio en la siguiente visita; el checkout siempre lee el valor al momento.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/products/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;

  const parsed = parseProductPatch(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const result = await updateProduct(id, parsed.value);
  if (!result.ok) {
    if (result.reason === "not_found") return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });
    const n = result.reserved;
    const msg =
      result.reason === "below_reserved"
        ? `Hay ${n} apartadas por pedidos en pago: las existencias no pueden ser menos de ${n}.`
        : `Hay ${n} apartadas por pedidos en pago: espera a que se paguen o venzan para quitar el control de stock.`;
    return NextResponse.json({ error: msg }, { status: 409 });
  }
  if (result.changed) revalidateTag(CATALOG_TAG, { expire: 0 });
  return NextResponse.json(result);
}
