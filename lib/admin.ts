import "server-only";
import { NextResponse } from "next/server";
import { hasDatabase } from "./db/index.ts";
import { config } from "./config.ts";
import { hasBearer, rateLimit } from "./security.ts";

/**
 * Candado de las rutas /api/admin: token correcto y base de datos disponible.
 * Los intentos con token equivocado cuentan contra la IP (10 cada 15 min) para frenar adivinanzas.
 */
export async function adminGuard(request: Request): Promise<NextResponse | null> {
  if (!hasBearer(request, config.adminToken())) {
    const limit = await rateLimit(request, "admin-fail", 10, 900);
    return NextResponse.json(
      { error: limit.ok ? "No autorizado." : "Demasiados intentos. Espera unos minutos." },
      { status: limit.ok ? 401 : 429 },
    );
  }
  if (!hasDatabase()) return NextResponse.json({ error: "Sin base de datos." }, { status: 503 });
  return null;
}
