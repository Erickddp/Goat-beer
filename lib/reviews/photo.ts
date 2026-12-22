/**
 * Fotos de las reseñas: el navegador las reduce y las manda en JPEG dentro del JSON (data URL).
 * Aquí se revisan por su contenido y se les quitan los metadatos (ubicación, modelo del celular).
 * Pura, para probarse con `node --test`.
 */
import { imageInfo } from "../media/image-info.ts";

export type PhotoKind = "photo" | "avatar";

export interface ReviewPhoto {
  data: Uint8Array;
  width: number;
  height: number;
}

/** Topes por tipo. El navegador manda bastante menos; esto frena lo que no venga del formulario. */
export const PHOTO_LIMITS: Record<PhotoKind, { bytes: number; minSide: number; maxSide: number }> = {
  photo: { bytes: 700_000, minSide: 200, maxSide: 1600 },
  avatar: { bytes: 120_000, minSide: 64, maxSide: 512 },
};

/** Cuerpo máximo de la petición: las dos fotos en base64 más el texto. */
export const REVIEW_BODY_BYTES = Math.ceil(((PHOTO_LIMITS.photo.bytes + PHOTO_LIMITS.avatar.bytes) * 4) / 3) + 8_192;

/** Copia el JPEG sin los segmentos APP1–APP15 (EXIF, GPS, XMP, perfiles) ni comentarios. `null` si está mal formado. */
export function stripJpegMetadata(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) return null;
    const marker = b[o + 1];
    if (marker === 0xff) {
      o++;
      continue;
    }
    // Inicio de los datos de imagen: de aquí al final se copia tal cual.
    if (marker === 0xda) {
      parts.push(b.subarray(o));
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) {
        out.set(p, at);
        at += p.length;
      }
      return out;
    }
    const end = o + 2 + ((b[o + 2] << 8) | b[o + 3]);
    if (end < o + 4 || end > b.length) return null;
    const metadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!metadata) parts.push(b.subarray(o, end));
    o = end;
  }
  return null;
}

const PREFIX = "data:image/jpeg;base64,";

/** `undefined` = no mandó foto; `null` = mandó algo que no sirve. */
export function parseReviewPhoto(v: unknown, kind: PhotoKind): ReviewPhoto | null | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const limit = PHOTO_LIMITS[kind];
  if (typeof v !== "string" || !v.startsWith(PREFIX) || v.length > PREFIX.length + Math.ceil(limit.bytes / 3) * 4) return null;
  const data = stripJpegMetadata(new Uint8Array(Buffer.from(v.slice(PREFIX.length), "base64")));
  const info = data && imageInfo(data);
  if (!data || !info || data.length > limit.bytes) return null;
  if (Math.min(info.width, info.height) < limit.minSide || Math.max(info.width, info.height) > limit.maxSide) return null;
  return { data, width: info.width, height: info.height };
}
