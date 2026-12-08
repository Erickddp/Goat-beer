import "server-only";
/**
 * Límite de peticiones (en Postgres, para que funcione entre instancias serverless)
 * y verificación de tokens de admin y cron.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { db, hasDatabase } from "./db/index.ts";

/**
 * IP del cliente para los límites. Solo se confía en cabeceras que pone el proxy, no el navegador:
 * - En Vercel, `x-real-ip` (Vercel la reescribe siempre).
 * - Fuera de Vercel, la cabecera de `TRUSTED_IP_HEADER` (p. ej. `cf-connecting-ip` detrás de Cloudflare), o el
 *   último salto de `x-forwarded-for` (lo agrega el proxy propio; los primeros los puede inventar el cliente).
 */
export function clientIp(request: Request): string {
  const h = request.headers;
  if (process.env.VERCEL) return h.get("x-real-ip") ?? "unknown";
  const trusted = process.env.TRUSTED_IP_HEADER;
  if (trusted) return h.get(trusted)?.split(",").pop()?.trim() || "unknown";
  return h.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
}

/**
 * Suma un intento a `bucket` para la IP y dice si se pasó del límite.
 * Guarda un hash, no la IP. Si la base falla, deja pasar (no se bloquea a nadie por un error nuestro).
 */
/** Hash corto de la IP: identifica al cliente para límites sin guardar la IP. */
export const clientHash = (request: Request) =>
  createHash("sha256").update(clientIp(request)).digest("base64url").slice(0, 22);

export async function rateLimit(
  request: Request,
  bucket: string,
  limit: number,
  windowSeconds: number,
  /** `closed`: si la base falla, se niega (para candados como el de admin). */
  onError: "open" | "closed" = "open",
) {
  if (!hasDatabase()) return { ok: onError === "open", remaining: limit };
  const key = `${bucket}:${clientHash(request)}`;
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
    return { ok: onError === "open", remaining: onError === "open" ? limit : 0 };
  }
}

export async function purgeRateLimits() {
  if (!hasDatabase()) return 0;
  const r = await db()`delete from rate_limits where window_start < now() - interval '1 day'`;
  return r.count;
}

export function safeEqual(a: string, b: string) {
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

/** Igual que `readJson`, pero `null` si el cuerpo falta, es muy grande o no es JSON (las validaciones lo rechazan). */
export async function jsonOrNull(request: Request, maxBytes = 16_384): Promise<unknown> {
  const r = await readJson(request, maxBytes);
  return r.ok ? r.body : null;
}

/** Lee un cuerpo JSON con tope de tamaño (sin tope, `request.json()` lee lo que le manden). */
export async function readJson(request: Request, maxBytes = 16_384): Promise<{ ok: true; body: unknown } | { ok: false; status: 400 | 413 }> {
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > maxBytes) return { ok: false, status: 413 };
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, status: 400 };
  }
  if (Buffer.byteLength(text) > maxBytes) return { ok: false, status: 413 };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400 };
  }
}
