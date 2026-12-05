/** Estado del respaldo diario (se guarda en settings 'backup'). Puro: se prueba con `node --test`. */

export interface BackupStatus {
  lastAttemptAt: string | null;
  lastOkAt: string | null;
  ok: boolean | null;
  name: string | null;
  size: number | null;
  /** Filas de las tablas principales en el último respaldo bueno. */
  counts: Record<string, number> | null;
  error: string | null;
  pruned: number;
  trigger: "cron" | "panel" | null;
}

export const NO_BACKUP: BackupStatus = {
  lastAttemptAt: null,
  lastOkAt: null,
  ok: null,
  name: null,
  size: null,
  counts: null,
  error: null,
  pruned: 0,
  trigger: null,
};

/** Texto para el resumen diario si el respaldo falló o es viejo (> 36 h); `null` si todo bien o si no está configurado. */
export function backupWarning(s: BackupStatus, configured: boolean, now = new Date()): string | null {
  if (!configured) return null;
  if (s.ok === false) return `El último respaldo falló: ${s.error ?? "sin detalle"}`;
  if (!s.lastOkAt) return "Todavía no hay ningún respaldo de la base.";
  const hours = Math.floor((now.getTime() - new Date(s.lastOkAt).getTime()) / 3_600_000);
  return hours > 36 ? `El último respaldo bueno es de hace ${hours} h.` : null;
}
