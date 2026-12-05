import { NextResponse, after } from "next/server";
import { hasDatabase } from "@/lib/db";
import { jsonOrNull, rateLimit } from "@/lib/security";
import { parseReviewInput } from "@/lib/reviews/validate";
import { submitReview } from "@/lib/reviews/repo";
import { notifyReview } from "@/lib/notify";

/**
 * POST /api/orders/[token]/review — reseña del comprador.
 * { "rating": 5, "body": "…", "authorName": "Ana R.", "city": "Ciudad Juárez", "productId": "mezquite-stout-6", "consent": true }
 * Solo pedidos entregados, una por pedido. Entra "por aprobar": se publica cuando el negocio la aprueba en el panel.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[token]/review">) {
  if (!hasDatabase()) return NextResponse.json({ error: "No disponible." }, { status: 404 });
  const limit = await rateLimit(request, "review", 10, 3600);
  if (!limit.ok) return NextResponse.json({ error: "Demasiados intentos. Prueba más tarde." }, { status: 429 });

  const parsed = parseReviewInput(await jsonOrNull(request, 4_096));
  if (!parsed.ok) return NextResponse.json({ error: "Revisa tu reseña.", fieldErrors: parsed.errors }, { status: 400 });

  const { token } = await ctx.params;
  const result = await submitReview(token, parsed.value);
  if (!result.ok) {
    const [status, error] =
      result.reason === "not_found"
        ? [404, "Pedido no encontrado."]
        : result.reason === "not_delivered"
          ? [409, "Podrás dejar tu reseña cuando recibas tu pedido."]
          : [409, "Ya nos dejaste tu reseña de este pedido. ¡Gracias!"];
    return NextResponse.json({ error }, { status });
  }
  const r = parsed.value;
  after(() => notifyReview({ id: result.id, rating: r.rating, authorName: r.authorName, body: r.body, orderNumber: result.orderNumber }));
  return NextResponse.json({ ok: true, status: "pending" }, { status: 201 });
}
