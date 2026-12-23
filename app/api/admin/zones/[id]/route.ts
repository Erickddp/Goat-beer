import { jsonOrNull } from "@/lib/security";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { CATALOG_TAG } from "@/lib/catalog/server";
import { adminGuard } from "@/lib/admin";
import { updateZone } from "@/lib/catalog/admin";
import { parseZonePatch } from "@/lib/catalog/admin-validate";

/**
 * PATCH /api/admin/zones/[id] — { "shippingCents": 5000, "minOrderCents": 30000, "minUnits": 12, "active": true, "name": "…" }
 * `null` en montos = por confirmar (la zona no acepta pedidos hasta tener costo de envío).
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/zones/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = (await jsonOrNull(request)) as { note?: unknown } | null;
  const parsed = parseZonePatch(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const note = typeof body?.note === "string" ? body.note.slice(0, 300) : null;
  const zone = await updateZone(id, parsed.value, note);
  if (!zone) return NextResponse.json({ error: "Zona no encontrada." }, { status: 404 });
  // La tienda avisa del mínimo de botellas en el carrito.
  revalidateTag(CATALOG_TAG, { expire: 0 });
  return NextResponse.json({ zone });
}
