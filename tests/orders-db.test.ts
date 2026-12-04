/**
 * Integración contra un Postgres real. Se salta si no hay TEST_DATABASE_URL.
 *   createdb goat_test && DATABASE_URL=…/goat_test npm run db:migrate
 *   TEST_DATABASE_URL=…/goat_test npm test
 * ¡Borra pedidos e inventario de esa base! Nunca la apuntes a producción.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
const skip = !url && "sin TEST_DATABASE_URL";
if (url) process.env.DATABASE_URL = url;

type Repo = typeof import("../lib/orders/repo.ts");
let repo: Repo;
let sql: ReturnType<typeof import("../lib/db/index.ts").db>;

const input = (key: string | null, qty = 1, productId = "t-six") => ({
  lines: [{ productId, quantity: qty }],
  locale: "es" as const,
  customer: { name: "Prueba Automática", phone: "526560000000", email: null },
  delivery: { zoneId: "t-zone", street: "Calle 1", neighborhood: "Centro", postalCode: "32000", references: null },
  notes: null,
  idempotencyKey: key,
});

const stock = async (id = "t-six") =>
  (await sql<{ stock: number; reserved: number }[]>`select stock, reserved from inventory where product_id = ${id}`)[0];

const mp = (orderId: string, status: string, amount: number, extra: Record<string, unknown> = {}) => ({
  id: Math.floor(Math.random() * 1e9),
  status,
  external_reference: orderId,
  transaction_amount: amount,
  currency_id: "MXN",
  payment_type_id: "credit_card",
  ...extra,
});

before(async () => {
  if (!url) return;
  repo = await import("../lib/orders/repo.ts");
  sql = (await import("../lib/db/index.ts")).db();
  await sql`truncate order_events, payment_events, order_items, orders, rate_limits cascade`;
  await sql`delete from inventory where product_id like 't-%'`;
  await sql`delete from products where id like 't-%'`;
  await sql`insert into products (id, slug, name, style, short_description, price_cents, status)
            values ('t-six', 't-six', 'Six de prueba', 'Stout', '', 35000, 'available'),
                   ('t-free', 't-free', 'Sin inventario', 'Stout', '', 6500, 'available')`;
  await sql`insert into delivery_zones (id, name, shipping_cents, min_order_cents)
            values ('t-zone', 'Zona prueba', 5000, 0)
            on conflict (id) do update set shipping_cents = 5000, min_order_cents = 0, active = true`;
});

after(async () => {
  if (url) await sql.end();
});

test("crear pedido aparta stock e idempotencia devuelve el mismo", { skip }, async () => {
  await sql`insert into inventory (product_id, stock) values ('t-six', 10)`;
  const a = await repo.createOrder(input("idem-key-0001", 2), "mercadopago");
  assert.ok(a.ok && !a.reused);
  if (!a.ok) return;
  assert.equal(a.order.total_cents, 75000);
  assert.equal(a.order.inventory_state, "reserved");
  assert.ok(a.order.reserved_until);
  assert.deepEqual(await stock(), { stock: 10, reserved: 2 });

  const b = await repo.createOrder(input("idem-key-0001", 2), "mercadopago");
  assert.ok(b.ok && b.reused && b.order.id === a.order.id);
  assert.deepEqual(await stock(), { stock: 10, reserved: 2 });
});

test("compras simultáneas no sobrevenden", { skip }, async () => {
  await sql`update inventory set stock = 5, reserved = 2 where product_id = 't-six'`; // 3 libres
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => repo.createOrder(input(`race-${i}-xxxx`), "manual")));
  assert.equal(results.filter((r) => r.ok).length, 3);
  assert.deepEqual(await stock(), { stock: 5, reserved: 5 });
  const failed = results.find((r) => !r.ok);
  assert.ok(failed && !failed.ok && failed.errors[0].code === "out_of_stock");
});

test("pago aprobado descuenta stock; repetido no hace nada; monto distinto se marca para revisión", { skip }, async () => {
  await sql`update inventory set stock = 10, reserved = 0 where product_id = 't-six'`;
  await sql`update orders set status = 'cancelled', inventory_state = 'released'`;
  const c = await repo.createOrder(input(null, 2), "mercadopago");
  assert.ok(c.ok);
  if (!c.ok) return;

  const wrong = await repo.applyMercadoPagoPayment(mp(c.order.id, "approved", 1), "webhook");
  assert.equal(wrong.becamePaid, false);
  assert.equal((await repo.getOrderById(c.order.id))!.needs_review, true);

  const pay = mp(c.order.id, "approved", 750);
  const r1 = await repo.applyMercadoPagoPayment(pay, "webhook");
  assert.equal(r1.becamePaid, true);
  assert.deepEqual(await stock(), { stock: 8, reserved: 0 });

  const r2 = await repo.applyMercadoPagoPayment(pay, "webhook");
  assert.equal(r2.becamePaid, false);
  assert.deepEqual(await stock(), { stock: 8, reserved: 0 });

  // Un rechazo que llega tarde no pisa el aprobado.
  await repo.applyMercadoPagoPayment(mp(c.order.id, "rejected", 750), "webhook");
  const o = (await repo.getOrderById(c.order.id))!;
  assert.equal(o.status, "paid");
  assert.equal(o.payment_status, "approved");
  assert.ok(o.paid_at);
});

test("OXXO pendiente extiende la reserva; vencer suelta el stock; pago tardío entra con revisión", { skip }, async () => {
  await sql`update inventory set stock = 4, reserved = 0 where product_id = 't-six'`;
  const c = await repo.createOrder(input(null, 3), "mercadopago");
  assert.ok(c.ok);
  if (!c.ok) return;
  const in2days = new Date(Date.now() + 2 * 86_400_000).toISOString();
  await repo.applyMercadoPagoPayment(mp(c.order.id, "pending", 1100, { payment_type_id: "ticket", date_of_expiration: in2days }), "webhook");
  const ext = (await repo.getOrderById(c.order.id))!;
  assert.ok(new Date(ext.reserved_until!).getTime() > Date.now() + 86_400_000);

  await sql`update orders set reserved_until = now() - interval '1 minute' where id = ${c.order.id}`;
  assert.ok((await repo.expireStaleOrders()) >= 1);
  assert.equal((await repo.getOrderById(c.order.id))!.status, "expired");
  assert.deepEqual(await stock(), { stock: 4, reserved: 0 });

  // Otro cliente se lleva 2 mientras tanto; el pago tardío solo encuentra 2 de 3.
  const other = await repo.createOrder(input(null, 2), "manual");
  assert.ok(other.ok);
  const late = await repo.applyMercadoPagoPayment(mp(c.order.id, "approved", 1100), "webhook");
  assert.equal(late.becamePaid, true);
  const o = (await repo.getOrderById(c.order.id))!;
  assert.equal(o.status, "paid");
  assert.equal(o.needs_review, true);
  assert.deepEqual(await stock(), { stock: 2, reserved: 2 });
});

test("admin: pagado manual, cancelar regresa stock, transición inválida se rechaza", { skip }, async () => {
  await sql`update inventory set stock = 10, reserved = 0 where product_id = 't-six'`;
  const c = await repo.createOrder(input(null, 1), "manual");
  assert.ok(c.ok);
  if (!c.ok) return;
  assert.equal((await repo.transitionOrder(c.order.id, "paid", "admin", "Transferencia")).ok, true);
  assert.deepEqual(await stock(), { stock: 9, reserved: 0 });

  const bad = await repo.transitionOrder(c.order.id, "pending", "admin");
  assert.ok(!bad.ok && bad.reason === "invalid_transition");

  await repo.transitionOrder(c.order.id, "cancelled", "admin", "Cliente se arrepintió");
  assert.deepEqual(await stock(), { stock: 10, reserved: 0 });
  const events = await repo.getOrderEvents(c.order.id);
  assert.deepEqual(events.map((e) => e.to_status), ["pending", "paid", "cancelled"]);
});

test("productos sin inventario se venden sin tocar stock", { skip }, async () => {
  const c = await repo.createOrder(input(null, 48, "t-free"), "manual");
  assert.ok(c.ok);
  assert.equal((await sql`select 1 from inventory where product_id = 't-free'`).length, 0);
});

test("admin: filtro por varios estados, marca de revisión y resumen diario", { skip }, async () => {
  const a = await repo.createOrder(input("admin-a", 1, "t-free"), "manual");
  const b = await repo.createOrder(input("admin-b", 1, "t-free"), "manual");
  assert.ok(a.ok && b.ok);
  await repo.transitionOrder(a.order.id, "paid", "admin");
  await repo.transitionOrder(b.order.id, "paid", "admin");
  await repo.transitionOrder(b.order.id, "preparing", "admin");
  // Simula un pagado hace 20 h que no ha salido.
  await sql`update orders set paid_at = now() - interval '20 hours' where id = ${a.order.id}`;

  const toFulfill = await repo.listOrders({ statuses: ["paid", "preparing"] });
  const ids = toFulfill.map((o) => o.id);
  assert.ok(ids.includes(a.order.id) && ids.includes(b.order.id));
  assert.ok(toFulfill.every((o) => o.status === "paid" || o.status === "preparing"));

  assert.equal(await repo.setNeedsReview(a.order.id, true), true);
  assert.ok((await repo.listOrders({ needsReview: true })).some((o) => o.id === a.order.id));
  await repo.setNeedsReview(a.order.id, false);
  assert.ok(!(await repo.listOrders({ needsReview: true })).some((o) => o.id === a.order.id));
  assert.equal(await repo.setNeedsReview("00000000-0000-0000-0000-000000000000", false), false);

  const d = await repo.opsDigest(12);
  assert.ok(d.toFulfill >= 2);
  assert.ok(d.stuck.some((s) => s.id === a.order.id));
  assert.ok(!d.stuck.some((s) => s.id === b.order.id));
  assert.ok(d.paid24h.count >= 1);

  const counts = await repo.orderCounts();
  assert.ok((counts.byStatus.paid ?? 0) >= 1 && (counts.byStatus.preparing ?? 0) >= 1);
});

test("catálogo desde el panel: precio, stock contra apartado, quitar control y bitácora", { skip }, async () => {
  const admin = await import("../lib/catalog/admin.ts");
  await sql`delete from admin_audit`;
  await sql`delete from inventory where product_id = 't-six'`;
  await sql`insert into inventory (product_id, stock) values ('t-six', 10)`;

  // Un pedido en pago aparta 3.
  const r = await repo.createOrder(input("cat-1", 3), "mercadopago");
  assert.ok(r.ok);
  assert.equal((await stock()).reserved, 3);

  const price = await admin.updateProduct("t-six", { priceCents: 36000, note: "Nuevo precio" });
  assert.ok(price.ok && price.changed && price.product.price_cents === 36000);

  const low = await admin.updateProduct("t-six", { stock: 2 });
  assert.deepEqual(low, { ok: false, reason: "below_reserved", reserved: 3 });
  const untrack = await admin.updateProduct("t-six", { stock: null });
  assert.deepEqual(untrack, { ok: false, reason: "reserved_untrack", reserved: 3 });

  const ok = await admin.updateProduct("t-six", { stock: 25 });
  assert.ok(ok.ok && ok.product.stock === 25 && ok.product.reserved === 3);

  const same = await admin.updateProduct("t-six", { priceCents: 36000 });
  assert.ok(same.ok && !same.changed);

  assert.deepEqual(await admin.updateProduct("t-nope", { priceCents: 1 }), { ok: false, reason: "not_found" });

  // Al vencer el apartado ya se puede quitar el control de stock.
  await repo.transitionOrder(r.order.id, "expired", "cron");
  const freed = await admin.updateProduct("t-six", { stock: null });
  assert.ok(freed.ok && freed.product.stock === null);

  const log = await admin.recentAudit(10);
  assert.ok(log.some((a) => a.entity === "product" && a.changes.price_cents?.to === 36000 && a.note === "Nuevo precio"));
  assert.ok(log.some((a) => a.entity === "inventory" && a.changes.stock?.from === 10 && a.changes.stock?.to === 25));
  assert.ok(log.some((a) => a.entity === "inventory" && a.changes.stock?.to === null));

  // Zonas: crear inactiva, editar y registrar.
  await sql`delete from delivery_zones where id = 't-nueva'`;
  const z = await admin.createZone({ id: "t-nueva", name: "Zona nueva", shippingCents: 9000 });
  assert.ok(z && z.active === false);
  assert.equal(await admin.createZone({ id: "t-nueva", name: "Otra" }), null);
  const z2 = await admin.updateZone("t-nueva", { active: true, minOrderCents: 50000 });
  assert.ok(z2?.active && z2.min_order_cents === 50000);
  assert.equal(await admin.updateZone("t-no-existe", { active: true }), null);
  await sql`delete from delivery_zones where id = 't-nueva'`;
  await sql`update products set price_cents = 35000 where id = 't-six'`;
});
