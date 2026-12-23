import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { jsonOrNull } from "@/lib/security";
import { deleteReview, moderateReview } from "@/lib/reviews/repo";
import { REVIEWS_TAG } from "@/lib/reviews/server";

/**
 * PATCH /api/admin/reviews/[id] — { "status": "published" | "rejected", "note": "…" }
 * Publicar u ocultar. El texto no se edita: se publica tal como lo escribió el cliente o no se publica.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/reviews/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = ((await jsonOrNull(request)) ?? {}) as { status?: unknown; note?: unknown };
  if (body.status !== "published" && body.status !== "rejected") {
    return NextResponse.json({ error: "Estado inválido: published o rejected." }, { status: 400 });
  }
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : null;
  const result = await moderateReview(id, body.status, note);
  if (!result.ok) return NextResponse.json({ error: "Reseña no encontrada." }, { status: 404 });
  if (result.changed) revalidateTag(REVIEWS_TAG, { expire: 0 });
  return NextResponse.json(result);
}

/** DELETE /api/admin/reviews/[id] — borra para siempre una reseña oculta y sus fotos. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/reviews/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const result = await deleteReview((await ctx.params).id);
  if (!result.ok) {
    return result.reason === "not_found"
      ? NextResponse.json({ error: "Reseña no encontrada." }, { status: 404 })
      : NextResponse.json({ error: "Primero oculta la reseña." }, { status: 409 });
  }
  return NextResponse.json(result);
}
