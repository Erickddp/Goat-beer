import { NextResponse } from "next/server";
import { adminLockout } from "@/lib/admin";
import { hasDatabase } from "@/lib/db";
import { rateLimit } from "@/lib/security";
import { loginOptions } from "@/lib/admin-auth/passkeys";
import { sameOrigin } from "@/lib/admin-auth/session";

/** POST /api/admin/passkeys/login/options — reto para entrar con Face ID / huella (sin sesión). */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const locked = await adminLockout(request);
  if (locked) return locked;
  if (!hasDatabase()) return NextResponse.json({ error: "Sin base de datos." }, { status: 503 });
  const limit = await rateLimit(request, "passkey-options", 30, 900, "closed");
  if (!limit.ok) return NextResponse.json({ error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
  return NextResponse.json(await loginOptions(request), { headers: { "Cache-Control": "no-store" } });
}
