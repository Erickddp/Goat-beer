import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { updateBeer } from "@/lib/catalog/admin";
import { parseBeerPatch } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";
import { jsonOrNull } from "@/lib/security";

/**
 * PATCH /api/admin/beers/[id] — cualquier campo de la cerveza: textos, ficha, notas, imagen, línea/sabor,
 * `status` ("available" | "coming-soon" | "hidden") y `sortOrder`.
 * Ocultar o marcar "próximamente" una cerveza deja sin venta a todas sus presentaciones (también en el checkout).
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/beers/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const parsed = parseBeerPatch(await jsonOrNull(request, 32_768));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = await updateBeer(id, parsed.value);
  if (!result.ok) {
    if (result.reason === "not_found") return NextResponse.json({ error: "Cerveza no encontrada." }, { status: 404 });
    return NextResponse.json({ error: "Esa dirección (slug) ya la usa otra cerveza." }, { status: 409 });
  }
  if (result.changed) revalidateTag(CATALOG_TAG, { expire: 0 });
  return NextResponse.json(result);
}
