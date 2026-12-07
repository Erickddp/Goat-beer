import "server-only";
/**
 * Números del panel → Estadísticas. Visitas (de analytics_events) junto a ventas reales (de orders),
 * por día de la hora del negocio. "Visitantes" = personas distintas por día, sumadas (sin cookies no se
 * puede saber si el del lunes es el mismo del martes; así cuentan Plausible y similares).
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { config } from "../config.ts";
import { db } from "../db/index.ts";

const PAID = "('paid', 'preparing', 'shipped', 'delivered', 'refunded')";

export interface StatsPeriod {
  visitors: number;
  pageviews: number;
  cartVisitors: number;
  checkoutVisitors: number;
  ordersCreated: number;
  ordersPaid: number;
  revenueCents: number;
  whatsappClicks: number;
}

export interface Stats {
  days: number;
  from: string;
  to: string;
  current: StatsPeriod;
  previous: StatsPeriod;
  daily: { day: string; visitors: number; pageviews: number; orders: number; revenueCents: number }[];
  pages: { path: string; visitors: number; pageviews: number }[];
  sources: { source: string; visits: number }[];
  devices: { device: "mobile" | "tablet" | "desktop"; visitors: number }[];
  products: { productId: string; name: string; carts: number; unitsSold: number }[];
  socialClicks: number;
}

export async function getStats(days: number, now = new Date()): Promise<Stats> {
  const sql = db();
  const tz = config.timeZone();
  const n = Math.min(Math.max(Math.floor(days), 1), 366);
  const [b] = await sql<{ start: Date; prev: Date; from: string; to: string }[]>`
    with t as (select date_trunc('day', ${now}::timestamptz at time zone ${tz}) as today)
    select ((today - make_interval(days => ${n - 1})) at time zone ${tz}) as start,
           ((today - make_interval(days => ${2 * n - 1})) at time zone ${tz}) as prev,
           to_char(today - make_interval(days => ${n - 1}), 'YYYY-MM-DD') as from,
           to_char(today, 'YYYY-MM-DD') as to
    from t`;
  // Incluye lo registrado en este mismo instante.
  const end = new Date(now.getTime() + 1);
  const prevEnd = b.start;

  const period = async (start: Date, stop: Date): Promise<StatsPeriod> => {
    const [[ev], [ord]] = await Promise.all([
      sql<Omit<StatsPeriod, "ordersCreated" | "ordersPaid" | "revenueCents">[]>`
        select
          count(distinct (visitor, (created_at at time zone ${tz})::date)) filter (where name = 'pageview')::int as "visitors",
          count(*) filter (where name = 'pageview')::int as "pageviews",
          count(distinct (visitor, (created_at at time zone ${tz})::date)) filter (where name = 'add_to_cart')::int as "cartVisitors",
          count(distinct (visitor, (created_at at time zone ${tz})::date)) filter (where name = 'checkout_start')::int as "checkoutVisitors",
          count(*) filter (where name = 'whatsapp_click')::int as "whatsappClicks"
        from analytics_events where created_at >= ${start} and created_at < ${stop}`,
      sql<{ created: number; paid: number; revenue: number }[]>`
        select
          (select count(*)::int from orders where created_at >= ${start} and created_at < ${stop}) as created,
          count(*)::int as paid,
          coalesce(sum(total_cents), 0)::int as revenue
        from orders where status in ${sql.unsafe(PAID)} and paid_at >= ${start} and paid_at < ${stop}`,
    ]);
    return { ...ev, ordersCreated: ord.created, ordersPaid: ord.paid, revenueCents: ord.revenue };
  };

  const [current, previous, daily, pages, sources, devices, products, [social]] = await Promise.all([
    period(b.start, end),
    period(b.prev, prevEnd),
    sql<Stats["daily"]>`
      with d as (
        select generate_series(${b.from}::date, ${b.to}::date, interval '1 day')::date as day
      ), v as (
        select (created_at at time zone ${tz})::date as day,
               count(distinct visitor)::int as visitors, count(*)::int as pageviews
        from analytics_events where name = 'pageview' and created_at >= ${b.start} and created_at < ${end}
        group by 1
      ), o as (
        select (paid_at at time zone ${tz})::date as day, count(*)::int as orders, sum(total_cents)::int as revenue
        from orders where status in ${sql.unsafe(PAID)} and paid_at >= ${b.start} and paid_at < ${end}
        group by 1
      )
      select to_char(d.day, 'YYYY-MM-DD') as day, coalesce(v.visitors, 0) as visitors, coalesce(v.pageviews, 0) as pageviews,
             coalesce(o.orders, 0) as orders, coalesce(o.revenue, 0) as "revenueCents"
      from d left join v using (day) left join o using (day) order by d.day`,
    sql<Stats["pages"]>`
      select path, count(distinct (visitor, (created_at at time zone ${tz})::date))::int as visitors, count(*)::int as pageviews
      from analytics_events where name = 'pageview' and created_at >= ${b.start} and created_at < ${end}
      group by path order by visitors desc, path limit 8`,
    sql<Stats["sources"]>`
      select source, count(*)::int as visits
      from analytics_events where name = 'pageview' and source is not null and created_at >= ${b.start} and created_at < ${end}
      group by source order by visits desc, source limit 8`,
    sql<Stats["devices"]>`
      select device, count(distinct (visitor, (created_at at time zone ${tz})::date))::int as visitors
      from analytics_events where name = 'pageview' and device is not null and created_at >= ${b.start} and created_at < ${end}
      group by device order by visitors desc`,
    sql<Stats["products"]>`
      with c as (
        select product_id, count(distinct (visitor, (created_at at time zone ${tz})::date))::int as carts
        from analytics_events where name = 'add_to_cart' and created_at >= ${b.start} and created_at < ${end}
        group by product_id
      ), s as (
        select i.product_id, sum(i.quantity)::int as units
        from order_items i join orders o on o.id = i.order_id
        where o.status in ${sql.unsafe(PAID)} and o.paid_at >= ${b.start} and o.paid_at < ${end}
        group by i.product_id
      )
      select coalesce(c.product_id, s.product_id) as "productId",
             coalesce(p.name, coalesce(c.product_id, s.product_id)) as name,
             coalesce(c.carts, 0) as carts, coalesce(s.units, 0) as "unitsSold"
      from c full join s on s.product_id = c.product_id
      left join products p on p.id = coalesce(c.product_id, s.product_id)
      order by "unitsSold" desc, carts desc limit 10`,
    sql<{ n: number }[]>`
      select count(*)::int as n from analytics_events
      where name = 'social_click' and created_at >= ${b.start} and created_at < ${end}`,
  ]);

  return { days: n, from: b.from, to: b.to, current, previous, daily, pages, sources, devices, products, socialClicks: social.n };
}
