import { jsonOrNull } from "@/lib/security";
import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { createCoupon, listCoupons } from "@/lib/catalog/admin";
import { parseCouponInput } from "@/lib/catalog/admin-validate";

/** GET /api/admin/coupons — cupones con usos, pedidos pagados y lo descontado. */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  return NextResponse.json({ coupons: await listCoupons() }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/admin/coupons — crea un cupón.
 * { "code": "CABRA10", "kind": "percent" | "fixed" | "free_shipping", "value": 10 (o centavos),
 *   "minSubtotalCents": 30000, "maxUses": 100, "oncePerCustomer": true, "startsAt": "…", "endsAt": "…" }
 */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const parsed = parseCouponInput(await jsonOrNull(request));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const coupon = await createCoupon(parsed.value);
  if (!coupon) return NextResponse.json({ error: "Ya existe un cupón con ese código." }, { status: 409 });
  return NextResponse.json({ coupon }, { status: 201 });
}
