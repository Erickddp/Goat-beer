import "server-only";
/**
 * Límite de peticiones (en Postgres, para que funcione entre instancias serverless)
 * y verificación de tokens de admin y cron.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { db, hasDatabase } from "./db/index.ts";

/** IP del cliente detrás del proxy de Vercel/Railway. */
export function clientIp(request: Request): string {
  const h = request.headers;
  return (
    h.get("x-real-ip") ??
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    h.get("cf-connecting-ip") ??
    "unknown"
  );
}

/**
 * Suma un intento a `bucket` para la IP y dice si se pasó del límite.
 * Guarda un hash, no la IP. Si la base falla, deja pasar (no se bloquea a nadie por un error nuestro).
 */
export async function rateLimit(request: Request, bucket: string, limit: number, windowSeconds: number) {
  if (!hasDatabase()) return { ok: true, remaining: limit };
  const key = `${bucket}:${createHash("sha256").update(clientIp(request)).digest("base64url").slice(0, 22)}`;
  try {
    const [row] = await db()<{ hits: number }[]>`
      insert into rate_limits (key, window_start, hits) values (${key}, now(), 1)
      on conflict (key) do update set
        hits = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                    then 1 else rate_limits.hits + 1 end,
        window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                    then now() else rate_limits.window_start end
      returning hits`;
    return { ok: row.hits <= limit, remaining: Math.max(0, limit - row.hits) };
  } catch (err) {
    console.error("[rate-limit]", err);
    return { ok: true, remaining: limit };
  }
}

export async function purgeRateLimits() {
  if (!hasDatabase()) return 0;
  const r = await db()`delete from rate_limits where window_start < now() - interval '1 day'`;
  return r.count;
}

function safeEqual(a: string, b: string) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** `Authorization: Bearer <secreto>`. Sin secreto configurado, siempre falso (endpoint cerrado). */
export function hasBearer(request: Request, secret: string | null): boolean {
  if (!secret || secret.length < 16) return false;
  const auth = request.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  return Boolean(m && safeEqual(m[1].trim(), secret));
}
