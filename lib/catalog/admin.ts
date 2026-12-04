import "server-only";
/**
 * Catálogo para el panel del negocio: leer todo (incluidos ocultos) y editar precios,
 * estado, existencias y zonas. Cada cambio deja rastro en `admin_audit`.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import type postgres from "postgres";
import { db } from "../db/index.ts";
import type { AdminProductStatus, ProductPatch, ZonePatch } from "./admin-validate.ts";

type Tx = postgres.TransactionSql;

export interface AdminProduct {
  id: string;
  name: string;
  units_per_pack: number;
  price_cents: number | null;
  status: AdminProductStatus;
  sort_order: number;
  /** null = sin control de stock. */
  stock: number | null;
  reserved: number | null;
  /** Unidades vendidas (pagadas) en los últimos 30 días, para decidir cuánto reponer. */
  sold_30d: number;
}

export interface AdminZone {
  id: string;
  name: string;
  shipping_cents: number | null;
  min_order_cents: number | null;
  active: boolean;
  sort_order: number;
}

export async function listAdminCatalog(): Promise<{ products: AdminProduct[]; zones: AdminZone[] }> {
  const sql = db();
  const products = await sql<AdminProduct[]>`
    select p.id, p.name, p.units_per_pack, p.price_cents, p.status, p.sort_order,
           i.stock, i.reserved,
           coalesce((
             select sum(oi.quantity) from order_items oi join orders o on o.id = oi.order_id
             where oi.product_id = p.id and o.paid_at > now() - interval '30 days'
               and o.status in ('paid', 'preparing', 'shipped', 'delivered')
           ), 0)::int as sold_30d
    from products p left join inventory i on i.product_id = p.id
    order by p.sort_order, p.name`;
  const zones = await sql<AdminZone[]>`
    select id, name, shipping_cents, min_order_cents, active, sort_order
    from delivery_zones order by sort_order, name`;
  return { products, zones };
}

async function audit(tx: Tx, entity: "product" | "inventory" | "zone", id: string, changes: Record<string, { from: unknown; to: unknown }>, note: string | null) {
  if (Object.keys(changes).length === 0) return;
  await tx`insert into admin_audit (entity, entity_id, changes, note) values (${entity}, ${id}, ${tx.json(changes as never)}, ${note})`;
}

export type UpdateProductResult =
  | { ok: true; product: AdminProduct; changed: boolean }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "below_reserved"; reserved: number }
  | { ok: false; reason: "reserved_untrack"; reserved: number };

/**
 * Cambia precio, estado y/o existencias en una transacción.
 * - Existencias: no pueden quedar por debajo de lo apartado por pedidos en proceso de pago.
 * - `stock: null` quita el control de stock, solo si no hay nada apartado.
 */
export async function updateProduct(id: string, patch: ProductPatch): Promise<UpdateProductResult> {
  type TxResult = Exclude<UpdateProductResult, { ok: true }> | { ok: true; changed: boolean };
  const result = await db().begin(async (tx): Promise<TxResult> => {
    const [p] = await tx<{ price_cents: number | null; status: AdminProductStatus }[]>`
      select price_cents, status from products where id = ${id} for update`;
    if (!p) return { ok: false, reason: "not_found" };
    const [inv] = await tx<{ stock: number; reserved: number }[]>`
      select stock, reserved from inventory where product_id = ${id} for update`;

    const productChanges: Record<string, { from: unknown; to: unknown }> = {};
    if (patch.priceCents !== undefined && patch.priceCents !== p.price_cents) {
      productChanges.price_cents = { from: p.price_cents, to: patch.priceCents };
    }
    if (patch.status !== undefined && patch.status !== p.status) {
      productChanges.status = { from: p.status, to: patch.status };
    }
    if (Object.keys(productChanges).length > 0) {
      await tx`
        update products set
          price_cents = ${patch.priceCents !== undefined ? patch.priceCents : p.price_cents},
          status = ${patch.status ?? p.status},
          updated_at = now()
        where id = ${id}`;
      await audit(tx, "product", id, productChanges, patch.note ?? null);
    }

    const invChanges: Record<string, { from: unknown; to: unknown }> = {};
    if (patch.stock !== undefined) {
      if (patch.stock === null) {
        if (inv) {
          if (inv.reserved > 0) return { ok: false, reason: "reserved_untrack", reserved: inv.reserved };
          await tx`delete from inventory where product_id = ${id}`;
          invChanges.stock = { from: inv.stock, to: null };
        }
      } else if (!inv) {
        await tx`insert into inventory (product_id, stock) values (${id}, ${patch.stock})`;
        invChanges.stock = { from: null, to: patch.stock };
      } else if (patch.stock !== inv.stock) {
        if (patch.stock < inv.reserved) return { ok: false, reason: "below_reserved", reserved: inv.reserved };
        await tx`update inventory set stock = ${patch.stock}, updated_at = now() where product_id = ${id}`;
        invChanges.stock = { from: inv.stock, to: patch.stock };
      }
      await audit(tx, "inventory", id, invChanges, patch.note ?? null);
    }

    return { ok: true, changed: Object.keys(productChanges).length + Object.keys(invChanges).length > 0 };
  });
  if (!result.ok) return result;
  // Después del commit, para leer lo que quedó guardado.
  const product = (await listAdminCatalog()).products.find((x) => x.id === id)!;
  return { ok: true, product, changed: result.changed };
}

export async function updateZone(id: string, patch: ZonePatch, note: string | null = null): Promise<AdminZone | null> {
  return db().begin(async (tx) => {
    const [z] = await tx<AdminZone[]>`
      select id, name, shipping_cents, min_order_cents, active, sort_order
      from delivery_zones where id = ${id} for update`;
    if (!z) return null;
    const next: AdminZone = {
      ...z,
      ...(patch.name !== undefined && { name: patch.name }),
      ...(patch.shippingCents !== undefined && { shipping_cents: patch.shippingCents }),
      ...(patch.minOrderCents !== undefined && { min_order_cents: patch.minOrderCents }),
      ...(patch.active !== undefined && { active: patch.active }),
      ...(patch.sortOrder !== undefined && { sort_order: patch.sortOrder }),
    };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of ["name", "shipping_cents", "min_order_cents", "active", "sort_order"] as const) {
      if (next[k] !== z[k]) changes[k] = { from: z[k], to: next[k] };
    }
    if (Object.keys(changes).length === 0) return z;
    const [row] = await tx<AdminZone[]>`
      update delivery_zones set name = ${next.name}, shipping_cents = ${next.shipping_cents},
        min_order_cents = ${next.min_order_cents}, active = ${next.active}, sort_order = ${next.sort_order}
      where id = ${id}
      returning id, name, shipping_cents, min_order_cents, active, sort_order`;
    await audit(tx, "zone", id, changes, note);
    return row;
  });
}

export async function createZone(z: ZonePatch & { id: string; name: string }): Promise<AdminZone | null> {
  return db().begin(async (tx) => {
    const [row] = await tx<AdminZone[]>`
      insert into delivery_zones (id, name, shipping_cents, min_order_cents, active, sort_order)
      values (${z.id}, ${z.name}, ${z.shippingCents ?? null}, ${z.minOrderCents ?? null}, ${z.active ?? false}, ${z.sortOrder ?? 0})
      on conflict (id) do nothing
      returning id, name, shipping_cents, min_order_cents, active, sort_order`;
    if (!row) return null;
    await audit(tx, "zone", z.id, { created: { from: null, to: row } }, null);
    return row;
  });
}

export async function recentAudit(limit = 30) {
  return db()<{ entity: string; entity_id: string; changes: Record<string, { from: unknown; to: unknown }>; note: string | null; created_at: Date }[]>`
    select entity, entity_id, changes, note, created_at from admin_audit order by created_at desc limit ${Math.min(limit, 100)}`;
}
