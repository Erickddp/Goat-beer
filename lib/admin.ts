import "server-only";
import { NextResponse } from "next/server";
import { hasDatabase } from "./db/index.ts";
import { config } from "./config.ts";
import { db } from "./db/index.ts";
import { clientHash, hasBearer, rateLimit, safeEqual } from "./security.ts";
import { findSession, sameOrigin, type AdminSession } from "./admin-auth/session.ts";
import { verifyPassword } from "./admin-auth/password.ts";

/** Quién está entrando: con la llave maestra en la cabecera (scripts) o con la cookie de sesión (panel). */
export type AdminAuth = { kind: "bearer" } | { kind: "session"; session: AdminSession };

/** ¿Ya se pasó de fallos esta IP? Solo lee (no suma). Si la base falla, se considera bloqueada. */
async function isLocked(request: Request): Promise<boolean> {
  if (!hasDatabase()) return false;
  const key = `admin-fail:${clientHash(request)}`;
  try {
    const [row] = await db()<{ hits: number }[]>`
      select hits from rate_limits where key = ${key} and window_start >= now() - interval '900 seconds'`;
    return (row?.hits ?? 0) > 10;
  } catch {
    return true;
  }
}

const tooMany = () => NextResponse.json({ error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });

/** Suma un fallo a la IP (10 cada 15 min) y arma la respuesta. */
export async function adminFailure(request: Request, message = "No autorizado.", status: 401 | 403 = 401): Promise<NextResponse> {
  const limit = await rateLimit(request, "admin-fail", 10, 900, "closed");
  return limit.ok ? NextResponse.json({ error: message }, { status }) : tooMany();
}

/** Antes de revisar una clave: si la IP ya está bloqueada, la respuesta; si no, null. */
export async function adminLockout(request: Request): Promise<NextResponse | null> {
  return (await isLocked(request)) ? tooMany() : null;
}

/**
 * Candado de las rutas /api/admin: llave maestra (Authorization: Bearer) o sesión válida, y base disponible.
 * Los intentos con llave equivocada cuentan contra la IP (10 cada 15 min) para frenar adivinanzas.
 */
export async function adminAuth(request: Request): Promise<{ denied: NextResponse } | { auth: AdminAuth }> {
  // Tras 10 fallos, la IP queda fuera 15 min aunque después atine: así el bloqueo sí frena adivinanzas.
  const locked = await adminLockout(request);
  if (locked) return { denied: locked };
  if (request.headers.has("authorization")) {
    if (!hasBearer(request, config.adminToken())) return { denied: await adminFailure(request) };
    if (!hasDatabase()) return { denied: NextResponse.json({ error: "Sin base de datos." }, { status: 503 }) };
    return { auth: { kind: "bearer" } };
  }
  if (!hasDatabase()) return { denied: NextResponse.json({ error: "Sin base de datos." }, { status: 503 }) };
  // La cookie es un token aleatorio de 256 bits: no se adivina, así que una cookie vencida no cuenta como fallo.
  const session = await findSession(request).catch(() => null);
  if (!session) return { denied: NextResponse.json({ error: "La sesión terminó." }, { status: 401 }) };
  if (!sameOrigin(request)) return { denied: NextResponse.json({ error: "Origen no permitido." }, { status: 403 }) };
  return { auth: { kind: "session", session } };
}

export async function adminGuard(request: Request): Promise<NextResponse | null> {
  const r = await adminAuth(request);
  return "denied" in r ? r.denied : null;
}

/**
 * ¿La clave escrita abre el panel? Vale la clave propia del negocio (si ya la puso) o la llave maestra.
 * Devuelve con cuál entró, o null.
 */
export async function checkAdminPassword(password: string): Promise<"master" | "password" | null> {
  const master = config.adminToken();
  if (master && master.length >= 16 && safeEqual(password, master)) return "master";
  if (!hasDatabase()) return null;
  const [row] = await db()<{ hash: string }[]>`select hash from admin_password where id`;
  if (row && (await verifyPassword(password, row.hash))) return "password";
  return null;
}
