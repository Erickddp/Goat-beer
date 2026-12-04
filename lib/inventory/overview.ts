import "server-only";
/**
 * Resumen para el dueño (pestaña "Resumen" del panel): ventas, pedidos que requieren algo,
 * estado del inventario con días que alcanza y lo más vendido.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { db } from "../db/index.ts";
import { config } from "../config.ts";
import { daysLeft, stockLevel, type StockLevel } from "./levels.ts";
import { readStoreStatus, type StoreStatus } from "../settings.ts";

const PAID = "('paid', 'preparing', 'shipped', 'delivered')";

export interface SalesWindow {
  count: number;
  totalCents: number;
}

export interface StockRow {
  id: string;
  name: string;
  unit: string;
  stock: number | null;
  reserved: number;
  /** Disponible para vender: existencias − apartado. null = sin control. */
  free: number | null;
  threshold: number;
  /** Umbral propio de la pieza (null = el general). */
  lowStockAt: number | null;
  level: StockLevel | null;
  sold30d: number;
  /** Días que alcanza al ritmo de 30 días (null si no se ha vendido o no lleva control). */
  daysLeft: number | null;
  /** Presentaciones a la venta que la usan y cuántas se pueden vender de cada una. */
  products: { id: string; name: string; available: number | null }[];
}

export interface OwnerOverview {
  store: StoreStatus;
  timeZone: string;
  sales: { today: SalesWindow; week: SalesWindow; month: SalesWindow };
  orders: { awaitingPayment: number; toFulfill: number; shipped: number; needsReview: number };
  stock: StockRow[];
  lowStockDefault: number;
  top: { productId: string; name: string; units: number; revenueCents: number }[];
}

const RANK: Record<string, number> = { out: 0, low: 1, ok: 2 };

export async function ownerOverview(): Promise<OwnerOverview> {
  const sql = db();
  const tz = config.timeZone();
  const def = config.lowStockDefault();

  const [store, salesRows, orderRows, items, top] = await Promise.all([
    readStoreStatus(sql),
    sql<{ today_n: number; today_c: number; week_n: number; week_c: number; month_n: number; month_c: number }[]>`
      with t as (select (date_trunc('day', now() at time zone ${tz}) at time zone ${tz}) as start)
      select
        count(*) filter (where paid_at >= t.start)::int as today_n,
        coalesce(sum(total_cents) filter (where paid_at >= t.start), 0)::int as today_c,
        count(*) filter (where paid_at >= t.start - interval '6 days')::int as week_n,
        coalesce(sum(total_cents) filter (where paid_at >= t.start - interval '6 days'), 0)::int as week_c,
        count(*)::int as month_n,
        coalesce(sum(total_cents), 0)::int as month_c
      from orders, t
      where status in ${sql.unsafe(PAID)} and paid_at >= t.start - interval '29 days'
      group by t.start`,
    sql<{ awaiting: number; to_fulfill: number; shipped: number; review: number }[]>`
      select
        count(*) filter (where status = 'pending')::int as awaiting,
        count(*) filter (where status in ('paid', 'preparing'))::int as to_fulfill,
        count(*) filter (where status = 'shipped')::int as shipped,
        count(*) filter (where needs_review)::int as review
      from orders`,
    sql<{ id: string; name: string; unit: string; stock: number | null; reserved: number; low_stock_at: number | null; sold_30d: number; products: { id: string; name: string; available: number | null }[] }[]>`
      select i.id, i.name, i.unit, i.stock, i.reserved, i.low_stock_at,
        coalesce((
          select sum(s.quantity) from order_stock s join orders o on o.id = s.order_id
          where s.item_id = i.id and o.paid_at > now() - interval '30 days' and o.status in ${sql.unsafe(PAID)}
        ), 0)::int as sold_30d,
        coalesce((
          select json_agg(json_build_object(
                   'id', p.id, 'name', p.name,
                   'available', case when i.stock is null then null
                                     else greatest(floor((i.stock - i.reserved)::numeric / c.quantity), 0)::int end)
                 order by p.units_per_pack)
          from product_components c join products p on p.id = c.product_id
          where c.item_id = i.id and p.status = 'available'
        ), '[]'::json) as products
      from inventory_items i
      order by i.name`,
    sql<{ product_id: string; name: string; units: number; revenue: number }[]>`
      select oi.product_id, coalesce(max(p.name), max(oi.product_name)) as name, sum(oi.quantity)::int as units,
             sum(oi.quantity * oi.unit_price_cents)::int as revenue
      from order_items oi join orders o on o.id = oi.order_id left join products p on p.id = oi.product_id
      where o.status in ${sql.unsafe(PAID)} and o.paid_at > now() - interval '30 days'
      group by oi.product_id order by units desc limit 5`,
  ]);

  const s = salesRows[0];
  const o = orderRows[0];
  const stock: StockRow[] = items
    .map((i) => {
      const free = i.stock === null ? null : i.stock - i.reserved;
      const threshold = i.low_stock_at ?? def;
      return {
        id: i.id,
        name: i.name,
        unit: i.unit,
        stock: i.stock,
        reserved: i.reserved,
        free,
        threshold,
        lowStockAt: i.low_stock_at,
        level: stockLevel(free, threshold),
        sold30d: i.sold_30d,
        daysLeft: free === null ? null : daysLeft(free, i.sold_30d),
        products: i.products,
      };
    })
    // Lo urgente primero: agotado, bajo, el que se acaba antes; sin control al final.
    .sort(
      (a, b) =>
        (RANK[a.level ?? "z"] ?? 3) - (RANK[b.level ?? "z"] ?? 3) ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        a.name.localeCompare(b.name),
    );

  return {
    store,
    timeZone: tz,
    sales: {
      today: { count: s?.today_n ?? 0, totalCents: s?.today_c ?? 0 },
      week: { count: s?.week_n ?? 0, totalCents: s?.week_c ?? 0 },
      month: { count: s?.month_n ?? 0, totalCents: s?.month_c ?? 0 },
    },
    orders: { awaitingPayment: o.awaiting, toFulfill: o.to_fulfill, shipped: o.shipped, needsReview: o.review },
    stock,
    lowStockDefault: def,
    top: top.map((t) => ({ productId: t.product_id, name: t.name, units: t.units, revenueCents: t.revenue })),
  };
}
