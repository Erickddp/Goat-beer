import "server-only";
/**
 * Registro y aviso de errores.
 *
 * - Cada error se escribe en consola como una línea JSON (Vercel → Logs la muestra y se puede buscar por "goat.error").
 * - Con base de datos: se agrupa por huella en `error_events` (contador, primera y última vez).
 * - Se avisa al negocio (Telegram/n8n) la primera vez y, si sigue pasando, un recordatorio cada
 *   ERROR_ALERT_QUIET_MINUTES (60). Los errores del navegador avisan desde la 3.ª repetición.
 * - Antes de guardar o avisar se quitan teléfonos, correos, tokens y contraseñas (scrub.ts).
 *
 * `reportError` nunca lanza: se puede llamar desde cualquier `catch` sin miedo.
 */
import { config } from "../config.ts";
import { db, hasDatabase } from "../db/index.ts";
import { fingerprintOf, scrubPath, scrubText, shouldAlert } from "./scrub.ts";

export type ErrorSource = "server" | "client" | "job";

export interface ErrorReport {
  source: ErrorSource;
  /** Dónde pasó: "checkout", "webhook", "cron", "render", "route"… (máx. 60). */
  scope: string;
  error: unknown;
  path?: string | null;
  digest?: string | null;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return `${err.name && err.name !== "Error" ? `${err.name}: ` : ""}${err.message || "(sin mensaje)"}`;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err) ?? String(err);
  } catch {
    return String(err);
  }
}

// Sin base de datos: no repetir el aviso del mismo error en este proceso.
const memory = new Map<string, { count: number; firstSeen: Date; lastAlertAt: Date | null }>();

export async function reportError(r: ErrorReport): Promise<void> {
  try {
    const scope = r.scope.replace(/[^\w.:-]/g, "").slice(0, 60) || "desconocido";
    const message = scrubText(errorMessage(r.error));
    const path = scrubPath(r.path);
    const digest = r.digest ? String(r.digest).slice(0, 60) : null;
    console.error(JSON.stringify({ evt: "goat.error", source: r.source, scope, path, digest, message }));
    if (r.error instanceof Error && r.error.stack && r.source !== "client") console.error(scrubText(r.error.stack, 4000));

    const fp = fingerprintOf(r.source, scope, path, message);
    const quiet = config.errorAlertQuietMinutes();
    const threshold = config.errorAlertClientThreshold();
    let alert: Alert = null;

    let stored = false;
    if (hasDatabase()) {
      try {
        alert = await recordInDb(fp, r.source, scope, message, path, digest, quiet, threshold);
        stored = true;
      } catch (dbErr) {
        // Si lo que falla es la base, igual hay que avisar: se sigue con el contador en memoria.
        console.error("[report-error] base no disponible:", errorMessage(dbErr));
      }
    }
    if (!stored) alert = recordInMemory(fp, r.source, quiet, threshold);

    if (alert) {
      const { notifyError } = await import("../notify/index.ts");
      await notifyError({ ...alert, source: r.source, scope, message, path });
    }
  } catch (err) {
    // Último recurso: nunca romper a quien reporta.
    console.error("[report-error] no se pudo registrar:", err, "· original:", r.error);
  }
}

type Alert = { id: string; count: number; firstSeen: Date; reminder: boolean } | null;

async function recordInDb(
  fp: string,
  source: ErrorSource,
  scope: string,
  message: string,
  path: string | null,
  digest: string | null,
  quiet: number,
  threshold: number,
): Promise<Alert> {
  const sql = db();
  const key = fp.slice(0, 600);
  const [row] = await sql<{ id: string; count: number; first_seen: Date; last_alert_at: Date | null }[]>`
    insert into error_events (fingerprint, source, scope, message, path, digest)
    values (${key}, ${source}, ${scope}, ${message}, ${path}, ${digest})
    on conflict (fingerprint) do update set
      count = case when error_events.resolved_at is null then error_events.count + 1 else 1 end,
      first_seen = case when error_events.resolved_at is null then error_events.first_seen else now() end,
      last_alert_at = case when error_events.resolved_at is null then error_events.last_alert_at else null end,
      last_seen = now(), message = excluded.message, digest = coalesce(excluded.digest, error_events.digest),
      resolved_at = null
    returning id::text, count, first_seen, last_alert_at`;
  if (!config.errorAlertsEnabled()) return null;
  if (!shouldAlert({ count: row.count, lastAlertAt: row.last_alert_at, source }, new Date(), quiet, threshold)) return null;
  // Reclamar el aviso de forma atómica: dos instancias con el mismo error no avisan dos veces.
  const claimed = await sql`
    update error_events set last_alert_at = now()
    where fingerprint = ${key}
      and (last_alert_at is null or last_alert_at < now() - make_interval(mins => ${quiet}))`;
  return claimed.count === 1 ? { id: row.id, count: row.count, firstSeen: row.first_seen, reminder: row.last_alert_at !== null } : null;
}

function recordInMemory(fp: string, source: ErrorSource, quiet: number, threshold: number): Alert {
  const now = new Date();
  const m = memory.get(fp) ?? { count: 0, firstSeen: now, lastAlertAt: null };
  m.count++;
  if (memory.size > 500) memory.clear();
  memory.set(fp, m);
  if (!config.errorAlertsEnabled() || !shouldAlert({ count: m.count, lastAlertAt: m.lastAlertAt, source }, now, quiet, threshold)) return null;
  const alert = { id: "", count: m.count, firstSeen: m.firstSeen, reminder: m.lastAlertAt !== null };
  m.lastAlertAt = now;
  return alert;
}

export interface ErrorEventRow {
  id: string;
  source: ErrorSource;
  scope: string;
  message: string;
  path: string | null;
  count: number;
  first_seen: Date;
  last_seen: Date;
}

/** Errores sin revisar, el más reciente primero. */
export async function openErrors(limit = 20): Promise<ErrorEventRow[]> {
  return db()<ErrorEventRow[]>`
    select id::text, source, scope, message, path, count, first_seen, last_seen
    from error_events where resolved_at is null
    order by last_seen desc limit ${limit}`;
}

/** Cuántos errores distintos sin revisar se vieron en las últimas `hours` horas. */
export async function openErrorCount(hours = 24): Promise<number> {
  const [r] = await db()<{ n: number }[]>`
    select count(*)::int as n from error_events
    where resolved_at is null and last_seen > now() - make_interval(hours => ${hours})`;
  return r.n;
}

/** Marca errores como revisados. Si vuelven a pasar, se reabren y avisan de nuevo. `all` = todos. */
export async function resolveErrors(ids: string[] | "all"): Promise<number> {
  const sql = db();
  if (ids === "all") return (await sql`update error_events set resolved_at = now() where resolved_at is null`).count;
  const clean = ids.filter((id) => /^\d{1,18}$/.test(id));
  if (clean.length === 0) return 0;
  return (await sql`update error_events set resolved_at = now() where resolved_at is null and id = any(${clean}::bigint[])`).count;
}

/** Borra errores revisados de hace más de 90 días (lo llama el cron). */
export async function purgeOldErrors(): Promise<number> {
  return (await db()`delete from error_events where resolved_at is not null and resolved_at < now() - interval '90 days'`).count;
}
