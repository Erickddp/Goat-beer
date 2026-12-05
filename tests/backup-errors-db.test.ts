/**
 * Respaldos y errores contra un Postgres real. Se salta sin TEST_DATABASE_URL.
 * La restauración se prueba en una base temporal (se crea y se borra aquí), nunca encima de goat_test.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

const url = process.env.TEST_DATABASE_URL;
const skip = !url && "sin TEST_DATABASE_URL";
if (url) {
  process.env.DATABASE_URL = url;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.N8N_ORDERS_WEBHOOK_URL;
}

let sql: postgres.Sql;
const tmpDb = `goat_restore_${process.pid}`;

before(async () => {
  if (!url) return;
  sql = postgres(url, { prepare: false, max: 2, onnotice: () => {} });
  await sql`delete from error_events where scope like 't-%'`;
});

after(async () => {
  if (!url) return;
  await sql`delete from error_events where scope like 't-%'`;
  await sql.unsafe(`drop database if exists ${tmpDb}`);
  await sql.end();
  const { db } = await import("../lib/db/index.ts");
  await db().end();
});

test("reportError: agrupa repeticiones, limpia datos y se reabre si vuelve a pasar", { skip }, async () => {
  const { reportError, openErrors, resolveErrors } = await import("../lib/observability/report.ts");
  const err = new Error("Mercado Pago tardó 8001 ms para ana@x.com");
  await reportError({ source: "server", scope: "t-webhook", error: err, path: "/pedido/tok123?x=1" });
  await reportError({ source: "server", scope: "t-webhook", error: new Error("Mercado Pago tardó 8004 ms para ana@x.com"), path: "/pedido/otro" });

  const [row] = await sql<{ id: string; count: number; message: string; path: string; last_alert_at: Date | null }[]>`
    select id::text, count, message, path, last_alert_at from error_events where scope = 't-webhook'`;
  assert.equal(row.count, 2, "mismo problema, una fila");
  assert.equal(row.path, "/pedido/[token]");
  assert.ok(!row.message.includes("ana@x.com"));
  assert.ok(row.last_alert_at, "se marcó el aviso (aunque no haya canal configurado)");

  assert.ok((await openErrors(50)).some((e) => e.id === row.id));
  assert.equal(await resolveErrors([row.id, "no-es-id"]), 1);
  assert.ok(!(await openErrors(50)).some((e) => e.id === row.id));

  // Vuelve a pasar: se reabre con contador nuevo y se puede avisar otra vez.
  await reportError({ source: "server", scope: "t-webhook", error: err, path: "/pedido/tok123" });
  const [again] = await sql<{ count: number; resolved_at: Date | null; last_alert_at: Date | null }[]>`
    select count, resolved_at, last_alert_at from error_events where scope = 't-webhook'`;
  assert.equal(again.count, 1);
  assert.equal(again.resolved_at, null);
  assert.ok(again.last_alert_at);
});

test("reportError: errores del navegador no avisan hasta repetirse; nunca lanza", { skip }, async () => {
  const { reportError } = await import("../lib/observability/report.ts");
  await reportError({ source: "client", scope: "t-window", error: "TypeError: x is undefined", path: "/tienda" });
  const [r] = await sql<{ last_alert_at: Date | null }[]>`select last_alert_at from error_events where scope = 't-window'`;
  assert.equal(r.last_alert_at, null);
  // Cosas raras no truenan.
  await reportError({ source: "job", scope: "t-raro", error: { circular: undefined } });
  await reportError({ source: "job", scope: "t-raro", error: null });
});

test("respaldo: volcar → cifrar → restaurar en base nueva deja los mismos datos", { skip }, async () => {
  const { dumpDatabase, parseBackup, restoreDatabase } = await import("../lib/backup/dump.ts");
  const { encryptBackup, decryptBackup } = await import("../lib/backup/crypto.ts");
  const key = "frase-de-prueba-suficientemente-larga";

  // Algo de datos con jsonb, arreglos, nulos y una columna identity.
  await sql`insert into settings (key, value) values ('t-backup', ${sql.json({ a: [1, 2], b: "ñ \"x\"", c: null })})
            on conflict (key) do update set value = excluded.value`;

  const { json, counts } = await dumpDatabase(sql);
  assert.ok(!("rate_limits" in counts) && !("error_events" in counts));
  const doc = parseBackup(decryptBackup(encryptBackup(Buffer.from(json), key), key).toString("utf8"));
  assert.ok(doc.migrations.includes("0013_error_events.sql"));

  await sql.unsafe(`drop database if exists ${tmpDb}`);
  await sql.unsafe(`create database ${tmpDb}`);
  const target = postgres(url!.replace(/\/[^/?]+(\?|$)/, `/${tmpDb}$1`), { prepare: false, max: 1, onnotice: () => {} });
  try {
    // Sin migraciones: se niega a restaurar.
    await assert.rejects(restoreDatabase(target, doc), /db:migrate/);

    const dir = join(import.meta.dirname, "..", "db", "migrations");
    await target`create table schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      await target.unsafe(await readFile(join(dir, f), "utf8"));
      await target`insert into schema_migrations (name) values (${f})`;
    }
    // Basura previa en la base destino: se reemplaza.
    await target`insert into settings (key, value) values ('basura', '{}')`;

    const r = await restoreDatabase(target, doc);
    assert.equal(r.tables.orders, counts.orders);
    const [kept] = await target<{ value: unknown }[]>`select value from settings where key = 't-backup'`;
    assert.deepEqual(kept.value, { a: [1, 2], b: 'ñ "x"', c: null }, "jsonb con acentos y comillas intacto");

    // Se compara contra el respaldo (no contra goat_test, que otras pruebas cambian al mismo tiempo).
    const back = parseBackup((await dumpDatabase(target)).json);
    const canon = (rows: Record<string, unknown>[]) => rows.map((x) => JSON.stringify(x)).sort();
    for (const t of Object.keys(doc.tables).filter((t) => t !== "schema_migrations")) {
      assert.deepEqual(canon(back.tables[t]), canon(doc.tables[t]), `tabla ${t} distinta`);
    }
    const [{ n }] = await target<{ n: number }[]>`select count(*)::int as n from settings where key = 'basura'`;
    assert.equal(n, 0);
    // Los ids siguen después del último restaurado.
    const [{ max }] = await target<{ max: string | null }[]>`select max(id)::text as max from admin_audit`;
    const [{ id }] = await target<{ id: string }[]>`insert into admin_audit (entity, entity_id, changes) values ('settings', 't', '{}') returning id::text`;
    assert.ok(BigInt(id) > BigInt(max ?? "0"));
  } finally {
    await target.end();
    await sql`delete from settings where key = 't-backup'`;
  }
});
