import { hasDatabase } from "@/lib/db";
import { sitePhotoData } from "@/lib/site-photos/repo";

/**
 * GET /api/media/[id] — foto de la portada subida desde el panel. Las ocultas dan 404.
 * Caché de 5 minutos: al ocultar o borrar una foto deja de verse pronto.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/media/[id]">) {
  const { id } = await ctx.params;
  const data = hasDatabase() ? await sitePhotoData(id) : null;
  if (!data) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
