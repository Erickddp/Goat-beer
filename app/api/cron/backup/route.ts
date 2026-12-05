import { NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { config } from "@/lib/config";
import { hasBearer } from "@/lib/security";
import { runBackup } from "@/lib/backup/run";

export const maxDuration = 60;

/**
 * GET /api/cron/backup — respaldo diario cifrado de la base (vercel.json lo programa a diario).
 * Vercel Cron manda `Authorization: Bearer <CRON_SECRET>`. Ruta aparte del cron de pedidos para que
 * un respaldo lento o fallido no detenga el mantenimiento de pedidos.
 */
export async function GET(request: Request) {
  if (!hasBearer(request, config.cronSecret())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ ok: true, skipped: "sin base de datos" });
  const status = await runBackup("cron");
  return NextResponse.json({ ok: status.ok, name: status.name, size: status.size, pruned: status.pruned, error: status.error }, {
    status: status.ok ? 200 : 500,
  });
}
