/**
 * Respaldo manual a un archivo cifrado (el mismo formato que el respaldo diario).
 *   DATABASE_URL=postgres://… BACKUP_ENCRYPTION_KEY="frase larga" npm run db:backup
 *   … npm run db:backup -- --out ~/respaldos/goat.goatbk
 * Sin --out se guarda en ./backups/.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import postgres from "postgres";
import { encryptBackup } from "../lib/backup/crypto.ts";
import { dumpDatabase } from "../lib/backup/dump.ts";

const url = process.env.DATABASE_URL;
const key = process.env.BACKUP_ENCRYPTION_KEY?.trim();
if (!url || !key) {
  console.error("Faltan DATABASE_URL y/o BACKUP_ENCRYPTION_KEY.");
  process.exit(1);
}
const outArg = process.argv.indexOf("--out");
const now = new Date();
const out = resolve(
  outArg > 0 && process.argv[outArg + 1]
    ? process.argv[outArg + 1]
    : join("backups", `goat-${now.toISOString().slice(0, 16).replace(/:/g, "")}Z.goatbk`),
);

const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
try {
  const { json, counts } = await dumpDatabase(sql, now);
  const file = encryptBackup(Buffer.from(json), key);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, file, { mode: 0o600 });
  const rows = Object.entries(counts).map(([t, n]) => `${t}=${n}`).join(" ");
  console.log(`✓ Respaldo cifrado: ${out} (${(file.length / 1024).toFixed(1)} KB)\n  ${rows}`);
} catch (err) {
  console.error("No se pudo respaldar:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end();
}
