import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { config } from "@/lib/config";
import { rateLimit } from "@/lib/security";
import { readBackupStatus, runBackup } from "@/lib/backup/run";
import { listBackups } from "@/lib/backup/storage";
import { errorMessage } from "@/lib/observability/report";

export const maxDuration = 60;

/** GET /api/admin/backups — estado del último respaldo y la lista de los guardados (sin la llave, claro). */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const status = await readBackupStatus();
  let backups: Awaited<ReturnType<typeof listBackups>> = [];
  let listError: string | null = null;
  try {
    backups = (await listBackups()).slice(0, 60);
  } catch (err) {
    listError = errorMessage(err);
  }
  return NextResponse.json(
    {
      configured: Boolean(config.backupKey()),
      storage: config.blobToken() ? "blob" : "local",
      keepDays: config.backupKeepDays(),
      status,
      // La URL de Blob no se manda al navegador: se descarga por /api/admin/backups/[name].
      backups: backups.map(({ name, date, size }) => ({ name, date, size })),
      listError,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** POST /api/admin/backups — "Respaldar ahora" (máx. 6 por hora). */
export async function POST(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const limit = await rateLimit(request, "admin-backup", 6, 3600);
  if (!limit.ok) return NextResponse.json({ error: "Ya se hicieron varios respaldos esta hora. Intenta más tarde." }, { status: 429 });
  const status = await runBackup("panel");
  return NextResponse.json({ status }, { status: status.ok ? 201 : 500 });
}
