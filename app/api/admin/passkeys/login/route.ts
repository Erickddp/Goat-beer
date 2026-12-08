import { NextResponse } from "next/server";
import { adminFailure, adminLockout } from "@/lib/admin";
import { hasDatabase } from "@/lib/db";
import { jsonOrNull } from "@/lib/security";
import { verifyLogin } from "@/lib/admin-auth/passkeys";
import { createSession, sameOrigin } from "@/lib/admin-auth/session";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";

/** POST /api/admin/passkeys/login — { "response": <startAuthentication()>, "remember": true } → cookie de sesión. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const locked = await adminLockout(request);
  if (locked) return locked;
  if (!hasDatabase()) return NextResponse.json({ error: "Sin base de datos." }, { status: 503 });
  const body = (await jsonOrNull(request, 32_768)) as { response?: AuthenticationResponseJSON; remember?: unknown } | null;
  if (!body?.response || typeof body.response !== "object" || !(await verifyLogin(request, body.response))) {
    return adminFailure(request, "Esta llave no está registrada en el panel. Entra con tu clave y actívala en Ajustes.");
  }
  const setCookie = await createSession(request, "passkey", body.remember === true);
  return NextResponse.json({ ok: true, method: "passkey" }, { headers: { "Set-Cookie": setCookie, "Cache-Control": "no-store" } });
}
