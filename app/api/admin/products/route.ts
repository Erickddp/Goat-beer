import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { createProduct, updateProduct } from "@/lib/catalog/admin";
import { parseProductInput } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";
import { jsonOrNull } from "@/lib/security";

/**
 * POST /api/admin/products — nueva presentación de una cerveza (o producto suelto: surtido, mercancía).
 * { "id": "mezquite-stout-24", "beerId": "mezquite-stout", "unitsPerPack": 24, "presentation": "Caja de 24",
 *   "priceCents": 120000, "components": [{ "itemId": "mezquite-stout-355", "quantity": 24 }] }
 * Nace oculta (`status` "hidden") salvo que se mande otro estado. Estilo, ficha e imagen salen de la cerveza.
 * Paquete armable: sin `components`, con `"mixSize": 6` y `"mixOptions": [{ "itemId", "label", "beerId" }]`.
 * Precios por volumen: `"priceTiers": [{ "minQty": 2, "priceCents": 33000 }]`.
 */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const parsed = parseProductInput(await jsonOrNull(request));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = await createProduct(parsed.value);
  if (!result.ok) {
    const error =
      "itemId" in result
        ? `No existe la pieza de inventario "${result.itemId}".`
        : result.reason === "duplicate"
          ? "Ya existe un producto con ese id."
          : "No existe esa cerveza.";
    return NextResponse.json({ error }, { status: 409 });
  }
  revalidateTag(CATALOG_TAG, { expire: 0 });
  // Volumen y paquete armable se guardan con las mismas reglas que al editar.
  const { priceTiers, mixSize, mixOptions } = parsed.value;
  if (priceTiers !== undefined || mixSize !== undefined || mixOptions !== undefined) {
    const extra = await updateProduct(parsed.value.id, { priceTiers, mixSize, mixOptions });
    if (!extra.ok) {
      return NextResponse.json(
        { error: "Se creó oculto, pero el volumen o el paquete armable no se guardó: revísalo al editarlo.", reason: extra.reason },
        { status: 409 },
      );
    }
    return NextResponse.json({ product: extra.product }, { status: 201 });
  }
  return NextResponse.json({ product: result.product }, { status: 201 });
}
