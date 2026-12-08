import "server-only";
/**
 * Sesiones del panel con cookie HttpOnly (el navegador no la puede leer desde JavaScript).
 * En la base solo queda el hash del token: con una copia de la base no se puede entrar.
 *  - Sin "recordar": cookie de pestaña y la sesión vence a las 12 h.
 *  - Con "recordar": 30 días en ese dispositivo.
 */
import { createHash, randomBytes } from "node:crypto";
import { db } from "../db/index.ts";
import { deviceLabel } from "./device.ts";

export type LoginMethod = "master" | "password" | "passkey";
export interface AdminSession {
  id: number;
  method: LoginMethod;
  createdAt: Date;
}

export const REMEMBER_DAYS = 30;
const TAB_HOURS = 12;

const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

const isHttps = (request: Request) =>
  (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "")) === "https";

/** `__Host-` en https (solo este dominio, ruta / y Secure); en http local, nombre normal. */
const cookieName = (request: Request) => (isHttps(request) ? "__Host-goat_admin" : "goat_admin");

function readToken(request: Request): string | null {
  const name = cookieName(request);
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{20,100}$/.test(v) ? v : null;
    }
  }
  return null;
}

function cookie(request: Request, value: string, maxAge: number | null): string {
  return [
    `${cookieName(request)}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    ...(isHttps(request) ? ["Secure"] : []),
    ...(maxAge === null ? [] : [`Max-Age=${maxAge}`]),
  ].join("; ");
}

export const clearSessionCookie = (request: Request) => cookie(request, "", 0);

/** Crea la sesión y devuelve la cabecera Set-Cookie. */
export async function createSession(request: Request, method: LoginMethod, remember: boolean): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const seconds = remember ? REMEMBER_DAYS * 86_400 : TAB_HOURS * 3_600;
  await db()`
    insert into admin_sessions (token_hash, label, method, remember, expires_at)
    values (${hashToken(token)}, ${deviceLabel(request.headers.get("user-agent")).slice(0, 80)}, ${method}, ${remember},
            now() + make_interval(secs => ${seconds}))`;
  // De paso, limpia las vencidas.
  await db()`delete from admin_sessions where expires_at < now() - interval '1 day'`;
  return cookie(request, token, remember ? seconds : null);
}

/** La sesión de la cookie, si existe y no ha vencido. Marca la última actividad (a lo más cada 5 min). */
export async function findSession(request: Request): Promise<AdminSession | null> {
  const token = readToken(request);
  if (!token) return null;
  const [row] = await db()<{ id: number; method: LoginMethod; created_at: Date; stale: boolean }[]>`
    select id, method, created_at, last_seen_at < now() - interval '5 minutes' as stale
    from admin_sessions where token_hash = ${hashToken(token)} and expires_at > now()`;
  if (!row) return null;
  if (row.stale) await db()`update admin_sessions set last_seen_at = now() where id = ${row.id}`;
  return { id: Number(row.id), method: row.method, createdAt: row.created_at };
}

export async function endSession(request: Request): Promise<void> {
  const token = readToken(request);
  if (token) await db()`delete from admin_sessions where token_hash = ${hashToken(token)}`;
}

export interface SessionRow {
  id: number;
  label: string;
  method: LoginMethod;
  remember: boolean;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
}

export async function listSessions(currentId: number | null): Promise<SessionRow[]> {
  const rows = await db()<Omit<SessionRow, "current">[]>`
    select id, label, method, remember, created_at, last_seen_at, expires_at
    from admin_sessions where expires_at > now() order by last_seen_at desc limit 50`;
  return rows.map((r) => ({ ...r, id: Number(r.id), current: Number(r.id) === currentId }));
}

export async function deleteSession(id: number): Promise<boolean> {
  const r = await db()`delete from admin_sessions where id = ${id}`;
  return r.count > 0;
}

/** Cierra todas menos `keepId` (o todas, si es null). Devuelve cuántas cerró. */
export async function deleteOtherSessions(keepId: number | null): Promise<number> {
  const r = keepId === null ? await db()`delete from admin_sessions` : await db()`delete from admin_sessions where id <> ${keepId}`;
  return r.count;
}

/**
 * Contra CSRF: con cookie, un cambio (POST/PATCH/DELETE) solo vale si viene de este mismo sitio.
 * SameSite=Strict ya lo impide en navegadores modernos; esto cubre a los demás.
 */
export function sameOrigin(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin) return Boolean(site);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
