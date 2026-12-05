import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { imageInfo } from "@/lib/media/image-info";
import { StorageNotConfiguredError, storeImage } from "@/lib/media/storage";
import { reportError } from "@/lib/observability/report";

/** Tope de Vercel para el cuerpo de una función: 4.5 MB. El panel reduce la foto antes de subirla. */
export const MAX_UPLOAD_BYTES = 4_000_000;

/**
 * POST /api/admin/uploads — sube una foto del catálogo (multipart: `file`, `folder` = beers | products, `name`).
 * Devuelve `{ src, width, height }` para guardarlo en la cerveza o la presentación (PATCH con `image`).
 * Solo PNG, JPEG o WebP, revisados por su contenido (no por la extensión); de 100 a 8000 px por lado.
 */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;

  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64_000) return NextResponse.json({ error: "La foto pesa más de 4 MB." }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Manda la foto como formulario (multipart)." }, { status: 400 });
  }
  const file = form.get("file");
  const folder = form.get("folder") === "products" ? "products" : "beers";
  const name = typeof form.get("name") === "string" ? String(form.get("name")) : "";
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta la foto." }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "La foto pesa más de 4 MB." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = imageInfo(bytes);
  if (!info) return NextResponse.json({ error: "Formato no válido: usa PNG, JPG o WebP." }, { status: 415 });
  if (Math.min(info.width, info.height) < 100 || Math.max(info.width, info.height) > 8000) {
    return NextResponse.json({ error: "La foto debe medir entre 100 y 8000 px por lado." }, { status: 422 });
  }

  try {
    const src = await storeImage(bytes, info, folder, name);
    return NextResponse.json({ src, width: info.width, height: info.height, type: info.type }, { status: 201 });
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) return NextResponse.json({ error: err.message }, { status: 503 });
    await reportError({ source: "server", scope: "uploads", error: err, path: "/api/admin/uploads" });
    return NextResponse.json({ error: "No se pudo guardar la foto. Intenta de nuevo." }, { status: 502 });
  }
}
