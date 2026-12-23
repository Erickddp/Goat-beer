import "server-only";
/**
 * Catálogo para el panel del negocio: leer todo (incluidos ocultos) y editar precios, estado,
 * recetas de inventario (qué piezas consume cada producto), existencias por pieza, zonas y cupones. Cada cambio deja rastro en `admin_audit`.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import type { BeerTranslation, ProductTranslation, Translations } from "./localize";
import type postgres from "postgres";
import { db } from "../db/index.ts";
import { presentationLabel } from "./listing.ts";
import { AVAILABLE_UNITS } from "./sql.ts";
import type { PriceTier } from "./tiers.ts";
import type {
  AdminProductStatus,
  BeerInput,
  BeerPatch,
  ProductInput,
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
  beer_id: string | null;
  presentation: string | null;
  featured: boolean;
  short_description: string;
  /** Foto propia (null = la de su cerveza). */
  image: { src: string; alt: string; width: number; height: number } | null;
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
  /** Precios por volumen. */
  price_tiers: PriceTier[];
  /** Paquete armable: botellas por paquete (null = receta fija). */
  mix_size: number | null;
  mix_options: { item_id: string; label: string; beer_id: string | null }[];
  /** Textos en inglés (lo que falte se muestra en español). */
  translations: Translations<ProductTranslation>;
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
  /** Umbral propio de aviso (null = el general). */
  low_stock_at: number | null;
  /** Último aviso enviado: 'low' | 'out' | null. */
  alert_level: "low" | "out" | null;
}

export interface AdminZone {
  id: string;
  name: string;
  kind: ZoneKind;
  shipping_cents: number | null;
  min_order_cents: number | null;
  min_units: number | null;
  free_shipping_from_cents: number | null;
  details: string | null;
  active: boolean;
  sort_order: number;
}

const ZONE_COLS = "id, name, kind, shipping_cents, min_order_cents, min_units, free_shipping_from_cents, details, active, sort_order";

const PAID = "('paid', 'preparing', 'shipped', 'delivered')";

async function listProducts(sql: postgres.Sql | Tx): Promise<AdminProduct[]> {
  return sql<AdminProduct[]>`
    select p.id, p.name, p.beer_id, p.presentation, p.featured, p.short_description, p.image,
      p.units_per_pack, p.price_cents, p.status, p.sort_order, p.price_tiers, p.mix_size, p.translations,
      coalesce((select json_agg(json_build_object('item_id', c.item_id, 'quantity', c.quantity) order by c.item_id)
                from product_components c where c.product_id = p.id), '[]'::json) as components,
      coalesce((select json_agg(json_build_object('item_id', m.item_id, 'label', m.label, 'beer_id', m.beer_id) order by m.sort_order, m.label)
                from product_mix_options m where m.product_id = p.id), '[]'::json) as mix_options,
      ${sql.unsafe(AVAILABLE_UNITS)} as available,
      coalesce((
        select sum(oi.quantity) from order_items oi join orders o on o.id = oi.order_id
        where oi.product_id = p.id and o.paid_at > now() - interval '30 days' and o.status in ${sql.unsafe(PAID)}
      ), 0)::int as sold_30d
    from products p left join beers b on b.id = p.beer_id
    order by coalesce(b.sort_order, 1000000), p.sort_order, p.name`;
}

async function listItems(sql: postgres.Sql | Tx): Promise<AdminItem[]> {
  return sql<AdminItem[]>`
    select i.id, i.name, i.unit, i.stock, i.reserved, i.low_stock_at, i.alert_level,
      coalesce((
        select sum(s.quantity) from order_stock s join orders o on o.id = s.order_id
        where s.item_id = i.id and o.paid_at > now() - interval '30 days' and o.status in ${sql.unsafe(PAID)}
      ), 0)::int as sold_30d,
      coalesce((select array_agg(c.product_id order by c.product_id) from product_components c where c.item_id = i.id), '{}') as used_by
    from inventory_items i
    order by i.name`;
}

export async function listAdminCatalog(): Promise<{
  beers: AdminBeer[];
  products: AdminProduct[];
  items: AdminItem[];
  zones: AdminZone[];
}> {
  const sql = db();
  const [beers, products, items, zones] = await Promise.all([
    listBeers(sql),
    listProducts(sql),
    listItems(sql),
    sql<AdminZone[]>`select ${sql.unsafe(ZONE_COLS)} from delivery_zones order by sort_order, name`,
  ]);
  return { beers, products, items, zones };
}

type AuditEntity = "product" | "inventory" | "zone" | "coupon" | "component" | "beer";

async function audit(tx: Tx, entity: AuditEntity, id: string, changes: Record<string, { from: unknown; to: unknown }>, note: string | null) {
  if (Object.keys(changes).length === 0) return;
  await tx`insert into admin_audit (entity, entity_id, changes, note) values (${entity}, ${id}, ${tx.json(changes as never)}, ${note})`;
}

export type UpdateProductResult =
  | { ok: true; product: AdminProduct; changed: boolean }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "unknown_item"; itemId: string }
  | { ok: false; reason: "unknown_beer" }
  /** Escalón igual o más caro que el precio de lista. */
  | { ok: false; reason: "bad_tiers" }
  /** Un paquete armable no lleva receta fija (y viceversa). */
  | { ok: false; reason: "mix_has_recipe" };

interface ProductCols {
  price_cents: number | null;
  status: AdminProductStatus;
  beer_id: string | null;
  presentation: string | null;
  name: string;
  short_description: string;
  featured: boolean;
  sort_order: number;
}
const PRODUCT_COLS = "price_cents, status, beer_id, presentation, name, short_description, featured, sort_order";

const beerExists = async (tx: Tx, id: string) => (await tx`select 1 from beers where id = ${id}`).length > 0;

const describeComponents = (c: readonly { itemId?: string; item_id?: string; quantity: number }[]) =>
  c.map((x) => `${x.quantity} × ${x.itemId ?? x.item_id}`).sort().join(" + ") || "sin control";

/**
 * Cambia precio, estado y/o la receta de inventario de un producto, en una transacción.
 * Cambiar la receta no toca pedidos abiertos: cada uno guarda lo que apartó.
 */
/** Rechazo dentro de una transacción del panel: deshace todo y se devuelve como resultado. */
class Rollback<T> extends Error {
  readonly result: T;
  constructor(result: T) {
    super("rollback");
    this.result = result;
  }
}

export async function updateProduct(id: string, patch: ProductPatch): Promise<UpdateProductResult> {
  type TxResult = Exclude<UpdateProductResult, { ok: true }> | { ok: true; changed: boolean };
  // Un rechazo a la mitad lanza Rollback: así no queda guardada la parte que ya se escribió.
  const result = await db()
    .begin(async (tx): Promise<TxResult> => {
    const [p] = await tx<ProductCols[]>`select ${tx.unsafe(PRODUCT_COLS)} from products where id = ${id} for update`;
    if (!p) return { ok: false, reason: "not_found" };
    if (patch.beerId && !(await beerExists(tx, patch.beerId))) throw new Rollback({ ok: false, reason: "unknown_beer" });

    const next: ProductCols = {
      price_cents: patch.priceCents !== undefined ? patch.priceCents : p.price_cents,
      status: patch.status ?? p.status,
      beer_id: patch.beerId !== undefined ? patch.beerId : p.beer_id,
      presentation: patch.presentation !== undefined ? patch.presentation : p.presentation,
      name: patch.name ?? p.name,
      short_description: patch.shortDescription ?? p.short_description,
      featured: patch.featured ?? p.featured,
      sort_order: patch.sortOrder ?? p.sort_order,
    };
    const productChanges: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of Object.keys(next) as (keyof ProductCols)[]) {
      if (next[k] !== p[k]) productChanges[k] = { from: p[k], to: next[k] };
    }
    // Precio por volumen, paquete armable: columnas aparte (jsonb y tamaño ligado a las botellas por unidad).
    const [extra] = await tx<{ price_tiers: PriceTier[]; mix_size: number | null }[]>`
      select price_tiers, mix_size from products where id = ${id}`;
    const tiers = patch.priceTiers ?? extra.price_tiers;
    if (next.price_cents !== null && tiers.some((t) => t.priceCents >= next.price_cents!)) throw new Rollback({ ok: false, reason: "bad_tiers" });
    if (patch.priceTiers !== undefined && !same(extra.price_tiers, patch.priceTiers)) {
      productChanges.price_tiers = { from: extra.price_tiers, to: patch.priceTiers };
      await tx`update products set price_tiers = ${tx.json(patch.priceTiers as never)} where id = ${id}`;
    }
    const mixSize = patch.mixSize !== undefined ? patch.mixSize : extra.mix_size;
    if (mixSize !== null) {
      const recipe = patch.components ?? (await tx<AdminComponent[]>`select item_id, quantity from product_components where product_id = ${id}`);
      if (recipe.length > 0) throw new Rollback({ ok: false, reason: "mix_has_recipe" });
    }
    if (patch.mixSize !== undefined && patch.mixSize !== extra.mix_size) {
      productChanges.mix_size = { from: extra.mix_size, to: patch.mixSize };
      // Un six armable dibuja y cuenta 6 botellas como cualquier six.
      await tx`update products set mix_size = ${patch.mixSize}, units_per_pack = coalesce(${patch.mixSize}, units_per_pack) where id = ${id}`;
    }
    if (patch.mixOptions !== undefined) {
      const current = await tx<{ item_id: string; label: string; beer_id: string | null }[]>`
        select item_id, label, beer_id from product_mix_options where product_id = ${id} order by sort_order, label`;
      const want = patch.mixOptions.map((o) => ({ item_id: o.itemId, label: o.label, beer_id: o.beerId }));
      if (!same(current, want)) {
        const ids = want.map((o) => o.item_id);
        const known = await tx<{ id: string }[]>`select id from inventory_items where id = any(${ids})`;
        const missing = ids.find((x) => !known.some((k) => k.id === x));
        if (missing) throw new Rollback({ ok: false, reason: "unknown_item", itemId: missing });
        for (const o of want) if (o.beer_id && !(await beerExists(tx, o.beer_id))) throw new Rollback({ ok: false, reason: "unknown_beer" });
        await tx`delete from product_mix_options where product_id = ${id}`;
        for (const [i, o] of want.entries()) await tx`insert into product_mix_options ${tx({ product_id: id, ...o, sort_order: i })}`;
        await audit(tx, "component", id, { mix_options: { from: current, to: want } }, patch.note ?? null);
        productChanges.mix_options = { from: current.length, to: want.length };
      }
    }
    if (patch.translations !== undefined) {
      const [cur] = await tx<{ translations: AdminProduct["translations"] }[]>`select translations from products where id = ${id}`;
      if (!same(cur.translations, patch.translations)) {
        productChanges.translations = { from: cur.translations, to: patch.translations };
        await tx`update products set translations = ${tx.json(patch.translations as never)} where id = ${id}`;
      }
    }
    if (patch.image !== undefined) {
      const [cur] = await tx<{ image: AdminProduct["image"] }[]>`select image from products where id = ${id}`;
      if (!same(cur.image, patch.image)) {
        productChanges.image = { from: cur.image?.src ?? null, to: patch.image?.src ?? null };
        await tx`update products set image = ${patch.image ? tx.json(patch.image as never) : null} where id = ${id}`;
      }
    }
    if (Object.keys(productChanges).length > 0) {
      await tx`update products set ${tx(next as unknown as Record<string, postgres.ParameterOrJSON<never>>)}, updated_at = now() where id = ${id}`;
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
        if (missing) throw new Rollback({ ok: false, reason: "unknown_item", itemId: missing });
        await tx`delete from product_components where product_id = ${id}`;
        for (const c of patch.components) {
          await tx`insert into product_components ${tx({ product_id: id, item_id: c.itemId, quantity: c.quantity })}`;
        }
        await audit(tx, "component", id, { components: { from, to } }, patch.note ?? null);
        componentsChanged = true;
      }
    }

    return { ok: true, changed: Object.keys(productChanges).length > 0 || componentsChanged };
  })
    .catch((err: unknown) => {
      if (err instanceof Rollback) return err.result;
      throw err;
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
    const [it] = await tx<{ name: string; unit: string; stock: number | null; reserved: number; low_stock_at: number | null }[]>`
      select name, unit, stock, reserved, low_stock_at from inventory_items where id = ${id} for update`;
    if (!it) return { ok: false, reason: "not_found" };
    const next = {
      name: patch.name ?? it.name,
      unit: patch.unit ?? it.unit,
      // Sumar sobre una pieza sin control la deja con control a partir de esa cantidad.
      stock: patch.addStock !== undefined ? (it.stock ?? 0) + patch.addStock : patch.stock !== undefined ? patch.stock : it.stock,
      low_stock_at: patch.lowStockAt !== undefined ? patch.lowStockAt : it.low_stock_at,
    };
    if (next.stock !== null && next.stock < it.reserved) return { ok: false, reason: "below_reserved", reserved: it.reserved };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of ["name", "unit", "stock", "low_stock_at"] as const) if (next[k] !== it[k]) changes[k] = { from: it[k], to: next[k] };
    if (Object.keys(changes).length > 0) {
      await tx`update inventory_items set name = ${next.name}, unit = ${next.unit}, stock = ${next.stock},
               low_stock_at = ${next.low_stock_at}, updated_at = now()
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
      ...(patch.minUnits !== undefined && { min_units: patch.minUnits }),
      ...(patch.freeShippingFromCents !== undefined && { free_shipping_from_cents: patch.freeShippingFromCents }),
      ...(patch.details !== undefined && { details: patch.details }),
      ...(patch.active !== undefined && { active: patch.active }),
      ...(patch.sortOrder !== undefined && { sort_order: patch.sortOrder }),
    };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of ["name", "shipping_cents", "min_order_cents", "min_units", "free_shipping_from_cents", "details", "active", "sort_order"] as const) {
      if (next[k] !== z[k]) changes[k] = { from: z[k], to: next[k] };
    }
    if (Object.keys(changes).length === 0) return z;
    const [row] = await tx<AdminZone[]>`
      update delivery_zones set name = ${next.name}, shipping_cents = ${next.shipping_cents},
        min_order_cents = ${next.min_order_cents}, min_units = ${next.min_units}, free_shipping_from_cents = ${next.free_shipping_from_cents},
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
      insert into delivery_zones (id, name, kind, shipping_cents, min_order_cents, min_units, free_shipping_from_cents, details, active, sort_order)
      values (${z.id}, ${z.name}, ${kind}, ${kind === "pickup" ? 0 : (z.shippingCents ?? null)}, ${z.minOrderCents ?? null}, ${z.minUnits ?? null},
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

// ------------------------------------------------------------- cervezas y presentaciones

export interface AdminBeer {
  id: string;
  slug: string;
  name: string;
  style: string;
  line: string | null;
  flavor: string | null;
  tastes: string[];
  tone: string | null;
  tagline: string;
  description: string;
  specs: { abv: number; ibu: number; srm: number; volumeMl: number } | null;
  notes: { id: string; title: string; body: string }[];
  ingredients: { id: string; title: string; body: string }[];
  pairings: { id: string; title: string; body: string }[];
  serving: string;
  image: { src: string; alt: string; width: number; height: number } | null;
  status: AdminProductStatus;
  sort_order: number;
  /** Textos en inglés (lo que falte se muestra en español). */
  translations: Translations<BeerTranslation>;
  /** Presentaciones que apuntan a esta cerveza (incluidas ocultas). */
  product_ids: string[];
}

const BEER_COLS = "id, slug, name, style, line, flavor, tastes, tone, tagline, description, specs, notes, ingredients, pairings, serving, image, status, sort_order, translations";

async function listBeers(sql: postgres.Sql | Tx, id?: string): Promise<AdminBeer[]> {
  return sql<AdminBeer[]>`
    select ${sql.unsafe(BEER_COLS.split(", ").map((c) => `b.${c}`).join(", "))},
      coalesce((select array_agg(p.id order by p.units_per_pack, p.id) from products p where p.beer_id = b.id), '{}') as product_ids
    from beers b
    ${id ? sql`where b.id = ${id}` : sql``}
    order by b.sort_order, b.name`;
}

/** Columnas de `beers` que se pueden editar, con el nombre del patch. */
const BEER_FIELDS = {
  slug: "slug",
  name: "name",
  style: "style",
  line: "line",
  flavor: "flavor",
  tastes: "tastes",
  tone: "tone",
  tagline: "tagline",
  description: "description",
  specs: "specs",
  notes: "notes",
  ingredients: "ingredients",
  pairings: "pairings",
  serving: "serving",
  image: "image",
  status: "status",
  sortOrder: "sort_order",
  translations: "translations",
} as const satisfies Record<Exclude<keyof BeerPatch, "note">, keyof AdminBeer>;

const JSON_COLS = new Set(["specs", "notes", "ingredients", "pairings", "image", "translations"]);
/** Igualdad de valores JSON sin importar el orden de las llaves (jsonb las reordena). */
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]))
      : v;
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

function beerRow(tx: Tx, patch: BeerPatch) {
  const row: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(BEER_FIELDS)) {
    const v = patch[k as keyof typeof BEER_FIELDS];
    if (v === undefined) continue;
    row[col] = JSON_COLS.has(col) && v !== null ? tx.json(v as never) : v;
  }
  return row;
}

export type BeerResult =
  | { ok: true; beer: AdminBeer; changed: boolean }
  | { ok: false; reason: "not_found" | "duplicate" | "slug_taken" };

export async function createBeer(input: BeerInput): Promise<BeerResult> {
  const r = await db().begin(async (tx): Promise<{ ok: false; reason: "duplicate" | "slug_taken" } | { ok: true }> => {
    const [dup] = await tx<{ id: string; slug: string }[]>`select id, slug from beers where id = ${input.id} or slug = ${input.slug}`;
    if (dup) return { ok: false, reason: dup.id === input.id ? "duplicate" : "slug_taken" };
    await tx`insert into beers ${tx({ id: input.id, ...beerRow(tx, input) } as never)}`;
    const { note, ...created } = input;
    await audit(tx, "beer", input.id, { created: { from: null, to: created } }, note ?? null);
    return { ok: true };
  });
  if (!r.ok) return r;
  return { ok: true, beer: (await listBeers(db(), input.id))[0], changed: true };
}

/** Edita una cerveza. Cambiar el slug cambia su URL (/tienda/<slug>); el id no cambia nunca. */
export async function updateBeer(id: string, patch: BeerPatch): Promise<BeerResult> {
  const r = await db().begin(async (tx): Promise<{ ok: false; reason: "not_found" | "slug_taken" } | { ok: true; changed: boolean }> => {
    const [b] = await tx<AdminBeer[]>`select ${tx.unsafe(BEER_COLS)} from beers where id = ${id} for update`;
    if (!b) return { ok: false, reason: "not_found" };
    if (patch.slug && patch.slug !== b.slug) {
      const [taken] = await tx`select 1 from beers where slug = ${patch.slug}`;
      if (taken) return { ok: false, reason: "slug_taken" };
    }
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const changed: BeerPatch = {};
    for (const [k, col] of Object.entries(BEER_FIELDS)) {
      const v = patch[k as keyof typeof BEER_FIELDS];
      if (v === undefined || same(v, b[col])) continue;
      changes[col] = { from: b[col], to: v };
      (changed as Record<string, unknown>)[k] = v;
    }
    if (Object.keys(changes).length === 0) return { ok: true, changed: false };
    await tx`update beers set ${tx(beerRow(tx, changed) as never)}, updated_at = now() where id = ${id}`;
    await audit(tx, "beer", id, changes, patch.note ?? null);
    return { ok: true, changed: true };
  });
  if (!r.ok) return r;
  return { ok: true, beer: (await listBeers(db(), id))[0], changed: r.changed };
}

export type CreateProductResult =
  | { ok: true; product: AdminProduct }
  | { ok: false; reason: "duplicate" | "unknown_beer" }
  | { ok: false; reason: "unknown_item"; itemId: string };

/**
 * Alta de presentación. Con cerveza: nombre "<Cerveza> · <Presentación>" si no viene, y estilo, ficha e
 * imagen se heredan en vivo de la cerveza (se guardan vacíos). Receta opcional, validada contra el inventario.
 */
export async function createProduct(input: ProductInput): Promise<CreateProductResult> {
  const r = await db().begin(async (tx): Promise<Exclude<CreateProductResult, { ok: true }> | { ok: true }> => {
    const [dup] = await tx`select 1 from products where id = ${input.id} or slug = ${input.id}`;
    if (dup) return { ok: false, reason: "duplicate" };
    let beerName: string | null = null;
    if (input.beerId) {
      const [b] = await tx<{ name: string }[]>`select name from beers where id = ${input.beerId}`;
      if (!b) return { ok: false, reason: "unknown_beer" };
      beerName = b.name;
    }
    const comps = input.components ?? [];
    if (comps.length) {
      const known = await tx<{ id: string }[]>`select id from inventory_items where id = any(${comps.map((c) => c.itemId)})`;
      const missing = comps.find((c) => !known.some((k) => k.id === c.itemId));
      if (missing) return { ok: false, reason: "unknown_item", itemId: missing.itemId };
    }
    const label = presentationLabel({ presentation: input.presentation ?? undefined, unitsPerPack: input.unitsPerPack });
    const row = {
      id: input.id,
      slug: input.id,
      name: input.name ?? `${beerName} · ${label}`,
      style: "",
      short_description: input.shortDescription ?? "",
      units_per_pack: input.unitsPerPack,
      price_cents: input.priceCents ?? null,
      status: input.status ?? "hidden",
      featured: input.featured ?? false,
      beer_id: input.beerId ?? null,
      presentation: input.presentation ?? null,
      sort_order: input.sortOrder ?? input.unitsPerPack,
      image: input.image ? tx.json(input.image as never) : null,
      translations: tx.json((input.translations ?? {}) as never),
    };
    await tx`insert into products ${tx(row)}`;
    for (const c of comps) {
      await tx`insert into product_components ${tx({ product_id: input.id, item_id: c.itemId, quantity: c.quantity })}`;
    }
    await audit(tx, "product", input.id, { created: { from: null, to: { ...row, components: describeComponents(comps) } } }, input.note ?? null);
    return { ok: true };
  });
  if (!r.ok) return r;
  return { ok: true, product: (await listProducts(db())).find((x) => x.id === input.id)! };
}
