/**
 * Ajustes de la tienda que el dueño controla desde el panel. Hoy: pausar las ventas.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import type postgres from "postgres";
import { db } from "./db/index.ts";

export interface StoreStatus {
  /** true = nadie puede pagar (vacaciones, sin producto, mantenimiento). La tienda se sigue viendo. */
  paused: boolean;
  /** Lo que ve el cliente mientras está en pausa. */
  message: string | null;
  /** Botellas mínimas a domicilio (el menor de las zonas activas). Solo lo llena la vitrina, para avisar en el carrito. */
  deliveryMinUnits?: number | null;
}

export const STORE_OPEN: StoreStatus = { paused: false, message: null };
export { DEFAULT_PAUSE_MESSAGE_CLIENT as DEFAULT_PAUSE_MESSAGE } from "./settings-client.ts";

type Sql = postgres.Sql | postgres.TransactionSql;

export async function readStoreStatus(sql: Sql = db()): Promise<StoreStatus> {
  const [row] = await sql<{ value: Partial<StoreStatus> }[]>`select value from settings where key = 'store'`;
  if (!row) return STORE_OPEN;
  return { paused: row.value.paused === true, message: typeof row.value.message === "string" ? row.value.message : null };
}

/** Pausa o reanuda las ventas (queda en la bitácora del panel). */
export async function setStoreStatus(next: StoreStatus, note: string | null = null): Promise<{ status: StoreStatus; changed: boolean }> {
  return db().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('settings:store'))`;
    const prev = await readStoreStatus(tx);
    if (prev.paused === next.paused && prev.message === next.message) return { status: prev, changed: false };
    await tx`
      insert into settings (key, value) values ('store', ${tx.json(next as never)})
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (prev.paused !== next.paused) changes.paused = { from: prev.paused, to: next.paused };
    if (prev.message !== next.message) changes.message = { from: prev.message, to: next.message };
    await tx`insert into admin_audit (entity, entity_id, changes, note) values ('settings', 'store', ${tx.json(changes as never)}, ${note})`;
    return { status: next, changed: true };
  });
}
