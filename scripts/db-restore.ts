/**
 * Restaura un respaldo cifrado (.goatbk) en una base. BORRA los datos actuales de esa base.
 *
 *   # 1) Ver qué trae, sin tocar nada:
 *   BACKUP_ENCRYPTION_KEY="frase" npm run db:restore -- backups/goat-2026-12-05T0937Z.goatbk
 *   # 2) Restaurar (la base debe tener las migraciones: npm run db:migrate):
 *   DATABASE_URL=postgres://… BACKUP_ENCRYPTION_KEY="frase" npm run db:restore -- archivo.goatbk --yes
 *
 * También acepta una URL https (la de Vercel Blob). Todo o nada: si algo falla, la base queda como estaba.
 * Recomendado: restaurar primero en una base nueva/de prueba, revisar, y luego apuntar el sitio a ella.
 */
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { decryptBackup } from "../lib/backup/crypto.ts";
import { parseBackup, restoreDatabase } from "../lib/backup/dump.ts";

const args = process.argv.slice(2);
const source = args.find((a) => !a.startsWith("--"));
const key = process.env.BACKUP_ENCRYPTION_KEY?.trim();
if (!source || !key) {
  console.error("Uso: BACKUP_ENCRYPTION_KEY=… npm run db:restore -- <archivo.goatbk | https://…> [--yes]");
  process.exit(1);
}

try {
  const bytes = source.startsWith("https://")
    ? new Uint8Array(await (await fetch(source)).arrayBuffer())
    : new Uint8Array(await readFile(source));
  const doc = parseBackup(decryptBackup(bytes, key).toString("utf8"));
  console.log(`Respaldo del ${doc.createdAt} · última migración: ${doc.migrations.at(-1) ?? "—"}`);
  for (const [t, rows] of Object.entries(doc.tables)) console.log(`  ${t.padEnd(22)} ${rows.length}`);

  if (!args.includes("--yes")) {
    console.log("\nNo se tocó ninguna base. Para restaurar: DATABASE_URL=… y agrega --yes (borra los datos actuales).");
  } else {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Falta DATABASE_URL de la base destino.");
    const host = new URL(url).host;
    console.log(`\nRestaurando en ${host}…`);
    const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
    try {
      const r = await restoreDatabase(sql, doc);
      console.log(`✓ Restaurado: ${Object.entries(r.tables).map(([t, n]) => `${t}=${n}`).join(" ")}`);
      if (r.skipped.length) console.log(`  (tablas del respaldo que ya no existen, omitidas: ${r.skipped.join(", ")})`);
      console.log("  Si el sitio ya estaba corriendo, entra al panel y guarda cualquier cosa (o redepliega) para refrescar el caché.");
    } finally {
      await sql.end();
    }
  }
} catch (err) {
  console.error("No se pudo restaurar:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
