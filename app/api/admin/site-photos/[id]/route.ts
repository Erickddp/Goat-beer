import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { jsonOrNull } from "@/lib/security";
import { deleteSitePhoto, sitePhotoData, updateSitePhoto, type SitePhotoPatch } from "@/lib/site-photos/repo";
import { SITE_PHOTOS_TAG } from "@/lib/site-photos/server";

const UUID = /^[0-9a-f-]{36}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** GET /api/admin/site-photos/[id] — la foto para el panel, aunque esté oculta. */
export async function GET(request: Request, ctx: RouteContext<"/api/admin/site-photos/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const data = await sitePhotoData((await ctx.params).id, true);
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" } });
}

/** PATCH /api/admin/site-photos/[id] — { alt?, title?, body?, hidden?, move?: "up" | "down" } */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/site-photos/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Foto no encontrada." }, { status: 404 });
  const b = ((await jsonOrNull(request)) ?? {}) as Record<string, unknown>;
  const patch: SitePhotoPatch = {};
  if (typeof b.alt === "string") {
    patch.alt = text(b.alt, 200);
    if (patch.alt.length < 3) return NextResponse.json({ error: "Describe en una frase qué se ve en la foto." }, { status: 400 });
  }
  if (typeof b.title === "string") patch.title = text(b.title, 60) || null;
  if (typeof b.body === "string") patch.body = text(b.body, 160) || null;
  if (typeof b.hidden === "boolean") patch.hidden = b.hidden;
  if (b.move === "up" || b.move === "down") patch.move = b.move;
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: "Nada que cambiar." }, { status: 400 });
  if (!(await updateSitePhoto(id, patch))) return NextResponse.json({ error: "Foto no encontrada." }, { status: 404 });
  revalidateTag(SITE_PHOTOS_TAG, { expire: 0 });
  return NextResponse.json({ ok: true });
}

/** DELETE /api/admin/site-photos/[id] — borra la foto para siempre. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/site-photos/[id]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!UUID.test(id) || !(await deleteSitePhoto(id))) return NextResponse.json({ error: "Foto no encontrada." }, { status: 404 });
  revalidateTag(SITE_PHOTOS_TAG, { expire: 0 });
  return NextResponse.json({ ok: true });
}
