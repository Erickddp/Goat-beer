import { jsonOrNull } from "@/lib/security";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { createItem } from "@/lib/catalog/admin";
import { parseItemInput } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";

/**
 * POST /api/admin/items — nueva pieza de inventario (p. ej. la botella de una cerveza nueva).
 * { "id": "ipa-frontera-355", "name": "IPA Frontera 355 ml", "unit": "botella", "stock": 120 }
 * `stock` omitido o null = sin control. Luego se asigna a productos con su receta (components).
 */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const parsed = parseItemInput(await jsonOrNull(request));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const item = await createItem(parsed.value);
  if (!item) return NextResponse.json({ error: "Ya existe una pieza con ese id." }, { status: 409 });
  revalidateTag(CATALOG_TAG, { expire: 0 });
  return NextResponse.json({ item }, { status: 201 });
}
