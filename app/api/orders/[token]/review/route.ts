import { NextResponse, after } from "next/server";
import { hasDatabase } from "@/lib/db";
import { jsonOrNull, rateLimit } from "@/lib/security";
import { parseReviewInput } from "@/lib/reviews/validate";
import { REVIEW_BODY_BYTES } from "@/lib/reviews/photo";
import { submitReview } from "@/lib/reviews/repo";
import { notifyReview } from "@/lib/notify";
import { apiMessages, localeOfBody } from "@/lib/i18n/api-messages";

/**
 * POST /api/orders/[token]/review — reseña del comprador.
 * { "rating": 5, "body": "…", "authorName": "Ana R.", "city": "Ciudad Juárez", "productId": "mezquite-stout-6", "consent": true,
 *   "instagram": "anar", "photo": "data:image/jpeg;base64,…", "avatar": "data:image/jpeg;base64,…" } (los tres opcionales)
 * Solo pedidos entregados, una por pedido. Entra "por aprobar": se publica cuando el negocio la aprueba en el panel.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[token]/review">) {
  if (!hasDatabase()) return NextResponse.json({ error: apiMessages().reviewUnavailable }, { status: 404 });
  const limit = await rateLimit(request, "review", 10, 3600);
  if (!limit.ok) return NextResponse.json({ error: apiMessages().reviewTooMany }, { status: 429 });

  const body = await jsonOrNull(request, REVIEW_BODY_BYTES);
  const locale = localeOfBody(body);
  const m = apiMessages(locale);
  const parsed = parseReviewInput(body, locale);
  if (!parsed.ok) return NextResponse.json({ error: m.reviewCheck, fieldErrors: parsed.errors }, { status: 400 });

  const { token } = await ctx.params;
  const result = await submitReview(token, parsed.value);
  if (!result.ok) {
    const [status, error] =
      result.reason === "not_found"
        ? [404, m.reviewNoOrder]
        : result.reason === "not_delivered"
          ? [409, m.reviewNotDelivered]
          : [409, m.reviewDuplicate];
    return NextResponse.json({ error }, { status });
  }
  const r = parsed.value;
  after(() => notifyReview({ id: result.id, rating: r.rating, authorName: r.authorName, body: r.body, orderNumber: result.orderNumber, hasPhoto: Boolean(r.photo) }));
  return NextResponse.json({ ok: true, status: "pending" }, { status: 201 });
}
