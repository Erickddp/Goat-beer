import { jsonOrNull } from "@/lib/security";
import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { createZone } from "@/lib/catalog/admin";
import { parseZonePatch } from "@/lib/catalog/admin-validate";

/** POST /api/admin/zones — { "id": "el-paso", "name": "El Paso", "shippingCents": 9000 }. Nace inactiva salvo "active": true. */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const parsed = parseZonePatch(await jsonOrNull(request), true);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id, name, ...rest } = parsed.value;
  const zone = await createZone({ id: id!, name: name!, ...rest });
  if (!zone) return NextResponse.json({ error: "Ya existe una zona con ese id." }, { status: 409 });
  return NextResponse.json({ zone }, { status: 201 });
}
