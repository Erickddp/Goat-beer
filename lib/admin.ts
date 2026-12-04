import "server-only";
import { NextResponse } from "next/server";
import { hasDatabase } from "./db/index.ts";
import { config } from "./config.ts";
import { db } from "./db/index.ts";
import { clientHash, hasBearer, rateLimit } from "./security.ts";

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

/**
 * Candado de las rutas /api/admin: token correcto y base de datos disponible.
 * Los intentos con token equivocado cuentan contra la IP (10 cada 15 min) para frenar adivinanzas.
 */
export async function adminGuard(request: Request): Promise<NextResponse | null> {
  // Tras 10 fallos, la IP queda fuera 15 min aunque después atine: así el bloqueo sí frena adivinanzas.
  const locked = await isLocked(request);
  if (locked) return NextResponse.json({ error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
  if (!hasBearer(request, config.adminToken())) {
    const limit = await rateLimit(request, "admin-fail", 10, 900, "closed");
    return NextResponse.json(
      { error: limit.ok ? "No autorizado." : "Demasiados intentos. Espera unos minutos." },
      { status: limit.ok ? 401 : 429 },
    );
  }
  if (!hasDatabase()) return NextResponse.json({ error: "Sin base de datos." }, { status: 503 });
  return null;
}
