import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { hasDatabase } from "@/lib/db";
import { reportError } from "@/lib/observability/report";
import { listSitePhotos, type PhotoSection, type SitePhoto } from "./repo";

export const SITE_PHOTOS_TAG = "site-photos";

/** Dirección pública de una foto subida desde el panel. */
export const sitePhotoSrc = (id: string) => `/api/media/${id}`;

/**
 * Fotos visibles de una sección, en su orden. Vacío si no hay base, si falla o si el panel aún no sube
 * ninguna: en ese caso la portada usa las fotos que vienen con el sitio.
 */
export async function getSitePhotos(section: PhotoSection): Promise<SitePhoto[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(SITE_PHOTOS_TAG);
  if (!hasDatabase()) return [];
  try {
    return await listSitePhotos({ section });
  } catch (err) {
    await reportError({ source: "server", scope: "site-photos", error: err });
    return [];
  }
}
