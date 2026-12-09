import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { instagram, type InstagramPost } from "@/content/instagram";
import { mapMedia, type GraphMedia } from "./map.ts";
import { db, hasDatabase } from "@/lib/db";

export const INSTAGRAM_TAG = "instagram";

export interface InstagramFeed {
  source: "api" | "curated" | "none";
  posts: InstagramPost[];
}

const GRAPH = "https://graph.instagram.com";

interface StoredToken {
  token: string;
  /** ISO: cuándo se renovó por última vez. */
  refreshedAt: string;
  /** ISO: cuándo vence (60 días tras renovar). */
  expiresAt: string;
}

/**
 * Token vigente: el renovado que guarda el cron en `settings` ('instagram') o, si no hay, el de la variable
 * de entorno. Los tokens de larga duración duran 60 días; el cron semanal los renueva solo.
 */
export async function currentToken(): Promise<string | null> {
  const env = process.env.INSTAGRAM_ACCESS_TOKEN || null;
  if (!env || !hasDatabase()) return env;
  try {
    const [row] = await db()<{ value: Partial<StoredToken> }[]>`select value from settings where key = 'instagram'`;
    const stored = row?.value;
    if (stored?.token && stored.expiresAt && new Date(stored.expiresAt) > new Date()) return stored.token;
  } catch {
    /* sin tabla o sin conexión: seguimos con la variable de entorno */
  }
  return env;
}

/**
 * Renueva el token (Instagram pide que tenga al menos 24 h) y lo guarda en `settings`.
 * Lo llama /api/cron/instagram una vez por semana.
 */
export async function refreshToken(): Promise<{ ok: boolean; expiresAt?: string; error?: string }> {
  const token = await currentToken();
  if (!token) return { ok: false, error: "sin INSTAGRAM_ACCESS_TOKEN" };
  if (!hasDatabase()) return { ok: false, error: "sin base de datos para guardar el token renovado" };
  const url = new URL(`${GRAPH}/refresh_access_token`);
  url.searchParams.set("grant_type", "ig_refresh_token");
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return { ok: false, error: `Instagram ${res.status}` };
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) return { ok: false, error: "respuesta sin token" };
  const now = Date.now();
  const value: StoredToken = {
    token: json.access_token,
    refreshedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + (json.expires_in ?? 60 * 86400) * 1000).toISOString(),
  };
  await db()`
    insert into settings (key, value) values ('instagram', ${db().json(value as never)})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  return { ok: true, expiresAt: value.expiresAt };
}

/**
 * Últimos posts de la cuenta. Con `INSTAGRAM_ACCESS_TOKEN` usa la API oficial (caché de horas);
 * sin token o si la API falla, cae a `curatedPosts`. Nunca rompe la página.
 */
export async function getInstagramFeed(): Promise<InstagramFeed> {
  "use cache";
  cacheLife("hours");
  cacheTag(INSTAGRAM_TAG);

  const token = await currentToken();
  const curated = instagram.curatedPosts.slice(0, instagram.limit);
  if (token) {
    try {
      const url = new URL(`${GRAPH}/me/media`);
      url.searchParams.set("fields", "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp");
      url.searchParams.set("limit", String(instagram.limit));
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`Instagram ${res.status}`);
      const json = (await res.json()) as { data?: GraphMedia[] };
      const posts = mapMedia(json.data ?? [], instagram.handle);
      if (posts.length) return { source: "api", posts };
    } catch (err) {
      console.warn("[instagram] no se pudo leer el feed:", err instanceof Error ? err.message : err);
    }
  }
  return curated.length ? { source: "curated", posts: curated } : { source: "none", posts: [] };
}
