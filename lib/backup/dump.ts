/**
 * Respaldo lógico de la base: todas las tablas a un JSON (lo serializa Postgres) y restauración.
 * Sin "server-only" ni alias: lo usan las rutas, `npm run db:backup` y `npm run db:restore`.
 *
 * Es independiente del proveedor (Supabase, Railway, Neon): sirve para mudarse de uno a otro,
 * para recuperar datos borrados por error y como segunda copia fuera del proveedor.
 */
import type postgres from "postgres";

type Sql = postgres.Sql;

/** Tablas que no vale la pena respaldar: contadores temporales y registro de errores. */
export const SKIP_TABLES = new Set(["rate_limits", "error_events"]);
/** Se respalda (sirve para revisar la versión) pero nunca se restaura encima. */
const NO_RESTORE = new Set(["schema_migrations"]);

const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;
const q = (name: string) => {
  if (!IDENT.test(name)) throw new Error(`Nombre de tabla inválido: ${name}`);
  return `"${name}"`;
};

export interface BackupDoc {
  format: "goat-backup";
  version: 1;
  createdAt: string;
  migrations: string[];
  tables: Record<string, Record<string, unknown>[]>;
}

export interface DumpResult {
  /** JSON listo para cifrar. */
  json: string;
  /** Filas por tabla, para el resumen del panel. */
  counts: Record<string, number>;
}

async function userTables(sql: Sql): Promise<string[]> {
  const rows = await sql<{ table_name: string }[]>`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name`;
  return rows.map((r) => r.table_name).filter((t) => IDENT.test(t) && !SKIP_TABLES.has(t));
}

/** Lee todo en una transacción de solo lectura con foto consistente (nadie ve un pedido sin sus renglones). */
export async function dumpDatabase(sql: Sql, now = new Date()): Promise<DumpResult> {
  return (await sql.begin("isolation level repeatable read read only", async (tx) => {
    const tables = await userTables(tx as unknown as Sql);
    const migrations = tables.includes("schema_migrations")
      ? (await tx<{ name: string }[]>`select name from schema_migrations order by name`).map((r) => r.name)
      : [];
    const parts: string[] = [];
    const counts: Record<string, number> = {};
    for (const t of tables) {
      const [row] = await tx.unsafe<{ n: number; data: string }[]>(
        `select count(*)::int as n, coalesce(json_agg(x), '[]'::json)::text as data from ${q(t)} x`,
      );
      counts[t] = row.n;
      parts.push(`${JSON.stringify(t)}:${row.data}`);
    }
    const head = JSON.stringify({ format: "goat-backup", version: 1, createdAt: now.toISOString(), migrations });
    return { json: `${head.slice(0, -1)},"tables":{${parts.join(",")}}}`, counts };
  })) as DumpResult;
}

export function parseBackup(json: string): BackupDoc {
  const doc = JSON.parse(json) as BackupDoc;
  if (doc?.format !== "goat-backup" || doc.version !== 1 || typeof doc.tables !== "object" || !Array.isArray(doc.migrations)) {
    throw new Error("El archivo no tiene el formato de respaldo esperado.");
  }
  return doc;
}

/**
 * Orden de carga: primero las tablas a las que otras apuntan (llaves foráneas). Puro, se prueba aparte.
 * `deps`: tabla → tablas de las que depende. Si hubiera un ciclo, las que quedan van al final.
 */
export function loadOrder(tables: string[], deps: Map<string, Set<string>>): string[] {
  const out: string[] = [];
  const done = new Set<string>();
  const pending = new Set(tables);
  while (pending.size) {
    const ready = [...pending].filter((t) => [...(deps.get(t) ?? [])].every((d) => d === t || done.has(d) || !pending.has(d)));
    const batch = ready.length ? ready.sort() : [...pending].sort();
    for (const t of batch) {
      out.push(t);
      done.add(t);
      pending.delete(t);
    }
  }
  return out;
}

export interface RestoreResult {
  tables: Record<string, number>;
  skipped: string[];
}

/**
 * Reemplaza los datos de la base con los del respaldo, todo o nada (una transacción).
 * La base destino debe tener todas las migraciones del respaldo (`npm run db:migrate` antes);
 * si tiene más (columnas nuevas), esas columnas toman su valor por defecto.
 */
export async function restoreDatabase(sql: Sql, doc: BackupDoc): Promise<RestoreResult> {
  return (await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    const target = await userTables(t);
    const applied = new Set(
      target.includes("schema_migrations") ? (await tx<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name) : [],
    );
    const missing = doc.migrations.filter((m) => !applied.has(m));
    if (missing.length) {
      throw new Error(`La base destino no tiene ${missing.length} migración(es) del respaldo (${missing.join(", ")}). Corre npm run db:migrate primero.`);
    }

    const skipped = Object.keys(doc.tables).filter((name) => !target.includes(name) && !SKIP_TABLES.has(name));
    const restore = target.filter((name) => name in doc.tables && !NO_RESTORE.has(name));

    const fks = await tx<{ child: string; parent: string }[]>`
      select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent
      from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'f' and n.nspname = 'public'`;
    const deps = new Map<string, Set<string>>();
    for (const { child, parent } of fks) {
      const ch = child.replace(/"/g, "");
      if (!deps.has(ch)) deps.set(ch, new Set());
      deps.get(ch)!.add(parent.replace(/"/g, ""));
    }
    const order = loadOrder(restore, deps);

    if (order.length) await tx.unsafe(`truncate ${order.map(q).join(", ")} restart identity cascade`);

    const counts: Record<string, number> = {};
    for (const name of order) {
      const rows = doc.tables[name] ?? [];
      counts[name] = rows.length;
      if (!rows.length) continue;
      const cols = await tx<{ column_name: string; is_generated: string; is_identity: string }[]>`
        select column_name, is_generated, is_identity from information_schema.columns
        where table_schema = 'public' and table_name = ${name}`;
      const inBackup = new Set(Object.keys(rows[0]));
      const use = cols.filter((c) => c.is_generated !== "ALWAYS" && inBackup.has(c.column_name) && IDENT.test(c.column_name));
      const list = use.map((c) => `"${c.column_name}"`).join(", ");
      const identity = use.some((c) => c.is_identity === "YES");
      // Por partes para no armar un parámetro gigante.
      for (let i = 0; i < rows.length; i += 1000) {
        const chunk = JSON.stringify(rows.slice(i, i + 1000));
        await tx.unsafe(
          `insert into ${q(name)} (${list}) ${identity ? "overriding system value " : ""}select ${list} from json_populate_recordset(null::${q(name)}, $1::text::json)`,
          [chunk],
        );
      }
      // Que los siguientes ids sigan después del último restaurado.
      for (const c of use.filter((c) => c.is_identity === "YES")) {
        await tx.unsafe(
          `select setval(pg_get_serial_sequence('${name}', '${c.column_name}'), coalesce((select max("${c.column_name}") from ${q(name)}), 1))`,
        );
      }
    }
    return { tables: counts, skipped };
  })) as RestoreResult;
}
