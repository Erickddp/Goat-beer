import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { jsonOrNull } from "@/lib/security";
import { listPasskeys, registerPasskey } from "@/lib/admin-auth/passkeys";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";

/**
 * GET  /api/admin/passkeys — llaves registradas (Face ID, huella…).
 * POST /api/admin/passkeys — { "response": <startRegistration()>, "name": "iPhone de Enrique" } registra la llave.
 *      Antes hay que pedir el reto en POST /api/admin/passkeys/options.
 */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  return NextResponse.json({ passkeys: await listPasskeys() });
}

export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const body = (await jsonOrNull(request, 32_768)) as { response?: RegistrationResponseJSON; name?: unknown } | null;
  if (!body?.response || typeof body.response !== "object") return NextResponse.json({ error: "Falta la llave." }, { status: 400 });
  const name = typeof body.name === "string" ? body.name : null;
  const result = await registerPasskey(request, body.response, name);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ passkey: result.passkey }, { status: 201 });
}
