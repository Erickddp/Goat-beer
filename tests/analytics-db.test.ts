/** Estadísticas contra un Postgres real. Se salta sin TEST_DATABASE_URL. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";

const url = process.env.TEST_DATABASE_URL;
const skip = !url && "sin TEST_DATABASE_URL";
if (url) process.env.DATABASE_URL = url;

let sql: postgres.Sql;

before(async () => {
  if (!url) return;
  sql = postgres(url, { prepare: false, max: 2, onnotice: () => {} });
  await sql`delete from analytics_events`;
  await sql`delete from settings where key = 'analytics.salt'`;
});

after(async () => {
  if (!url) return;
  await sql`delete from analytics_events`;
  await sql.end();
  const { db } = await import("../lib/db/index.ts");
  await db().end();
});

const req = (ip: string, ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1") =>
  new Request("http://localhost/api/e", { method: "POST", headers: { "x-forwarded-for": ip, "user-agent": ua } });

test("recordEvent: misma persona el mismo día = un visitante; no se guarda la IP", { skip }, async () => {
  const { recordEvent } = await import("../lib/analytics/server.ts");
  const pv = { name: "pageview" as const, path: "/", source: "Instagram", device: "mobile" as const, productId: null, quantity: null };
  await recordEvent(req("201.1.1.1"), pv);
  await recordEvent(req("201.1.1.1"), { ...pv, path: "/tienda", source: null });
  await recordEvent(req("201.2.2.2"), pv);
  const rows = await sql<{ visitor: string }[]>`select visitor from analytics_events`;
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map((r) => r.visitor)).size, 2);
  assert.ok(rows.every((r) => !r.visitor.includes("201.") && r.visitor.length === 22));
  const [salt] = await sql<{ value: { day: string; salt: string } }[]>`select value from settings where key = 'analytics.salt'`;
  assert.match(salt.value.day, /^\d{4}-\d{2}-\d{2}$/);
});

test("getStats: visitantes, fuentes, embudo y productos; compara contra el periodo anterior", { skip }, async () => {
  const { getStats } = await import("../lib/analytics/stats.ts");
  await sql`delete from analytics_events`;
  const now = new Date();
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const ins = (name: string, path: string, visitor: string, at: Date, extra: { source?: string; device?: string; product?: string; q?: number } = {}) =>
    sql`insert into analytics_events (name, path, visitor, source, device, product_id, quantity, created_at)
        values (${name}, ${path}, ${visitor}, ${extra.source ?? null}, ${extra.device ?? null}, ${extra.product ?? null}, ${extra.q ?? null}, ${at})`;
  // Hoy: A (Instagram, celular) ve 2 páginas y agrega al carrito; B (Google, compu) ve 1 y abre WhatsApp.
  await ins("pageview", "/", "A", now, { source: "Instagram", device: "mobile" });
  await ins("pageview", "/tienda", "A", now, { device: "mobile" });
  await ins("add_to_cart", "/tienda", "A", now, { product: "mezquite-stout-6", q: 2 });
  await ins("checkout_start", "/tienda", "A", now);
  await ins("pageview", "/", "B", now, { source: "Google", device: "desktop" });
  await ins("whatsapp_click", "/", "B", now);
  // Hace 2 días: A otra vez (cuenta como otro visitante-día).
  await ins("pageview", "/", "A", ago(2), { source: "Directo", device: "mobile" });
  // Periodo anterior (hace 10 días con rango de 7): 1 visitante.
  await ins("pageview", "/", "C", ago(10), { source: "Google", device: "mobile" });

  const s = await getStats(7, now);
  assert.equal(s.days, 7);
  assert.equal(s.daily.length, 7);
  assert.equal(s.daily.at(-1)!.visitors, 2);
  assert.equal(s.daily.at(-1)!.pageviews, 3);
  assert.equal(s.current.visitors, 3, "A hoy + B hoy + A hace 2 días");
  assert.equal(s.current.pageviews, 4);
  assert.equal(s.current.cartVisitors, 1);
  assert.equal(s.current.checkoutVisitors, 1);
  assert.equal(s.current.whatsappClicks, 1);
  assert.equal(s.previous.visitors, 1);
  assert.deepEqual(
    s.sources.map((x) => [x.source, x.visits]).sort(),
    [["Directo", 1], ["Google", 1], ["Instagram", 1]],
  );
  assert.equal(s.pages[0].path, "/");
  assert.equal(s.pages[0].visitors, 3);
  assert.equal(s.devices.find((d) => d.device === "mobile")?.visitors, 2);
  const six = s.products.find((p) => p.productId === "mezquite-stout-6");
  assert.equal(six?.carts, 1);
  assert.ok(typeof s.current.revenueCents === "number" && typeof s.current.ordersPaid === "number");

  const year = await getStats(365, now);
  assert.equal(year.current.visitors, 4);
  assert.equal(year.daily.length, 365);
});

test("purgeOldEvents: borra lo de más de 13 meses", { skip }, async () => {
  const { purgeOldEvents } = await import("../lib/analytics/server.ts");
  await sql`insert into analytics_events (name, path, visitor, created_at) values ('pageview', '/', 'viejo', now() - interval '14 months')`;
  assert.ok((await purgeOldEvents()) >= 1);
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from analytics_events where visitor = 'viejo'`;
  assert.equal(n, 0);
});
