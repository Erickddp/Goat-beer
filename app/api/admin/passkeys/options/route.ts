import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { registrationOptions } from "@/lib/admin-auth/passkeys";

/** POST /api/admin/passkeys/options — reto para registrar una llave en este dispositivo (requiere sesión). */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  return NextResponse.json(await registrationOptions(request), { headers: { "Cache-Control": "no-store" } });
}
