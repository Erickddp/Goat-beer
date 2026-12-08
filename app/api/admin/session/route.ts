import { NextResponse } from "next/server";
import { adminAuth, adminFailure, adminLockout, checkAdminPassword } from "@/lib/admin";
import { hasDatabase } from "@/lib/db";
import { jsonOrNull } from "@/lib/security";
import { clearSessionCookie, createSession, endSession, sameOrigin } from "@/lib/admin-auth/session";

/**
 * GET    /api/admin/session — ¿hay sesión? { ok, method } o 401.
 * POST   /api/admin/session — entrar con clave: { "password": "…", "remember": true } → cookie de sesión.
 *        Vale la clave propia del negocio o la llave maestra (ADMIN_TOKEN).
 * DELETE /api/admin/session — salir (borra la sesión de este dispositivo).
 */
export async function GET(request: Request) {
  const r = await adminAuth(request);
  if ("denied" in r) return r.denied;
  return NextResponse.json({ ok: true, method: r.auth.kind === "session" ? r.auth.session.method : "master" });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const locked = await adminLockout(request);
  if (locked) return locked;
  if (!hasDatabase()) return NextResponse.json({ error: "Sin base de datos." }, { status: 503 });
  const body = (await jsonOrNull(request, 2_048)) as { password?: unknown; remember?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password.trim() : "";
  if (!password || password.length > 200) return adminFailure(request, "Clave incorrecta.");
  const method = await checkAdminPassword(password);
  if (!method) return adminFailure(request, "Clave incorrecta.");
  const setCookie = await createSession(request, method, body?.remember === true);
  return NextResponse.json({ ok: true, method }, { headers: { "Set-Cookie": setCookie, "Cache-Control": "no-store" } });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  if (hasDatabase()) await endSession(request).catch(() => {});
  return NextResponse.json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie(request) } });
}
