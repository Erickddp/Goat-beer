import { NextResponse, after } from "next/server";
import { hasDatabase } from "@/lib/db";
import { jsonOrNull, rateLimit } from "@/lib/security";
import { REVIEW_BODY_BYTES } from "@/lib/reviews/photo";
import { parseReviewInput } from "@/lib/reviews/validate";
import { submitOpenReview } from "@/lib/reviews/repo";
import { notifyReview } from "@/lib/notify";
import { reportError } from "@/lib/observability/report";
import { apiMessages, localeOfBody } from "@/lib/i18n/api-messages";

/**
 * POST /api/reviews — reseña abierta, para quien compró fuera del sitio (Instagram, WhatsApp, punto de venta).
 * Mismo cuerpo que la del pedido, con "beerId" en lugar de "productId". Entra "por aprobar" y sin "compra verificada".
 * 5 por hora por IP.
 */
export async function POST(request: Request) {
  if (!hasDatabase()) return NextResponse.json({ error: apiMessages().reviewUnavailable }, { status: 404 });
  const body = await jsonOrNull(request, REVIEW_BODY_BYTES);
  const locale = localeOfBody(body);
  const m = apiMessages(locale);
  // Campo trampa: las personas no lo ven. Al robot se le responde igual que si hubiera salido bien.
  if (typeof (body as { website?: unknown } | null)?.website === "string" && (body as { website: string }).website) {
    return NextResponse.json({ ok: true, status: "pending" }, { status: 201 });
  }
  const parsed = parseReviewInput(body, locale);
  if (!parsed.ok) return NextResponse.json({ error: m.reviewCheck, fieldErrors: parsed.errors }, { status: 400 });

  // Después de validar: corregir un campo no gasta intentos.
  const limit = await rateLimit(request, "review-open", 5, 3600);
  if (!limit.ok) return NextResponse.json({ error: m.reviewTooMany }, { status: 429 });

  try {
    const result = await submitOpenReview(parsed.value);
    if (!result.ok) return NextResponse.json({ error: m.reviewTooMany }, { status: 429 });
    const r = parsed.value;
    after(() =>
      notifyReview({ id: result.id, rating: r.rating, authorName: r.authorName, body: r.body, orderNumber: null, hasPhoto: Boolean(r.photo) }),
    );
    return NextResponse.json({ ok: true, status: "pending" }, { status: 201 });
  } catch (err) {
    await reportError({ source: "server", scope: "reviews", error: err, path: "/api/reviews" });
    return NextResponse.json({ error: m.reviewUnavailable }, { status: 503 });
  }
}
