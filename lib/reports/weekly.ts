import "server-only";
/**
 * Reporte semanal para el dueño: la semana que terminó (lunes a domingo, hora del negocio) contra la anterior,
 * lo más vendido, cupones usados, clientes nuevos y que repiten, y reseñas por aprobar.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { db } from "../db/index.ts";
import { config } from "../config.ts";

const PAID = "('paid', 'preparing', 'shipped', 'delivered')";

export interface WeeklyReport {
  /** Lunes de la semana reportada, "2026-11-30". */
  weekStart: string;
  sales: { count: number; totalCents: number; avgCents: number };
  previous: { count: number; totalCents: number };
  top: { name: string; units: number }[];
  coupons: { code: string; uses: number; discountCents: number }[];
  customers: { new: number; returning: number };
  pickupShare: number;
  reviewsPending: number;
  /** Visitas de la semana (personas por día, sumadas) y clics a WhatsApp. Opcional: reportes viejos no lo traen. */
  traffic?: { visitors: number; whatsappClicks: number };
}

export async function weeklyReport(now = new Date()): Promise<WeeklyReport> {
  const sql = db();
  const tz = config.timeZone();
  // Inicio de esta semana (lunes 00:00 local); se reporta la semana anterior completa.
  const [w] = await sql<{ start: Date; prev: Date; week_start: string }[]>`
    with t as (select date_trunc('week', ${now}::timestamptz at time zone ${tz}) as this_week)
    select ((this_week - interval '7 days') at time zone ${tz}) as start,
           ((this_week - interval '14 days') at time zone ${tz}) as prev,
           to_char(this_week - interval '7 days', 'YYYY-MM-DD') as week_start
    from t`;
  const end = new Date(w.start.getTime() + 7 * 86_400_000);

  const [[cur], [prev], top, coupons, [cust], [pickup], [rev]] = await Promise.all([
    sql<{ count: number; total: number }[]>`
      select count(*)::int as count, coalesce(sum(total_cents), 0)::int as total from orders
      where status in ${sql.unsafe(PAID)} and paid_at >= ${w.start} and paid_at < ${end}`,
    sql<{ count: number; total: number }[]>`
      select count(*)::int as count, coalesce(sum(total_cents), 0)::int as total from orders
      where status in ${sql.unsafe(PAID)} and paid_at >= ${w.prev} and paid_at < ${w.start}`,
    sql<{ name: string; units: number }[]>`
      select coalesce(max(p.name), max(i.product_name)) as name, sum(i.quantity)::int as units
      from order_items i join orders o on o.id = i.order_id left join products p on p.id = i.product_id
      where o.status in ${sql.unsafe(PAID)} and o.paid_at >= ${w.start} and o.paid_at < ${end}
      group by i.product_id order by units desc limit 5`,
    sql<{ code: string; uses: number; discount: number }[]>`
      select coupon_code as code, count(*)::int as uses, sum(discount_cents)::int as discount from orders
      where coupon_code is not null and status in ${sql.unsafe(PAID)} and paid_at >= ${w.start} and paid_at < ${end}
      group by coupon_code order by uses desc limit 5`,
    sql<{ new: number; returning: number }[]>`
      with week as (
        select distinct customer_phone from orders
        where status in ${sql.unsafe(PAID)} and paid_at >= ${w.start} and paid_at < ${end}
      )
      select count(*) filter (where not exists (
               select 1 from orders o2 where o2.customer_phone = week.customer_phone
                 and o2.status in ${sql.unsafe(PAID)} and o2.paid_at < ${w.start}))::int as new,
             count(*) filter (where exists (
               select 1 from orders o2 where o2.customer_phone = week.customer_phone
                 and o2.status in ${sql.unsafe(PAID)} and o2.paid_at < ${w.start}))::int as returning
      from week`,
    sql<{ share: number }[]>`
      select coalesce(avg((fulfillment = 'pickup')::int), 0)::float as share from orders
      where status in ${sql.unsafe(PAID)} and paid_at >= ${w.start} and paid_at < ${end}`,
    sql<{ n: number }[]>`select count(*)::int as n from reviews where status = 'pending'`,
  ]);
  const [traffic] = await sql<{ visitors: number; whatsapp: number }[]>`
    select count(distinct (visitor, (created_at at time zone ${tz})::date)) filter (where name = 'pageview')::int as visitors,
           count(*) filter (where name = 'whatsapp_click')::int as whatsapp
    from analytics_events where created_at >= ${w.start} and created_at < ${end}`;

  return {
    weekStart: w.week_start,
    sales: { count: cur.count, totalCents: cur.total, avgCents: cur.count ? Math.round(cur.total / cur.count) : 0 },
    previous: { count: prev.count, totalCents: prev.total },
    top,
    coupons: coupons.map((c) => ({ code: c.code, uses: c.uses, discountCents: c.discount })),
    customers: { new: cust.new, returning: cust.returning },
    pickupShare: pickup.share,
    reviewsPending: rev.n,
    traffic: { visitors: traffic.visitors, whatsappClicks: traffic.whatsapp },
  };
}
