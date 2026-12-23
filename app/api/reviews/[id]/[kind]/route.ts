import { hasDatabase } from "@/lib/db";
import { reviewPhoto } from "@/lib/reviews/repo";

/**
 * GET /api/reviews/[id]/photo | avatar — foto de una reseña ya publicada (las demás dan 404).
 * Caché de 5 minutos: al ocultar una reseña, su foto deja de verse pronto.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/reviews/[id]/[kind]">) {
  const { id, kind } = await ctx.params;
  const data = hasDatabase() ? await reviewPhoto(id, kind, true) : null;
  if (!data) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
