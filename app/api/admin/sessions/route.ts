import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/admin";
import { jsonOrNull } from "@/lib/security";
import { deleteOtherSessions, deleteSession, listSessions } from "@/lib/admin-auth/session";

/**
 * GET    /api/admin/sessions — dispositivos con sesión abierta (el actual marcado con `current`).
 * DELETE /api/admin/sessions — { "id": 12 } cierra esa sesión; { "others": true } cierra todas menos esta.
 */
export async function GET(request: Request) {
  const r = await adminAuth(request);
  if ("denied" in r) return r.denied;
  const current = r.auth.kind === "session" ? r.auth.session.id : null;
  return NextResponse.json({ sessions: await listSessions(current) });
}

export async function DELETE(request: Request) {
  const r = await adminAuth(request);
  if ("denied" in r) return r.denied;
  const current = r.auth.kind === "session" ? r.auth.session.id : null;
  const body = (await jsonOrNull(request, 1_024)) as { id?: unknown; others?: unknown } | null;
  if (body?.others === true) return NextResponse.json({ closed: await deleteOtherSessions(current) });
  if (typeof body?.id === "number" && Number.isInteger(body.id)) {
    if (body.id === current) return NextResponse.json({ error: "Para cerrar esta sesión usa “Salir”." }, { status: 400 });
    return NextResponse.json({ closed: (await deleteSession(body.id)) ? 1 : 0 });
  }
  return NextResponse.json({ error: "Falta la sesión a cerrar." }, { status: 400 });
}
