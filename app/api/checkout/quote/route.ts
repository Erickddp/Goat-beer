import { NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { checkoutMode } from "@/lib/config";
import { parseLines } from "@/lib/orders/validate";
import { quoteErrorMessage } from "@/lib/orders/pricing";
import { listActiveZones, quote } from "@/lib/orders/repo";
import { rateLimit } from "@/lib/security";

/**
 * POST /api/checkout/quote — total antes de pagar (para el paso de datos de entrega).
 * Cuerpo: { lines: CartLine[], zoneId?: string }
 * Respuesta: { mode, zones, quote? } con montos en centavos. No aparta inventario.
 */
export async function POST(request: Request) {
  const mode = checkoutMode();
  if (!hasDatabase()) return NextResponse.json({ mode: "preview", zones: [] });

  const limit = await rateLimit(request, "quote", 60, 600);
  if (!limit.ok) return NextResponse.json({ error: "Demasiados intentos." }, { status: 429 });

  let body: { lines?: unknown; zoneId?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  try {
    const zones = (await listActiveZones()).map((z) => ({
      id: z.id,
      name: z.name,
      shippingCents: z.shipping_cents,
      minOrderCents: z.min_order_cents,
    }));
    const lines = parseLines(body.lines) ?? [];
    const zoneId = typeof body.zoneId === "string" ? body.zoneId : zones[0]?.id;
    if (lines.length === 0 || !zoneId) return NextResponse.json({ mode, zones });

    const q = await quote(lines, zoneId);
    return NextResponse.json({
      mode,
      zones,
      quote: q.ok
        ? {
            ok: true,
            zoneId: q.zone.id,
            subtotalCents: q.subtotalCents,
            shippingCents: q.shippingCents,
            totalCents: q.totalCents,
            lines: q.lines,
          }
        : { ok: false, message: quoteErrorMessage(q.errors), errors: q.errors },
    });
  } catch (err) {
    console.error("[quote]", err);
    return NextResponse.json({ error: "No pudimos calcular el total." }, { status: 503 });
  }
}
