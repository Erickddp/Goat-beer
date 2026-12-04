import "server-only";
/**
 * Catálogo para el panel del negocio: leer todo (incluidos ocultos) y editar precios, estado,
 * recetas de inventario (qué piezas consume cada producto), existencias por pieza, zonas y cupones. Cada cambio deja rastro en `admin_audit`.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import type postgres from "postgres";
import { db } from "../db/index.ts";
import type {
  AdminProductStatus,
  CouponInput,
  CouponKind,
  CouponPatch,
  ItemInput,
  ItemPatch,
  ProductPatch,
  ZoneKind,
  ZonePatch,
} from "./admin-validate.ts";

type Tx = postgres.TransactionSql;

export interface AdminComponent {
  item_id: string;
  quantity: number;
}

export interface AdminProduct {
  id: string;
  name: string;
  units_per_pack: number;
  price_cents: number | null;
  status: AdminProductStatus;
  sort_order: number;
  /** Piezas de inventario que consume una unidad. Vacío = sin control de stock. */
  components: AdminComponent[];
  /** Unidades vendibles ahora según la pieza más escasa. null = sin límite. */
  available: number | null;
  /** Unidades vendidas (pagadas) en los últimos 30 días. */
  sold_30d: number;
}

export interface AdminItem {
  id: string;
  name: string;
  unit: string;
  /** null = sin control de stock. */
  stock: number | null;
  /** Apartado por pedidos en proceso de pago. */
  reserved: number;
  /** Piezas que salieron en pedidos pagados en los últimos 30 días, para decidir cuánto reponer. */
  sold_30d: number;
  /** Productos que la usan. */
  used_by: string[];
}

export interface AdminZone {
  id: string;
  name: string;
  kind: ZoneKind;
  shipping_cents: number | null;
  min_order_cents: number | null;
  free_shipping_from_cents: number | null;
  details: string | null;
  active: boolean;
  sort_order: number;
}

const ZONE_COLS = "id, name, kind, shipping_cents, min_order_cents, free_shipping_from_cents, details, active, sort_order";

const PAID = "('paid', 'preparing', 'shipped', 'delivered')";

async function listProducts(sql: postgres.Sql | Tx): Promise<AdminProduct[]> {
  return sql<AdminProduct[]>`
    select p.id, p.name, p.units_per_pack, p.price_cents, p.status, p.sort_order,
      coalesce((select json_agg(json_build_object('item_id', c.item_id, 'quantity', c.quantity) order by c.item_id)
                from product_components c where c.product_id = p.id), '[]'::json) as components,
      (select greatest(min(floor((i.stock - i.reserved)::numeric / c.quantity)), 0)::int
       from product_components c join inventory_items i on i.id = c.item_id
       where c.product_id = p.id and i.stock is not null) as available,
      coalesce((
        select sum(oi.quantity) from order_items oi join orders o on o.id = oi.order_id
        where oi.product_id = p.id and o.paid_at > now() - interval '30 days' and o.status in ${sql.unsafe(PAID)}
      ), 0)::int as sold_30d
    from products p
    order by p.sort_order, p.name`;
}

async function listItems(sql: postgres.Sql | Tx): Promise<AdminItem[]> {
  return sql<AdminItem[]>`
    select i.id, i.name, i.unit, i.stock, i.reserved,
      coalesce((
        select sum(s.quantity) from order_stock s join orders o on o.id = s.order_id
        where s.item_id = i.id and o.paid_at > now() - interval '30 days' and o.status in ${sql.unsafe(PAID)}
      ), 0)::int as sold_30d,
      coalesce((select array_agg(c.product_id order by c.product_id) from product_components c where c.item_id = i.id), '{}') as used_by
    from inventory_items i
    order by i.name`;
}

export async function listAdminCatalog(): Promise<{ products: AdminProduct[]; items: AdminItem[]; zones: AdminZone[] }> {
  const sql = db();
  const [products, items, zones] = await Promise.all([
    listProducts(sql),
    listItems(sql),
    sql<AdminZone[]>`select ${sql.unsafe(ZONE_COLS)} from delivery_zones order by sort_order, name`,
  ]);
  return { products, items, zones };
}

type AuditEntity = "product" | "inventory" | "zone" | "coupon" | "component";

async function audit(tx: Tx, entity: AuditEntity, id: string, changes: Record<string, { from: unknown; to: unknown }>, note: string | null) {
  if (Object.keys(changes).length === 0) return;
  await tx`insert into admin_audit (entity, entity_id, changes, note) values (${entity}, ${id}, ${tx.json(changes as never)}, ${note})`;
}

export type UpdateProductResult =
  | { ok: true; product: AdminProduct; changed: boolean }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "unknown_item"; itemId: string };

const describeComponents = (c: readonly { itemId?: string; item_id?: string; quantity: number }[]) =>
  c.map((x) => `${x.quantity} × ${x.itemId ?? x.item_id}`).sort().join(" + ") || "sin control";

/**
 * Cambia precio, estado y/o la receta de inventario de un producto, en una transacción.
 * Cambiar la receta no toca pedidos abiertos: cada uno guarda lo que apartó.
 */
export async function updateProduct(id: string, patch: ProductPatch): Promise<UpdateProductResult> {
  type TxResult = Exclude<UpdateProductResult, { ok: true }> | { ok: true; changed: boolean };
  const result = await db().begin(async (tx): Promise<TxResult> => {
    const [p] = await tx<{ price_cents: number | null; status: AdminProductStatus }[]>`
      select price_cents, status from products where id = ${id} for update`;
    if (!p) return { ok: false, reason: "not_found" };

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

    let componentsChanged = false;
    if (patch.components !== undefined) {
      const current = await tx<AdminComponent[]>`select item_id, quantity from product_components where product_id = ${id}`;
      const from = describeComponents(current);
      const to = describeComponents(patch.components);
      if (from !== to) {
        const ids = patch.components.map((c) => c.itemId);
        const known = await tx<{ id: string }[]>`select id from inventory_items where id = any(${ids})`;
        const missing = ids.find((x) => !known.some((k) => k.id === x));
        if (missing) return { ok: false, reason: "unknown_item", itemId: missing };
        await tx`delete from product_components where product_id = ${id}`;
        for (const c of patch.components) {
          await tx`insert into product_components ${tx({ product_id: id, item_id: c.itemId, quantity: c.quantity })}`;
        }
        await audit(tx, "component", id, { components: { from, to } }, patch.note ?? null);
        componentsChanged = true;
      }
    }

    return { ok: true, changed: Object.keys(productChanges).length > 0 || componentsChanged };
  });
  if (!result.ok) return result;
  // Después del commit, para leer lo que quedó guardado.
  const product = (await listProducts(db())).find((x) => x.id === id)!;
  return { ok: true, product, changed: result.changed };
}

export type UpdateItemResult =
  | { ok: true; item: AdminItem; changed: boolean }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "below_reserved"; reserved: number };

/** Existencias de una pieza. No pueden quedar por debajo de lo apartado; `null` quita el control de stock. */
export async function updateItem(id: string, patch: ItemPatch): Promise<UpdateItemResult> {
  type TxResult = Exclude<UpdateItemResult, { ok: true }> | { ok: true; changed: boolean };
  const result = await db().begin(async (tx): Promise<TxResult> => {
    const [it] = await tx<{ name: string; unit: string; stock: number | null; reserved: number }[]>`
      select name, unit, stock, reserved from inventory_items where id = ${id} for update`;
    if (!it) return { ok: false, reason: "not_found" };
    const next = {
      name: patch.name ?? it.name,
      unit: patch.unit ?? it.unit,
      stock: patch.stock !== undefined ? patch.stock : it.stock,
    };
    if (next.stock !== null && next.stock < it.reserved) return { ok: false, reason: "below_reserved", reserved: it.reserved };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of ["name", "unit", "stock"] as const) if (next[k] !== it[k]) changes[k] = { from: it[k], to: next[k] };
    if (Object.keys(changes).length > 0) {
      await tx`update inventory_items set name = ${next.name}, unit = ${next.unit}, stock = ${next.stock}, updated_at = now()
               where id = ${id}`;
      await audit(tx, "inventory", id, changes, patch.note ?? null);
    }
    return { ok: true, changed: Object.keys(changes).length > 0 };
  });
  if (!result.ok) return result;
  const item = (await listItems(db())).find((x) => x.id === id)!;
  return { ok: true, item, changed: result.changed };
}

export async function createItem(input: ItemInput): Promise<AdminItem | null> {
  const created = await db().begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into inventory_items (id, name, unit, stock) values (${input.id}, ${input.name}, ${input.unit}, ${input.stock})
      on conflict (id) do nothing returning id`;
    if (!row) return false;
    await audit(tx, "inventory", input.id, { created: { from: null, to: input } }, null);
    return true;
  });
  return created ? ((await listItems(db())).find((x) => x.id === input.id) ?? null) : null;
}

export async function updateZone(id: string, patch: ZonePatch, note: string | null = null): Promise<AdminZone | null> {
  return db().begin(async (tx) => {
    const [z] = await tx<AdminZone[]>`select ${tx.unsafe(ZONE_COLS)} from delivery_zones where id = ${id} for update`;
    if (!z) return null;
    const next: AdminZone = {
      ...z,
      ...(patch.name !== undefined && { name: patch.name }),
      ...(patch.shippingCents !== undefined && { shipping_cents: patch.shippingCents }),
      ...(patch.minOrderCents !== undefined && { min_order_cents: patch.minOrderCents }),
      ...(patch.freeShippingFromCents !== undefined && { free_shipping_from_cents: patch.freeShippingFromCents }),
      ...(patch.details !== undefined && { details: patch.details }),
      ...(patch.active !== undefined && { active: patch.active }),
      ...(patch.sortOrder !== undefined && { sort_order: patch.sortOrder }),
    };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of ["name", "shipping_cents", "min_order_cents", "free_shipping_from_cents", "details", "active", "sort_order"] as const) {
      if (next[k] !== z[k]) changes[k] = { from: z[k], to: next[k] };
    }
    if (Object.keys(changes).length === 0) return z;
    const [row] = await tx<AdminZone[]>`
      update delivery_zones set name = ${next.name}, shipping_cents = ${next.shipping_cents},
        min_order_cents = ${next.min_order_cents}, free_shipping_from_cents = ${next.free_shipping_from_cents},
        details = ${next.details}, active = ${next.active}, sort_order = ${next.sort_order}
      where id = ${id}
      returning ${tx.unsafe(ZONE_COLS)}`;
    await audit(tx, "zone", id, changes, note);
    return row;
  });
}

export async function createZone(z: ZonePatch & { id: string; name: string }): Promise<AdminZone | null> {
  const kind = z.kind ?? "delivery";
  return db().begin(async (tx) => {
    const [row] = await tx<AdminZone[]>`
      insert into delivery_zones (id, name, kind, shipping_cents, min_order_cents, free_shipping_from_cents, details, active, sort_order)
      values (${z.id}, ${z.name}, ${kind}, ${kind === "pickup" ? 0 : (z.shippingCents ?? null)}, ${z.minOrderCents ?? null},
              ${kind === "pickup" ? null : (z.freeShippingFromCents ?? null)}, ${z.details ?? null}, ${z.active ?? false}, ${z.sortOrder ?? 0})
      on conflict (id) do nothing
      returning ${tx.unsafe(ZONE_COLS)}`;
    if (!row) return null;
    await audit(tx, "zone", z.id, { created: { from: null, to: row } }, null);
    return row;
  });
}

// ------------------------------------------------------------- cupones

export interface AdminCoupon {
  code: string;
  description: string | null;
  kind: CouponKind;
  value: number;
  min_subtotal_cents: number;
  max_uses: number | null;
  uses: number;
  once_per_customer: boolean;
  starts_at: Date | null;
  ends_at: Date | null;
  active: boolean;
  created_at: Date;
  /** Pedidos pagados con este cupón y lo que se descontó en ellos. */
  paid_orders: number;
  discount_given_cents: number;
}

const COUPON_SELECT = `
  select c.*,
    coalesce(s.n, 0)::int as paid_orders, coalesce(s.d, 0)::int as discount_given_cents
  from coupons c
  left join (
    select coupon_code, count(*) as n, sum(discount_cents) as d from orders
    where coupon_code is not null and status in ('paid', 'preparing', 'shipped', 'delivered')
    group by coupon_code
  ) s on s.coupon_code = c.code`;

export async function listCoupons(): Promise<AdminCoupon[]> {
  const sql = db();
  return sql<AdminCoupon[]>`${sql.unsafe(COUPON_SELECT)} order by c.active desc, c.created_at desc`;
}

async function getCoupon(code: string): Promise<AdminCoupon | null> {
  const sql = db();
  const [c] = await sql<AdminCoupon[]>`${sql.unsafe(COUPON_SELECT)} where c.code = ${code}`;
  return c ?? null;
}

export async function createCoupon(c: CouponInput): Promise<AdminCoupon | null> {
  const created = await db().begin(async (tx) => {
    const [row] = await tx<{ code: string }[]>`
      insert into coupons (code, description, kind, value, min_subtotal_cents, max_uses, once_per_customer, starts_at, ends_at, active)
      values (${c.code}, ${c.description}, ${c.kind}, ${c.value}, ${c.minSubtotalCents}, ${c.maxUses}, ${c.oncePerCustomer},
              ${c.startsAt}, ${c.endsAt}, ${c.active})
      on conflict (code) do nothing
      returning code`;
    if (!row) return false;
    await audit(tx, "coupon", c.code, { created: { from: null, to: c } }, null);
    return true;
  });
  return created ? getCoupon(c.code) : null;
}

export async function updateCoupon(code: string, patch: CouponPatch, note: string | null = null): Promise<AdminCoupon | null> {
  const found = await db().begin(async (tx) => {
    const [c] = await tx<{ active: boolean; max_uses: number | null; ends_at: Date | null; description: string | null }[]>`
      select active, max_uses, ends_at, description from coupons where code = ${code} for update`;
    if (!c) return false;
    const next = {
      active: patch.active ?? c.active,
      max_uses: patch.maxUses !== undefined ? patch.maxUses : c.max_uses,
      ends_at: patch.endsAt !== undefined ? patch.endsAt : c.ends_at ? c.ends_at.toISOString() : null,
      description: patch.description !== undefined ? patch.description : c.description,
    };
    const prev = { ...c, ends_at: c.ends_at ? c.ends_at.toISOString() : null };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of ["active", "max_uses", "ends_at", "description"] as const) {
      if (next[k] !== prev[k]) changes[k] = { from: prev[k], to: next[k] };
    }
    if (Object.keys(changes).length === 0) return true;
    await tx`
      update coupons set active = ${next.active}, max_uses = ${next.max_uses}, ends_at = ${next.ends_at},
        description = ${next.description}
      where code = ${code}`;
    await audit(tx, "coupon", code, changes, note);
    return true;
  });
  return found ? getCoupon(code) : null;
}

export async function recentAudit(limit = 30) {
  return db()<{ entity: string; entity_id: string; changes: Record<string, { from: unknown; to: unknown }>; note: string | null; created_at: Date }[]>`
    select entity, entity_id, changes, note, created_at from admin_audit order by created_at desc limit ${Math.min(limit, 100)}`;
}
