import "server-only";
/**
 * Dónde viven los respaldos cifrados.
 * - Con BLOB_READ_WRITE_TOKEN (Vercel Blob): carpeta `respaldos/`, nombre con sufijo aleatorio
 *   (la URL no se puede adivinar) y el contenido cifrado (sin la llave no sirve de nada).
 * - Sin Blob y fuera de Vercel: carpeta local BACKUP_DIR (o ./backups).
 * Se habla con la API de Blob directo, igual que lib/media/storage.ts.
 */
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { config } from "@/lib/config";

const BLOB_API = "https://vercel.com/api/blob";
const BLOB_API_VERSION = "13";
const PREFIX = "respaldos/";

export interface StoredBackup {
  name: string;
  /** Fecha del respaldo, tomada del nombre. */
  date: string;
  size: number;
  /** URL de Blob; en local, null (se descarga por el panel). */
  url: string | null;
}

export class BackupStorageError extends Error {}

/** goat-2026-12-05T1507Z.goatbk (con sufijo aleatorio en Blob). */
export const backupName = (d: Date) => `goat-${d.toISOString().slice(0, 16).replace(/:/g, "")}Z.goatbk`;
const NAME = /^goat-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})Z(?:-[A-Za-z0-9]+)?\.goatbk$/;
export const dateOfName = (name: string) => {
  const m = NAME.exec(name);
  return m ? `${m[1]}T${m[2]}:${m[3]}:00Z` : null;
};

function localDir(): string {
  if (process.env.VERCEL) throw new BackupStorageError("En Vercel conecta un Blob store (BLOB_READ_WRITE_TOKEN) para guardar respaldos.");
  return resolve(/*turbopackIgnore: true*/ config.backupDir() ?? join(/*turbopackIgnore: true*/ process.cwd(), "backups"));
}

const blobHeaders = (token: string) => ({ authorization: `Bearer ${token}`, "x-api-version": BLOB_API_VERSION });

export async function putBackup(name: string, bytes: Uint8Array): Promise<StoredBackup> {
  const token = config.blobToken();
  const date = dateOfName(name) ?? new Date().toISOString();
  if (token) {
    const res = await fetch(`${BLOB_API}/?${new URLSearchParams({ pathname: PREFIX + name })}`, {
      method: "PUT",
      headers: {
        ...blobHeaders(token),
        "x-vercel-blob-store-id": token.split("_")[3] ?? "",
        "x-vercel-blob-access": "public",
        "x-content-type": "application/octet-stream",
        "x-content-length": String(bytes.byteLength),
        "x-add-random-suffix": "1",
        "x-cache-control-max-age": "60",
      },
      body: bytes as BodyInit,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new BackupStorageError(`Vercel Blob respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { url?: string; pathname?: string };
    if (!data.url?.startsWith("https://")) throw new BackupStorageError("Vercel Blob no devolvió la URL.");
    return { name: (data.pathname ?? name).replace(PREFIX, ""), date, size: bytes.byteLength, url: data.url };
  }
  const dir = localDir();
  await mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ join(/*turbopackIgnore: true*/ dir, name), bytes, { mode: 0o600 });
  return { name, date, size: bytes.byteLength, url: null };
}

export async function listBackups(): Promise<StoredBackup[]> {
  const token = config.blobToken();
  const out: StoredBackup[] = [];
  if (token) {
    let cursor: string | undefined;
    do {
      const params = new URLSearchParams({ prefix: PREFIX, limit: "1000" });
      if (cursor) params.set("cursor", cursor);
      const res = await fetch(`${BLOB_API}?${params}`, { headers: blobHeaders(token), signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new BackupStorageError(`Vercel Blob (lista) respondió ${res.status}`);
      const data = (await res.json()) as { blobs?: { url: string; pathname: string; size: number }[]; cursor?: string; hasMore?: boolean };
      for (const b of data.blobs ?? []) {
        const name = b.pathname.replace(PREFIX, "");
        const date = dateOfName(name);
        if (date) out.push({ name, date, size: b.size, url: b.url });
      }
      cursor = data.hasMore ? data.cursor : undefined;
    } while (cursor);
  } else {
    const dir = localDir();
    const files = await readdir(/*turbopackIgnore: true*/ dir).catch(() => [] as string[]);
    for (const name of files) {
      const date = dateOfName(name);
      if (date) out.push({ name, date, size: (await stat(/*turbopackIgnore: true*/ join(/*turbopackIgnore: true*/ dir, name))).size, url: null });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Lee un respaldo por nombre (para descargarlo desde el panel). `null` si no existe. */
export async function readBackup(name: string): Promise<Uint8Array | null> {
  if (!dateOfName(name)) return null;
  const found = (await listBackups()).find((b) => b.name === name);
  if (!found) return null;
  if (found.url) {
    const res = await fetch(found.url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new BackupStorageError(`No se pudo descargar el respaldo (${res.status}).`);
    return new Uint8Array(await res.arrayBuffer());
  }
  return new Uint8Array(await readFile(/*turbopackIgnore: true*/ join(/*turbopackIgnore: true*/ localDir(), name)));
}

/** Borra los respaldos más viejos que `keepDays`, pero siempre deja al menos los 3 más nuevos. */
export async function pruneBackups(keepDays: number, now = new Date()): Promise<number> {
  const all = await listBackups();
  const cutoff = now.getTime() - keepDays * 86_400_000;
  const old = all.slice(3).filter((b) => new Date(b.date).getTime() < cutoff);
  if (!old.length) return 0;
  const token = config.blobToken();
  if (token) {
    const res = await fetch(`${BLOB_API}/delete`, {
      method: "POST",
      headers: { ...blobHeaders(token), "content-type": "application/json" },
      body: JSON.stringify({ urls: old.map((b) => b.url) }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new BackupStorageError(`Vercel Blob (borrar) respondió ${res.status}`);
  } else {
    const dir = localDir();
    for (const b of old) await unlink(/*turbopackIgnore: true*/ join(/*turbopackIgnore: true*/ dir, b.name)).catch(() => {});
  }
  return old.length;
}
