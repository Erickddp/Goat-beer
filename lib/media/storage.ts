import "server-only";
/**
 * Guarda imágenes del catálogo.
 * - Con `BLOB_READ_WRITE_TOKEN` (Vercel → Storage → Blob): en Vercel Blob, pública, con nombre aleatorio.
 *   Se habla con la API directo (el SDK trae dependencias con vulnerabilidades conocidas).
 * - Sin token, fuera de Vercel: en `public/media/uploads/` para probar en local
 *   (con `next start` hace falta `ALLOW_LOCAL_UPLOADS=1`).
 * - Sin token en Vercel: error claro (allá el disco es de solo lectura).
 */
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { config } from "@/lib/config";
import type { ImageInfo } from "./image-info";

const BLOB_API = "https://vercel.com/api/blob";
const BLOB_API_VERSION = "13";

export class StorageNotConfiguredError extends Error {}

const EXT: Record<ImageInfo["type"], string> = { png: "png", jpeg: "jpg", webp: "webp" };

/** `folder`: "beers" | "products". `name`: pista legible (id de la cerveza), se limpia. */
export async function storeImage(bytes: Uint8Array, info: ImageInfo, folder: "beers" | "products", name: string): Promise<string> {
  const clean = `${name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 40) || "foto"}-${randomBytes(6).toString("hex")}`;
  const file = `${clean}.${EXT[info.type]}`;
  const token = config.blobToken();

  if (token) {
    const pathname = `catalogo/${folder}/${file}`;
    const res = await fetch(`${BLOB_API}/?${new URLSearchParams({ pathname })}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${token}`,
        "x-api-version": BLOB_API_VERSION,
        "x-vercel-blob-store-id": token.split("_")[3] ?? "",
        "x-vercel-blob-access": "public",
        "x-content-type": info.mime,
        "x-content-length": String(bytes.byteLength),
        "x-add-random-suffix": "0",
        // Nombre único por subida: se puede guardar en caché para siempre.
        "x-cache-control-max-age": "31536000",
      },
      body: bytes as BodyInit,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Vercel Blob respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { url?: string };
    if (!data.url?.startsWith("https://")) throw new Error("Vercel Blob no devolvió la URL.");
    return data.url;
  }

  const localAllowed = !process.env.VERCEL && (process.env.NODE_ENV !== "production" || process.env.ALLOW_LOCAL_UPLOADS === "1");
  if (!localAllowed) {
    throw new StorageNotConfiguredError("Falta BLOB_READ_WRITE_TOKEN: crea un Blob store en Vercel (Storage) y conéctalo al proyecto.");
  }
  const dir = join(process.cwd(), "public", "media", "uploads", folder);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file), bytes);
  return `/media/uploads/${folder}/${file}`;
}
