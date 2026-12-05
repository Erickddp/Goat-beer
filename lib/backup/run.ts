import "server-only";
/**
 * Respaldo diario: volcar → cifrar → guardar → borrar los viejos → anotar el resultado.
 * Lo llaman el cron (/api/cron/backup) y el botón "Respaldar ahora" del panel.
 * Si falla, avisa al negocio (Telegram/n8n) y queda anotado para el panel y el resumen diario.
 */
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { encryptBackup } from "./crypto";
import { dumpDatabase } from "./dump";
import { backupName, pruneBackups, putBackup } from "./storage";
import { notifyBackupFailed } from "@/lib/notify";
import { errorMessage, reportError } from "@/lib/observability/report";
import { scrubText } from "@/lib/observability/scrub";
import { backupWarning, NO_BACKUP, type BackupStatus } from "./status";

export { backupWarning, NO_BACKUP, type BackupStatus };

export async function readBackupStatus(): Promise<BackupStatus> {
  const [row] = await db()<{ value: Partial<BackupStatus> }[]>`select value from settings where key = 'backup'`;
  return row ? { ...NO_BACKUP, ...row.value } : NO_BACKUP;
}

async function saveStatus(s: BackupStatus) {
  await db()`
    insert into settings (key, value) values ('backup', ${db().json(s as never)})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

const MAIN = ["orders", "order_items", "products", "inventory_items", "reviews", "coupons"];

export async function runBackup(trigger: "cron" | "panel"): Promise<BackupStatus> {
  const prev = await readBackupStatus().catch(() => NO_BACKUP);
  const now = new Date();
  const key = config.backupKey();
  try {
    if (!key) throw new Error("Falta BACKUP_ENCRYPTION_KEY (frase de 24+ caracteres) en las variables de entorno.");
    const { json, counts } = await dumpDatabase(db(), now);
    const file = encryptBackup(Buffer.from(json), key);
    const stored = await putBackup(backupName(now), file);
    let pruned = 0;
    try {
      pruned = await pruneBackups(config.backupKeepDays(), now);
    } catch (err) {
      // Que no se borren los viejos no invalida el respaldo de hoy.
      await reportError({ source: "job", scope: "backup-prune", error: err });
    }
    const status: BackupStatus = {
      lastAttemptAt: now.toISOString(),
      lastOkAt: now.toISOString(),
      ok: true,
      name: stored.name,
      size: stored.size,
      counts: Object.fromEntries(MAIN.filter((t) => t in counts).map((t) => [t, counts[t]])),
      error: null,
      pruned,
      trigger,
    };
    await saveStatus(status);
    return status;
  } catch (err) {
    const reason = scrubText(errorMessage(err), 300);
    const status: BackupStatus = { ...prev, lastAttemptAt: now.toISOString(), ok: false, error: reason, pruned: 0, trigger };
    await saveStatus(status).catch(() => {});
    console.error("[backup]", err);
    await notifyBackupFailed(reason);
    return status;
  }
}
