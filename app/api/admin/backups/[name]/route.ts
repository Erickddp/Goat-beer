import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { readBackup } from "@/lib/backup/storage";

/**
 * GET /api/admin/backups/[name] — descarga un respaldo (cifrado). Para abrirlo hace falta la llave:
 * `BACKUP_ENCRYPTION_KEY=… npm run db:restore -- archivo.goatbk` (ver docs/plan/respaldos-y-errores.md).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/admin/backups/[name]">) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const { name } = await ctx.params;
  const bytes = await readBackup(name);
  if (!bytes) return NextResponse.json({ error: "Respaldo no encontrado." }, { status: 404 });
  return new NextResponse(bytes as BodyInit, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}
