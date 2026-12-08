import { NextResponse } from "next/server";
import { adminAuth, adminFailure, checkAdminPassword } from "@/lib/admin";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { jsonOrNull } from "@/lib/security";
import { hashPassword, passwordProblem } from "@/lib/admin-auth/password";
import { deleteOtherSessions } from "@/lib/admin-auth/session";

/**
 * GET /api/admin/password — { hasPassword, updatedAt }
 * PUT /api/admin/password — { "current": "…", "next": "…" } pone o cambia la clave propia del negocio.
 *     `current` puede ser la clave actual o la llave maestra; no se pide si se entró con Face ID / huella.
 *     Al cambiarla se cierran las sesiones de los demás dispositivos.
 */
export async function GET(request: Request) {
  const r = await adminAuth(request);
  if ("denied" in r) return r.denied;
  const [row] = await db()<{ updated_at: string }[]>`select updated_at from admin_password where id`;
  return NextResponse.json({ hasPassword: Boolean(row), updatedAt: row?.updated_at ?? null });
}

export async function PUT(request: Request) {
  const r = await adminAuth(request);
  if ("denied" in r) return r.denied;
  const body = (await jsonOrNull(request, 2_048)) as { current?: unknown; next?: unknown } | null;
  const next = typeof body?.next === "string" ? body.next.trim() : "";
  const current = typeof body?.current === "string" ? body.current.trim() : "";
  const viaPasskey = r.auth.kind === "session" && r.auth.session.method === "passkey";
  if (!viaPasskey && !(current && current.length <= 200 && (await checkAdminPassword(current)))) {
    // 403 y no 401: el panel cierra la sesión con un 401, y aquí solo se equivocó de clave.
    return adminFailure(request, "La clave actual no es correcta.", 403);
  }
  const problem = passwordProblem(next, config.adminToken());
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const hash = await hashPassword(next);
  await db()`
    insert into admin_password (id, hash) values (true, ${hash})
    on conflict (id) do update set hash = excluded.hash, updated_at = now()`;
  const closed = await deleteOtherSessions(r.auth.kind === "session" ? r.auth.session.id : null);
  return NextResponse.json({ ok: true, closedSessions: closed });
}
