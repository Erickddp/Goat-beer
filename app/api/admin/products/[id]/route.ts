import { jsonOrNull } from "@/lib/security";
import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { updateProduct } from "@/lib/catalog/admin";
import { parseProductPatch } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";

/**
 * PATCH /api/admin/products/[id] — { "priceCents": 35000, "status": "available",
 *   "components": [{ "itemId": "mezquite-stout-355", "quantity": 6 }], "note": "…" }
 * `priceCents: null` = precio por confirmar · `components: []` = sin control de stock.
 * También: `beerId` (null = suelto), `presentation` ("Six"; null = según botellas), `name`, `shortDescription`,
 * `featured` (la que se muestra primero en la tarjeta de su cerveza) y `sortOrder`.
 * Las existencias se cambian por pieza en /api/admin/items/[id].
 * La tienda muestra el cambio en la siguiente visita; el checkout siempre lee el valor al momento.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/products/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;

  const parsed = parseProductPatch(await jsonOrNull(request));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const result = await updateProduct(id, parsed.value);
  if (!result.ok) {
    if (result.reason === "not_found") return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });
    const msg =
      result.reason === "unknown_beer"
        ? "No existe esa cerveza."
        : result.reason === "bad_tiers"
          ? "Cada precio por volumen debe ser menor al precio de lista."
          : result.reason === "mix_has_recipe"
            ? "Un paquete armable no lleva receta fija: quita la receta (las botellas salen de lo que elija el cliente)."
            : `No existe la pieza de inventario "${result.itemId}".`;
    return NextResponse.json({ error: msg }, { status: 409 });
  }
  if (result.changed) {
    revalidateTag(CATALOG_TAG, { expire: 0 });
    after(() => checkStockAlerts());
  }
  return NextResponse.json(result);
}
