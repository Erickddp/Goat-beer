import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { jsonOrNull } from "@/lib/security";
import { parseStorePatch } from "@/lib/catalog/admin-validate";
import { CATALOG_TAG } from "@/lib/catalog/server";
import { readStoreStatus, setStoreStatus } from "@/lib/settings";

/**
 * GET   /api/admin/settings — { store: { paused, message } }
 * PATCH /api/admin/settings — { "paused": true, "message": "Volvemos el lunes" }
 * En pausa la tienda se sigue viendo, pero el checkout y la cotización rechazan cualquier pedido.
 */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  return NextResponse.json({ store: await readStoreStatus() });
}

export async function PATCH(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const parsed = parseStorePatch(await jsonOrNull(request));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { paused, message, note } = parsed.value;
  const result = await setStoreStatus({ paused, message }, note ?? null);
  if (result.changed) revalidateTag(CATALOG_TAG, { expire: 0 });
  return NextResponse.json({ store: result.status, changed: result.changed });
}
