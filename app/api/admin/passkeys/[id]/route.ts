import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { deletePasskey } from "@/lib/admin-auth/passkeys";

/** DELETE /api/admin/passkeys/:id — quita una llave (por ejemplo, de un celular perdido). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { id } = await params;
  if (!(await deletePasskey(id))) return NextResponse.json({ error: "Esa llave ya no existe." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
