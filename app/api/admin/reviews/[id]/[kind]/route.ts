import { adminGuard } from "@/lib/admin";
import { reviewPhoto } from "@/lib/reviews/repo";

/** GET /api/admin/reviews/[id]/photo | avatar — foto de cualquier reseña, para moderarla en el panel. */
export async function GET(request: Request, ctx: RouteContext<"/api/admin/reviews/[id]/[kind]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id, kind } = await ctx.params;
  const data = await reviewPhoto(id, kind, false);
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
}
