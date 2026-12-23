import { NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { checkoutMode } from "@/lib/config";
import { parseLines } from "@/lib/orders/validate";
import { normalizeCouponCode, quoteErrorMessage } from "@/lib/orders/pricing";
import { apiMessages, localeOfBody } from "@/lib/i18n/api-messages";
import { listActiveZones, quote } from "@/lib/orders/repo";
import { rateLimit, readJson } from "@/lib/security";
import { reportError } from "@/lib/observability/report";

/**
 * POST /api/checkout/quote — total antes de pagar (para el paso de datos de entrega).
 * Cuerpo: { lines: CartLine[], zoneId?: string, couponCode?: string }
 * Respuesta: { mode, zones, quote? } con montos en centavos. No aparta inventario.
 * Un cupón que no aplica no rompe la cotización: llega `quote.couponError` con el mensaje y el total sin descuento.
 */
export async function POST(request: Request) {
  const mode = checkoutMode();
  if (!hasDatabase()) return NextResponse.json({ mode: "preview", zones: [] });

  const limit = await rateLimit(request, "quote", 60, 600);
  if (!limit.ok) return NextResponse.json({ error: apiMessages().tooManyShort }, { status: 429 });

  let body: { lines?: unknown; zoneId?: unknown; couponCode?: unknown } = {};
  const read = await readJson(request);
  if (!read.ok) return NextResponse.json({ error: apiMessages().badRequest }, { status: read.status });
  if (typeof read.body === "object" && read.body !== null) body = read.body as typeof body;
  const locale = localeOfBody(read.body);
  const m = apiMessages(locale);

  try {
    const zones = (await listActiveZones()).map((z) => ({
      id: z.id,
      name: z.name,
      kind: z.kind,
      shippingCents: z.shipping_cents,
      minOrderCents: z.min_order_cents,
      minUnits: z.min_units,
      freeShippingFromCents: z.free_shipping_from_cents,
      details: z.details,
    }));
    const lines = parseLines(body.lines) ?? [];
    const zoneId = typeof body.zoneId === "string" ? body.zoneId : zones[0]?.id;
    if (lines.length === 0 || !zoneId) return NextResponse.json({ mode, zones });

    const rawCoupon = typeof body.couponCode === "string" && body.couponCode.trim() ? body.couponCode : null;
    const couponCode = rawCoupon ? normalizeCouponCode(rawCoupon) : null;
    const q = await quote(lines, zoneId, couponCode);
    return NextResponse.json({
      mode,
      zones,
      quote: q.ok
        ? {
            ok: true,
            zoneId: q.zone.id,
            subtotalCents: q.subtotalCents,
            discountCents: q.discountCents,
            shippingCents: q.shippingCents,
            totalCents: q.totalCents,
            freeShippingRemainingCents: q.freeShippingRemainingCents,
            coupon: q.coupon ? { code: q.coupon.code, kind: q.coupon.kind, value: q.coupon.value } : null,
            couponError:
              rawCoupon && !couponCode
                ? m.couponFormat
                : q.couponError
                  ? quoteErrorMessage([q.couponError], locale)
                  : null,
            lines: q.lines,
          }
        : { ok: false, message: quoteErrorMessage(q.errors, locale), errors: q.errors },
    });
  } catch (err) {
    await reportError({ source: "server", scope: "quote", error: err, path: "/api/checkout/quote" });
    return NextResponse.json({ error: m.quoteFailed }, { status: 503 });
  }
}
