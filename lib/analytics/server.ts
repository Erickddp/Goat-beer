import "server-only";
/**
 * Guarda eventos de estadísticas. Sin cookies ni IP guardada:
 * visitor = sha256(sal del día + IP + navegador), recortado. La sal vive en `settings` ('analytics.salt'),
 * cambia cada día (hora del negocio) y la de ayer se pierde: no hay forma de unir días ni de saber quién es.
 */
import { createHash, randomBytes } from "node:crypto";
import { config } from "../config.ts";
import { db } from "../db/index.ts";
import { clientIp } from "../security.ts";
import type { TrackInput } from "./classify.ts";

const today = (tz: string, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);

let cached: { day: string; salt: string } | null = null;

async function dailySalt(): Promise<string> {
  const day = today(config.timeZone());
  if (cached?.day === day) return cached.salt;
  const fresh = randomBytes(16).toString("hex");
  // Si otra instancia ya la creó hoy, gana la suya (todas cuentan con la misma sal).
  const [row] = await db()<{ value: { day: string; salt: string } }[]>`
    insert into settings (key, value) values ('analytics.salt', ${db().json({ day, salt: fresh })})
    on conflict (key) do update set value = case
      when settings.value->>'day' = ${day} then settings.value else excluded.value end, updated_at = now()
    returning value`;
  cached = row.value;
  return cached.salt;
}

export const visitorHash = (salt: string, ip: string, ua: string) =>
  createHash("sha256").update(`${salt}|${ip}|${ua}`).digest("base64url").slice(0, 22);

export async function recordEvent(request: Request, e: TrackInput): Promise<void> {
  const visitor = visitorHash(await dailySalt(), clientIp(request), request.headers.get("user-agent") ?? "");
  await db()`
    insert into analytics_events (name, path, visitor, source, device, product_id, quantity)
    values (${e.name}, ${e.path}, ${visitor}, ${e.source}, ${e.device}, ${e.productId}, ${e.quantity})`;
}

/** Se guardan 13 meses (para comparar contra el mismo mes del año pasado). Lo llama el cron. */
export async function purgeOldEvents(): Promise<number> {
  return (await db()`delete from analytics_events where created_at < now() - interval '13 months'`).count;
}
