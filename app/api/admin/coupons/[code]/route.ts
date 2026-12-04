import { jsonOrNull } from "@/lib/security";
import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { updateCoupon } from "@/lib/catalog/admin";
import { parseCouponPatch } from "@/lib/catalog/admin-validate";

/**
 * PATCH /api/admin/coupons/[code] — { "active": false } para pausarlo, o { "maxUses": 200, "endsAt": "…" }.
 * El tipo y el valor no cambian: para otra promoción se crea otro código (así las cuentas cuadran).
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/coupons/[code]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { code } = await ctx.params;
  const body = (await jsonOrNull(request)) as { note?: unknown } | null;
  const parsed = parseCouponPatch(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const note = typeof body?.note === "string" ? body.note.slice(0, 300) : null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(code).toUpperCase();
  } catch {
    return NextResponse.json({ error: "Cupón no encontrado." }, { status: 404 });
  }
  const coupon = await updateCoupon(decoded, parsed.value, note);
  if (!coupon) return NextResponse.json({ error: "Cupón no encontrado." }, { status: 404 });
  return NextResponse.json({ coupon });
}
