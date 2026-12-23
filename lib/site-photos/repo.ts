import "server-only";
/**
 * Fotos de la portada que se manejan desde el panel (galería y "Así se sirve").
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { db } from "../db/index.ts";

export type PhotoSection = "gallery" | "crave";
export const PHOTO_SECTIONS: readonly PhotoSection[] = ["gallery", "crave"];

/** Tope por sección: la galería no crece sin fin y "Así se sirve" son pocos pasos. */
export const SECTION_LIMIT: Record<PhotoSection, number> = { gallery: 24, crave: 5 };

export interface SitePhoto {
  id: string;
  section: PhotoSection;
  position: number;
  alt: string;
  title: string | null;
  body: string | null;
  hidden: boolean;
  width: number;
  height: number;
}

const COLS = "id, section, position, alt, title, body, hidden, width, height";

export async function listSitePhotos(opts: { section?: PhotoSection; includeHidden?: boolean } = {}): Promise<SitePhoto[]> {
  const sql = db();
  return sql<SitePhoto[]>`
    select ${sql.unsafe(COLS)} from site_photos
    where true ${opts.section ? sql`and section = ${opts.section}` : sql``} ${opts.includeHidden ? sql`` : sql`and not hidden`}
    order by section, position, created_at`;
}

/** Bytes de una foto. Las ocultas solo se sirven al panel. */
export async function sitePhotoData(id: string, includeHidden = false): Promise<Buffer | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db()<{ data: Buffer }[]>`
    select data from site_photos where id = ${id} ${includeHidden ? db()`` : db()`and not hidden`}`;
  return row?.data ?? null;
}

export interface NewSitePhoto {
  section: PhotoSection;
  data: Uint8Array;
  width: number;
  height: number;
  alt: string;
  title: string | null;
  body: string | null;
}

export async function addSitePhoto(p: NewSitePhoto): Promise<{ ok: true; photo: SitePhoto } | { ok: false; reason: "full" }> {
  return db().begin(async (tx) => {
    const [{ n, last }] = await tx<{ n: number; last: number | null }[]>`
      select count(*)::int as n, max(position) as last from site_photos where section = ${p.section}`;
    if (n >= SECTION_LIMIT[p.section]) return { ok: false, reason: "full" } as const;
    const [photo] = await tx<SitePhoto[]>`
      insert into site_photos (section, position, alt, title, body, data, width, height)
      values (${p.section}, ${(last ?? -1) + 1}, ${p.alt}, ${p.title}, ${p.body}, ${Buffer.from(p.data)}, ${p.width}, ${p.height})
      returning ${tx.unsafe(COLS)}`;
    return { ok: true, photo } as const;
  });
}

export interface SitePhotoPatch {
  alt?: string;
  title?: string | null;
  body?: string | null;
  hidden?: boolean;
  /** Sube o baja un lugar dentro de su sección. */
  move?: "up" | "down";
}

export async function updateSitePhoto(id: string, patch: SitePhotoPatch): Promise<boolean> {
  return db().begin(async (tx) => {
    const [row] = await tx<{ id: string; section: PhotoSection }[]>`select id, section from site_photos where id = ${id} for update`;
    if (!row) return false;
    const set: Record<string, unknown> = {};
    for (const k of ["alt", "title", "body", "hidden"] as const) if (patch[k] !== undefined) set[k] = patch[k];
    if (Object.keys(set).length) await tx`update site_photos set ${tx(set as never)} where id = ${id}`;
    if (patch.move) {
      // Se renumeran todas: así el orden nunca queda con huecos ni empates.
      const ids = (await tx<{ id: string }[]>`
        select id from site_photos where section = ${row.section} order by position, created_at for update`).map((r) => r.id);
      const i = ids.indexOf(id);
      const j = patch.move === "up" ? i - 1 : i + 1;
      if (j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]];
      for (const [pos, pid] of ids.entries()) await tx`update site_photos set position = ${pos} where id = ${pid}`;
    }
    return true;
  });
}

export async function deleteSitePhoto(id: string): Promise<boolean> {
  const rows = await db()`delete from site_photos where id = ${id} returning id`;
  return rows.length > 0;
}
