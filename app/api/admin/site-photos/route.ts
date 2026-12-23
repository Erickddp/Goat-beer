import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminGuard } from "@/lib/admin";
import { jsonOrNull } from "@/lib/security";
import { parseReviewPhoto } from "@/lib/reviews/photo";
import { addSitePhoto, listSitePhotos, PHOTO_SECTIONS, SECTION_LIMIT, type PhotoSection } from "@/lib/site-photos/repo";
import { SITE_PHOTOS_TAG } from "@/lib/site-photos/server";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** GET /api/admin/site-photos — todas las fotos de la portada (también las ocultas) y el tope por sección. */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  return NextResponse.json({ photos: await listSitePhotos({ includeHidden: true }), limits: SECTION_LIMIT });
}

/**
 * POST /api/admin/site-photos — { section: "gallery" | "crave", photo: "data:image/jpeg;base64,…", alt, title?, body? }
 * El panel reduce la foto antes de mandarla (JPEG, lado mayor 1600 px). Aquí se revisa y se le quitan los metadatos.
 */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const b = ((await jsonOrNull(request, 1_100_000)) ?? {}) as Record<string, unknown>;
  if (!PHOTO_SECTIONS.includes(b.section as PhotoSection)) return NextResponse.json({ error: "Sección inválida." }, { status: 400 });
  const section = b.section as PhotoSection;
  const photo = parseReviewPhoto(b.photo, "photo");
  if (!photo) return NextResponse.json({ error: "Foto inválida: usa una foto JPG, PNG o WebP." }, { status: 422 });
  const alt = text(b.alt, 200);
  if (alt.length < 3) return NextResponse.json({ error: "Describe en una frase qué se ve en la foto." }, { status: 400 });
  const title = text(b.title, 60) || null;
  if (section === "crave" && !title) return NextResponse.json({ error: "Escribe la frase grande de esta foto." }, { status: 400 });
  const result = await addSitePhoto({ section, ...photo, alt, title, body: text(b.body, 160) || null });
  if (!result.ok) {
    return NextResponse.json({ error: `Esta sección ya tiene ${SECTION_LIMIT[section]} fotos. Borra una para subir otra.` }, { status: 409 });
  }
  revalidateTag(SITE_PHOTOS_TAG, { expire: 0 });
  return NextResponse.json(result, { status: 201 });
}
