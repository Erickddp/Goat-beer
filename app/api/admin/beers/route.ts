import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { createBeer } from "@/lib/catalog/admin";
import { parseBeerInput } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";
import { jsonOrNull } from "@/lib/security";

/**
 * POST /api/admin/beers — cerveza o sabor nuevo. Nace "próximamente" salvo que se mande `status`.
 * { "id": "mezquite-stout-cafe", "name": "Mezquite Stout Café de olla", "line": "Mezquite Stout",
 *   "flavor": "Café de olla", "style": "…", "tagline": "…", "specs": { "abv": 6.5, "ibu": 28, "srm": 32, "volumeMl": 355 },
 *   "notes": [{ "title": "Canela", "body": "…" }], "image": { "src": "/media/…", "alt": "…", "width": 500, "height": 1500 } }
 * Después: pieza de inventario (/api/admin/items) y presentaciones (/api/admin/products).
 */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const parsed = parseBeerInput(await jsonOrNull(request, 32_768));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = await createBeer(parsed.value);
  if (!result.ok) {
    const error = result.reason === "slug_taken" ? "Esa dirección (slug) ya la usa otra cerveza." : "Ya existe una cerveza con ese id.";
    return NextResponse.json({ error }, { status: 409 });
  }
  revalidateTag(CATALOG_TAG, { expire: 0 });
  return NextResponse.json({ beer: result.beer }, { status: 201 });
}
