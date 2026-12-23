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

const input = (
  key: string | null,
  qty = 1,
  productId = "t-six",
  extra: { couponCode?: string | null; phone?: string; clientHash?: string; zoneId?: string; method?: "delivery" | "pickup" } = {},
) => ({
  lines: [{ productId, quantity: qty }],
  locale: "es" as const,
  customer: { name: "Prueba Automática", phone: extra.phone ?? `5265${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, email: null },
  delivery: {
    method: extra.method ?? ("delivery" as const),
    zoneId: extra.zoneId ?? "t-zone",
    street: "Calle 1",
    neighborhood: "Centro",
    postalCode: "32000",
    references: null,
  },
  notes: null,
  couponCode: extra.couponCode ?? null,
  idempotencyKey: key,
  clientHash: extra.clientHash ?? null,
});

const stock = async (id = "t-six") =>
  (await sql<{ stock: number; reserved: number }[]>`select stock, reserved from inventory_items where id = ${id}`)[0];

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
  await sql`truncate reviews, order_events, payment_events, order_items, orders, rate_limits cascade`;
  await sql`delete from product_components where product_id like 't-%'`;
  await sql`delete from product_mix_options where product_id like 't-%' or item_id like 't-%'`;
  await sql`delete from inventory_items where id like 't-%'`;
  await sql`delete from products where id like 't-%'`;
  await sql`delete from beers where id like 't-%'`;
  await sql`insert into products (id, slug, name, style, short_description, price_cents, status)
            values ('t-six', 't-six', 'Six de prueba', 'Stout', '', 35000, 'available'),
                   ('t-free', 't-free', 'Sin inventario', 'Stout', '', 6500, 'available')`;
  await sql`insert into delivery_zones (id, name, shipping_cents, min_order_cents)
            values ('t-zone', 'Zona prueba', 5000, 0)
            on conflict (id) do update set shipping_cents = 5000, min_order_cents = 0, min_units = null, active = true`;
});

after(async () => {
  if (url) await sql.end();
});

test("crear pedido aparta stock e idempotencia devuelve el mismo", { skip }, async () => {
  await sql`insert into inventory_items (id, name, stock) values ('t-six', 'Six de prueba', 10)`;
  await sql`insert into product_components (product_id, item_id, quantity) values ('t-six', 't-six', 1)`;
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
  await sql`update inventory_items set stock = 5, reserved = 2 where id = 't-six'`; // 3 libres
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => repo.createOrder(input(`race-${i}-xxxx`), "manual")));
  assert.equal(results.filter((r) => r.ok).length, 3);
  assert.deepEqual(await stock(), { stock: 5, reserved: 5 });
  const failed = results.find((r) => !r.ok);
  assert.ok(failed && !failed.ok && failed.errors[0].code === "out_of_stock");
});

test("pago aprobado descuenta stock; repetido no hace nada; monto distinto se marca para revisión", { skip }, async () => {
  await sql`update inventory_items set stock = 10, reserved = 0 where id = 't-six'`;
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
  await sql`update inventory_items set stock = 4, reserved = 0 where id = 't-six'`;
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
  await sql`update inventory_items set stock = 10, reserved = 0 where id = 't-six'`;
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
  assert.equal((await sql`select 1 from product_components where product_id = 't-free'`).length, 0);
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

test("admin: buscar por nombre, teléfono o número de pedido, sin tomar % como comodín", { skip }, async () => {
  const created = await repo.createOrder(input("buscar-1", 1, "t-free", { phone: "5216561239876" }), "manual");
  assert.ok(created.ok);
  const id = created.order.id;
  const finds = async (search: string) => (await repo.listOrders({ search, limit: 200 })).some((o) => o.id === id);
  assert.ok(await finds("prueba auto"));
  assert.ok(await finds("(656) 123-9876"));
  assert.ok(await finds(`#${id.slice(0, 6).toUpperCase()}`));
  assert.ok(!(await finds("nadie con ese nombre")));
  assert.equal((await repo.listOrders({ search: "%" })).length, 0);
});

test("catálogo desde el panel: precio, stock contra apartado, quitar control y bitácora", { skip }, async () => {
  const admin = await import("../lib/catalog/admin.ts");
  await sql`delete from admin_audit`;
  await sql`update inventory_items set stock = 10, reserved = 0 where id = 't-six'`;
  await sql`update orders set status = 'cancelled', inventory_state = 'released' where status = 'pending'`;

  // Un pedido en pago aparta 3.
  const r = await repo.createOrder(input("cat-1", 3), "mercadopago");
  assert.ok(r.ok);
  assert.equal((await stock()).reserved, 3);

  const price = await admin.updateProduct("t-six", { priceCents: 36000, note: "Nuevo precio" });
  assert.ok(price.ok && price.changed && price.product.price_cents === 36000 && price.product.available === 7);

  const low = await admin.updateItem("t-six", { stock: 2 });
  assert.deepEqual(low, { ok: false, reason: "below_reserved", reserved: 3 });

  const ok = await admin.updateItem("t-six", { stock: 25, note: "Llegó lote" });
  assert.ok(ok.ok && ok.item.stock === 25 && ok.item.reserved === 3 && ok.item.used_by.includes("t-six"));

  const same = await admin.updateProduct("t-six", { priceCents: 36000 });
  assert.ok(same.ok && !same.changed);

  assert.deepEqual(await admin.updateProduct("t-nope", { priceCents: 1 }), { ok: false, reason: "not_found" });
  assert.deepEqual(await admin.updateItem("t-nope", { stock: 1 }), { ok: false, reason: "not_found" });

  // Quitar el control con apartado vivo se permite: lo apartado se sigue contando.
  const freed = await admin.updateItem("t-six", { stock: null });
  assert.ok(freed.ok && freed.item.stock === null && freed.item.reserved === 3);
  await repo.transitionOrder(r.order.id, "expired", "cron");
  assert.equal((await stock()).reserved, 0);
  await admin.updateItem("t-six", { stock: 10 });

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

test("cupones y recoger: usos, una vez por cliente, tope con concurrencia, devolución y pago tardío", { skip }, async () => {
  await sql`delete from product_components where product_id = 't-free'`;
  await sql`update orders set coupon_code = null where coupon_code like 'T-%'`;
  await sql`delete from coupons where code like 'T-%'`;
  await sql`insert into coupons (code, kind, value, max_uses, once_per_customer)
            values ('T-DIEZ', 'percent', 10, 3, true), ('T-ENVIO', 'free_shipping', 0, null, false)`;
  await sql`insert into delivery_zones (id, name, kind, shipping_cents) values ('t-pickup', 'Cervecería prueba', 'pickup', null)
            on conflict (id) do update set kind = 'pickup', active = true`;
  const uses = async (c: string) => (await sql<{ uses: number }[]>`select uses from coupons where code = ${c}`)[0].uses;

  // Recoger: sin envío; la zona debe ser del tipo pedido.
  const pk = await repo.createOrder(input("pk-1", 1, "t-free", { zoneId: "t-pickup", method: "pickup" }), "manual");
  assert.ok(pk.ok && pk.order.shipping_cents === 0 && pk.order.fulfillment === "pickup");
  assert.equal(pk.ok && pk.order.address.neighborhood, "Cervecería prueba");
  const wrong = await repo.createOrder(input("pk-2", 1, "t-free", { zoneId: "t-pickup", method: "delivery" }), "manual");
  assert.ok(!wrong.ok && wrong.errors[0].code === "zone_unavailable");

  // 10 %: 6,500 → descuento 650; total = 6,500 − 650 + 5,000 de envío.
  const a = await repo.createOrder(input("cp-a", 1, "t-free", { couponCode: "T-DIEZ", phone: "520000000001" }), "manual");
  assert.ok(a.ok && a.order.discount_cents === 650 && a.order.total_cents === 6500 - 650 + 5000);
  assert.equal(await uses("T-DIEZ"), 1);

  // Misma persona otra vez: ya lo usó.
  const again = await repo.createOrder(input("cp-a2", 1, "t-free", { couponCode: "T-DIEZ", phone: "520000000001" }), "manual");
  assert.ok(!again.ok && again.errors[0].code === "coupon_invalid");

  // Al vencer sin pagar, se devuelve el uso y la persona puede volver a usarlo.
  await repo.transitionOrder(a.ok ? a.order.id : "", "expired", "cron");
  assert.equal(await uses("T-DIEZ"), 0);
  const retry = await repo.createOrder(input("cp-a3", 1, "t-free", { couponCode: "T-DIEZ", phone: "520000000001" }), "manual");
  assert.ok(retry.ok);

  // Tope de 3 usos con 5 personas a la vez: exactamente 2 más entran (ya va 1).
  const results = await Promise.all(
    [2, 3, 4, 5, 6].map((n) =>
      repo.createOrder(input(`cp-race-${n}`, 1, "t-free", { couponCode: "T-DIEZ", phone: `52000000000${n}` }), "manual"),
    ),
  );
  assert.equal(results.filter((r) => r.ok).length, 2);
  assert.ok(results.filter((r) => !r.ok).every((r) => !r.ok && r.errors[0].code === "coupon_invalid"));
  assert.equal(await uses("T-DIEZ"), 3);

  // Pago tardío de un pedido vencido vuelve a contar el uso (aunque pase del tope: ya se cobró).
  await repo.transitionOrder(retry.ok ? retry.order.id : "", "expired", "cron");
  assert.equal(await uses("T-DIEZ"), 2);
  await repo.transitionOrder(retry.ok ? retry.order.id : "", "paid", "admin");
  assert.equal(await uses("T-DIEZ"), 3);

  // Envío gratis por cupón; varios usos por persona permitidos.
  const s1 = await repo.createOrder(input("cp-s1", 1, "t-free", { couponCode: "T-ENVIO" }), "manual");
  const s2 = await repo.createOrder(input("cp-s2", 1, "t-free", { couponCode: "T-ENVIO" }), "manual");
  assert.ok(s1.ok && s2.ok && s1.order.shipping_cents === 0 && s1.order.total_cents === 6500);

  // Cotización sin teléfono: no revisa "ya lo usaste" pero sí el tope.
  const q = await repo.quote([{ productId: "t-free", quantity: 1 }], "t-zone", "T-DIEZ");
  assert.ok(q.ok && q.couponError?.reason === "exhausted");
  const nf = await repo.quote([{ productId: "t-free", quantity: 1 }], "t-zone", "T-NOEXISTE");
  assert.ok(nf.ok && nf.couponError?.reason === "not_found");
});

test("panel: cupones (alta, duplicado, pausa con bitácora) y zona de recogida", { skip }, async () => {
  const admin = await import("../lib/catalog/admin.ts");
  await sql`update orders set coupon_code = null where coupon_code = 'T-PANEL'`;
  await sql`delete from coupons where code = 'T-PANEL'`;
  await sql`delete from delivery_zones where id = 't-new-pickup'`;
  const base = {
    code: "T-PANEL",
    description: null,
    kind: "fixed" as const,
    value: 5000,
    minSubtotalCents: 30000,
    maxUses: 10,
    oncePerCustomer: true,
    startsAt: null,
    endsAt: null,
    active: true,
  };
  const c = await admin.createCoupon(base);
  assert.ok(c && c.uses === 0 && c.paid_orders === 0);
  assert.equal(await admin.createCoupon(base), null);
  const paused = await admin.updateCoupon("T-PANEL", { active: false }, "Fin de la promo");
  assert.equal(paused?.active, false);
  assert.equal(await admin.updateCoupon("T-NADA", { active: false }), null);
  const log = await sql<{ changes: Record<string, unknown>; note: string }[]>`
    select changes, note from admin_audit where entity = 'coupon' and entity_id = 'T-PANEL' order by id desc limit 1`;
  assert.deepEqual(log[0].changes.active, { from: true, to: false });
  assert.equal(log[0].note, "Fin de la promo");
  // Pausado: no aplica en la cotización.
  const q = await repo.quote([{ productId: "t-free", quantity: 5 }], "t-zone", "T-PANEL");
  assert.ok(q.ok && q.couponError?.reason === "inactive");

  const z = await admin.createZone({ id: "t-new-pickup", name: "Punto nuevo", kind: "pickup", shippingCents: 9999 });
  assert.ok(z && z.kind === "pickup" && z.shipping_cents === 0 && z.active === false);
  const upd = await admin.updateZone("t-new-pickup", { details: "Av. 16 de Septiembre · 12 a 20 h", active: true });
  assert.equal(upd?.details, "Av. 16 de Septiembre · 12 a 20 h");
  const free = await admin.updateZone("t-zone", { freeShippingFromCents: 60000 });
  assert.equal(free?.free_shipping_from_cents, 60000);
  const q2 = await repo.quote([{ productId: "t-six", quantity: 2 }], "t-zone", null);
  assert.ok(q2.ok && q2.shippingCents === 0);
  await admin.updateZone("t-zone", { freeShippingFromCents: null });
  await sql`delete from delivery_zones where id = 't-new-pickup'`;
});

test("inventario por pieza: botella, six y surtido comparten existencias; cambiar la receta no descuadra", { skip }, async () => {
  const admin = await import("../lib/catalog/admin.ts");
  await sql`update orders set status = 'cancelled', inventory_state = 'released' where status = 'pending'`;
  await sql`delete from product_components where product_id in ('t-uno', 't-six-b', 't-mix')`;
  await sql`delete from inventory_items where id in ('t-botella', 't-ipa')`;
  await sql`insert into products (id, slug, name, style, short_description, price_cents, status, units_per_pack)
            values ('t-uno', 't-uno', 'Botella de prueba', 'Stout', '', 6500, 'available', 1),
                   ('t-six-b', 't-six-b', 'Six de botellas', 'Stout', '', 35000, 'available', 6),
                   ('t-mix', 't-mix', 'Surtido 2+2', 'Varios', '', 25000, 'available', 4)
            on conflict (id) do nothing`;
  const bot = await admin.createItem({ id: "t-botella", name: "Botella prueba", unit: "botella", stock: 10 });
  assert.ok(bot && bot.stock === 10);
  assert.equal(await admin.createItem({ id: "t-botella", name: "Otra", unit: "botella", stock: 1 }), null);
  await admin.createItem({ id: "t-ipa", name: "IPA prueba", unit: "botella", stock: null });
  assert.ok((await admin.updateProduct("t-uno", { components: [{ itemId: "t-botella", quantity: 1 }] })).ok);
  assert.ok((await admin.updateProduct("t-six-b", { components: [{ itemId: "t-botella", quantity: 6 }] })).ok);
  const mix = await admin.updateProduct("t-mix", {
    components: [
      { itemId: "t-botella", quantity: 2 },
      { itemId: "t-ipa", quantity: 2 },
    ],
  });
  assert.ok(mix.ok && mix.product.available === 5); // 10 botellas / 2; la IPA no lleva control
  assert.deepEqual(await admin.updateProduct("t-mix", { components: [{ itemId: "t-nada", quantity: 1 }] }), {
    ok: false,
    reason: "unknown_item",
    itemId: "t-nada",
  });

  // Six + 4 sueltas = 10 botellas: entra justo. Una más ya no.
  const lines = (six: number, uno: number) => [
    { productId: "t-six-b", quantity: six },
    { productId: "t-uno", quantity: uno },
  ];
  const q = await repo.quote(lines(1, 5), "t-zone");
  assert.ok(!q.ok && q.errors.some((e) => e.code === "out_of_stock"));
  const a = await repo.createOrder({ ...input("mix-a", 1), lines: lines(1, 4) }, "mercadopago");
  assert.ok(a.ok);
  assert.deepEqual(await stock("t-botella"), { stock: 10, reserved: 10 });
  const b = await repo.createOrder({ ...input("mix-b", 1), lines: [{ productId: "t-mix", quantity: 1 }] }, "mercadopago");
  assert.ok(!b.ok && b.errors[0].code === "out_of_stock");

  // Se cambia la receta del six con el pedido abierto: al vencer suelta exactamente lo que apartó.
  await admin.updateProduct("t-six-b", { components: [{ itemId: "t-botella", quantity: 4 }] });
  await repo.transitionOrder(a.ok ? a.order.id : "", "expired", "cron");
  assert.deepEqual(await stock("t-botella"), { stock: 10, reserved: 0 });

  // Surtido pagado: descuenta 2 botellas; la IPA sin control solo cuenta apartado mientras se paga.
  const c = await repo.createOrder({ ...input("mix-c", 1), lines: [{ productId: "t-mix", quantity: 2 }] }, "mercadopago");
  assert.ok(c.ok);
  assert.deepEqual(await stock("t-ipa"), { stock: null, reserved: 4 });
  await repo.transitionOrder(c.ok ? c.order.id : "", "paid", "admin");
  assert.deepEqual(await stock("t-botella"), { stock: 6, reserved: 0 });
  assert.deepEqual(await stock("t-ipa"), { stock: null, reserved: 0 });
  const items = (await admin.listAdminCatalog()).items;
  assert.equal(items.find((i) => i.id === "t-botella")?.sold_30d, 4);

  // Reembolso: regresan las 4 botellas.
  await repo.transitionOrder(c.ok ? c.order.id : "", "refunded", "admin");
  assert.deepEqual(await stock("t-botella"), { stock: 10, reserved: 0 });
});

test("abuso: máximo de pedidos esperando pago por cliente y por teléfono", { skip }, async () => {
  const opened = [];
  for (let i = 0; i < 3; i++) {
    const r = await repo.createOrder(input(`abuse-${i}`, 1, "t-free", { clientHash: "hash-abuso" }), "mercadopago");
    assert.equal(r.ok, true);
    opened.push(r);
  }
  const blocked = await repo.createOrder(input("abuse-3", 1, "t-free", { clientHash: "hash-abuso" }), "mercadopago");
  assert.equal(blocked.ok, false);
  assert.deepEqual(!blocked.ok && blocked.errors, [{ code: "too_many_open" }]);
  // Otro cliente no se ve afectado
  assert.equal((await repo.createOrder(input("abuse-other", 1, "t-free", { clientHash: "otro" }), "mercadopago")).ok, true);

  // Por teléfono, aunque cambie la IP
  const phone = "526569999999";
  for (let i = 0; i < 3; i++) {
    assert.equal((await repo.createOrder(input(`ph-${i}`, 1, "t-free", { phone, clientHash: `ip-${i}` }), "manual")).ok, true);
  }
  const byPhone = await repo.createOrder(input("ph-3", 1, "t-free", { phone, clientHash: "ip-9" }), "manual");
  assert.equal(byPhone.ok, false);

  // Al pagar o cancelar uno, se libera el lugar
  const first = opened[0];
  assert.ok(first.ok);
  await sql`update orders set status = 'cancelled' where id = ${first.order.id}`;
  assert.equal((await repo.createOrder(input("abuse-4", 1, "t-free", { clientHash: "hash-abuso" }), "mercadopago")).ok, true);

  // Un id que no es uuid no truena
  assert.equal(await repo.setNeedsReview("no-es-uuid", true), false);
});

test("cervezas: alta, presentación heredada, ocultar o próximamente bloquea la venta, bitácora", { skip }, async () => {
  const admin = await import("../lib/catalog/admin.ts");
  const created = await admin.createBeer({
    id: "t-beer",
    slug: "t-beer",
    name: "Cerveza Prueba",
    style: "Porter",
    line: "Prueba",
    flavor: "Original",
    specs: { abv: 5.5, ibu: 20, srm: 25, volumeMl: 355 },
    notes: [{ id: "humo", title: "Humo", body: "" }],
    status: "available",
  });
  assert.equal(created.ok, true);
  assert.deepEqual(await admin.createBeer({ id: "t-beer", slug: "t-otra", name: "x" }), { ok: false, reason: "duplicate" });
  assert.deepEqual(await admin.createBeer({ id: "t-otra", slug: "t-beer", name: "x" }), { ok: false, reason: "slug_taken" });

  await sql`insert into inventory_items (id, name, stock) values ('t-beer-355', 'Prueba 355', 40) on conflict (id) do update set stock = 40, reserved = 0`;
  const p = await admin.createProduct({
    id: "t-beer-4",
    beerId: "t-beer",
    unitsPerPack: 4,
    presentation: "Four pack",
    priceCents: 26000,
    status: "available",
    components: [{ itemId: "t-beer-355", quantity: 4 }],
  });
  assert.ok(p.ok);
  assert.equal(p.ok && p.product.name, "Cerveza Prueba · Four pack");
  assert.equal(p.ok && p.product.available, 10);
  // Sin control de stock = sin límite (null), no agotado
  await sql`update inventory_items set stock = null where id = 't-beer-355'`;
  const untracked = (await admin.listAdminCatalog()).products.find((x) => x.id === "t-beer-4");
  assert.equal(untracked?.available, null);
  await sql`update inventory_items set stock = 40 where id = 't-beer-355'`;
  assert.equal((await admin.createProduct({ id: "t-beer-4", beerId: "t-beer", unitsPerPack: 1 })).ok, false);
  assert.deepEqual(await admin.createProduct({ id: "t-x", beerId: "t-nada", unitsPerPack: 1 }), { ok: false, reason: "unknown_beer" });
  assert.deepEqual(await admin.createProduct({ id: "t-y", beerId: "t-beer", unitsPerPack: 1, components: [{ itemId: "t-nada", quantity: 1 }] }), {
    ok: false,
    reason: "unknown_item",
    itemId: "t-nada",
  });

  // Se vende; la ficha y el estilo vienen de la cerveza
  const [row] = await sql<{ style: string }[]>`select style from products where id = 't-beer-4'`;
  assert.equal(row.style, "", "la presentación no copia: hereda en vivo");
  const buy = await repo.createOrder(input("beer-1", 1, "t-beer-4"), "manual");
  assert.equal(buy.ok, true);

  // Próximamente: deja de venderse aunque la presentación diga "available"
  const soon = await admin.updateBeer("t-beer", { status: "coming-soon", note: "receta en ajuste" });
  assert.ok(soon.ok && soon.changed);
  const blocked = await repo.createOrder(input("beer-2", 1, "t-beer-4"), "manual");
  assert.equal(blocked.ok, false);
  assert.equal(!blocked.ok && blocked.errors[0].code, "unavailable");
  await admin.updateBeer("t-beer", { status: "hidden" });
  assert.equal((await repo.createOrder(input("beer-3", 1, "t-beer-4"), "manual")).ok, false);

  // Sin cambios reales no deja rastro; slug ocupado se rechaza
  await admin.updateBeer("t-beer", { status: "available" });
  const same = await admin.updateBeer("t-beer", { name: "Cerveza Prueba", notes: [{ id: "humo", title: "Humo", body: "" }] });
  assert.ok(same.ok && !same.changed);
  await sql`insert into beers (id, slug, name) values ('t-dos', 't-dos', 'Dos') on conflict do nothing`;
  assert.deepEqual(await admin.updateBeer("t-beer", { slug: "t-dos" }), { ok: false, reason: "slug_taken" });
  assert.deepEqual(await admin.updateBeer("t-nada", { name: "x" }), { ok: false, reason: "not_found" });

  // Mover una presentación a otra cerveza y destacarla
  const moved = await admin.updateProduct("t-beer-4", { beerId: "t-dos", featured: true, presentation: null });
  assert.ok(moved.ok && moved.changed);
  assert.equal(moved.ok && moved.product.beer_id, "t-dos");
  assert.deepEqual(await admin.updateProduct("t-beer-4", { beerId: "t-nada" }), { ok: false, reason: "unknown_beer" });

  const log = await sql<{ entity: string; entity_id: string }[]>`select entity, entity_id from admin_audit where entity_id like 't-beer%' or entity_id = 't-dos'`;
  assert.ok(log.some((l) => l.entity === "beer" && l.entity_id === "t-beer"));
  assert.ok(log.some((l) => l.entity === "product" && l.entity_id === "t-beer-4"));
});

test("alertas de inventario: avisa una vez al bajar y al agotarse, se reinicia al reponer; umbral propio", { skip }, async () => {
  const alerts = await import("../lib/inventory/alerts.ts");
  const admin = await import("../lib/catalog/admin.ts");
  const mine = async () => (await alerts.syncStockAlerts()).filter((a) => a.id === "t-alert");
  await sql`insert into inventory_items (id, name, unit, stock, low_stock_at) values ('t-alert', 'Botella alerta', 'botella', 20, 5)`;
  await sql`insert into products (id, slug, name, style, short_description, price_cents, status)
            values ('t-alert-1', 't-alert-1', 'Botella alerta', 'Stout', '', 6500, 'available')`;
  await sql`insert into product_components (product_id, item_id, quantity) values ('t-alert-1', 't-alert', 1)`;

  assert.deepEqual(await mine(), []);
  await sql`update inventory_items set stock = 5 where id = 't-alert'`;
  const low = await mine();
  assert.equal(low.length, 1);
  assert.equal(low[0].level, "low");
  assert.equal(low[0].free, 5);
  assert.deepEqual(low[0].products, ["Botella alerta"]);
  // Simultáneas: el mismo cambio se reporta una sola vez.
  const [a, b] = await Promise.all([mine(), mine()]);
  assert.equal(a.length + b.length, 0);

  // Lo apartado cuenta: con todo apartado ya está agotado.
  await sql`update inventory_items set reserved = 5 where id = 't-alert'`;
  const out = await mine();
  assert.equal(out[0]?.level, "out");
  assert.equal(out[0]?.previous, "low");
  await sql`update inventory_items set reserved = 0 where id = 't-alert'`;
  assert.deepEqual(await mine(), [], "mejorar de agotado a bajo no avisa");

  // Reponer (sumando) lo deja bien; volver a bajar avisa de nuevo.
  const added = await admin.updateItem("t-alert", { addStock: 30, note: "lote" });
  assert.ok(added.ok && added.changed);
  assert.equal(added.ok && added.item.stock, 35);
  assert.deepEqual(await mine(), []);
  assert.equal((await sql`select alert_level from inventory_items where id = 't-alert'`)[0].alert_level, null);
  const raised = await admin.updateItem("t-alert", { lowStockAt: 40 });
  assert.ok(raised.ok && raised.changed && raised.item.low_stock_at === 40);
  assert.equal((await mine())[0]?.level, "low");

  // Sumar sobre una pieza sin control la empieza a controlar; pasar el apartado se rechaza.
  await sql`update inventory_items set stock = null, alert_level = null where id = 't-alert'`;
  const fresh = await admin.updateItem("t-alert", { addStock: 12 });
  assert.equal(fresh.ok && fresh.item.stock, 12);

  const log = await sql<{ changes: Record<string, unknown> }[]>`select changes from admin_audit where entity = 'inventory' and entity_id = 't-alert'`;
  assert.ok(log.some((l) => "low_stock_at" in l.changes));
});

test("pausa de tienda: bloquea cotizar y crear pedidos, queda en bitácora y se reabre", { skip }, async () => {
  const settings = await import("../lib/settings.ts");
  await sql`delete from settings where key = 'store'`;
  assert.deepEqual(await settings.readStoreStatus(), { paused: false, message: null });

  const paused = await settings.setStoreStatus({ paused: true, message: "Volvemos el lunes" }, "vacaciones");
  assert.equal(paused.changed, true);
  assert.equal((await settings.setStoreStatus({ paused: true, message: "Volvemos el lunes" })).changed, false);

  const q = await repo.quote([{ productId: "t-free", quantity: 1 }], "t-zone");
  assert.equal(q.ok, false);
  assert.deepEqual(!q.ok && q.errors[0], { code: "store_paused", message: "Volvemos el lunes" });
  const c = await repo.createOrder(input("pause-1", 1, "t-free"), "manual");
  assert.equal(!c.ok && c.errors[0].code, "store_paused");

  await settings.setStoreStatus({ paused: false, message: null });
  assert.equal((await repo.createOrder(input("pause-2", 1, "t-free"), "manual")).ok, true);
  const log = await sql`select note from admin_audit where entity = 'settings' and entity_id = 'store' order by id`;
  assert.ok(log.length >= 2 && log.some((l) => l.note === "vacaciones"));
});

test("resumen del dueño: ventas, pendientes e inventario ordenado por urgencia", { skip }, async () => {
  const { ownerOverview } = await import("../lib/inventory/overview.ts");
  const o = await ownerOverview();
  assert.equal(typeof o.sales.today.totalCents, "number");
  assert.ok(o.sales.month.count >= o.sales.week.count && o.sales.week.count >= o.sales.today.count);
  assert.equal(o.store.paused, false);
  const levels = o.stock.map((s) => s.level);
  const rank = (l: string | null) => ({ out: 0, low: 1, ok: 2 })[l as "ok"] ?? 3;
  assert.deepEqual(levels, [...levels].sort((a, b) => rank(a) - rank(b)));
  const row = o.stock.find((s) => s.id === "t-alert");
  assert.ok(row && row.products.some((p) => p.id === "t-alert-1"));
});

test("arma tu six y volumen: aparta por botella elegida, guarda la mezcla, volumen entre mezclas; el panel valida", { skip }, async () => {
  const admin = await import("../lib/catalog/admin.ts");
  await sql`insert into inventory_items (id, name, stock) values ('t-mez', 'Mezquite 355', 20), ('t-cafe', 'Café 355', 4)`;
  await sql`insert into products (id, slug, name, style, short_description, price_cents, status, units_per_pack)
            values ('t-arma', 't-arma', 'Arma tu six', 'Stout', '', 36000, 'available', 1)`;
  const set = await admin.updateProduct("t-arma", {
    mixSize: 6,
    priceTiers: [{ minQty: 2, priceCents: 34000 }],
    mixOptions: [
      { itemId: "t-mez", label: "Mezquite", beerId: null },
      { itemId: "t-cafe", label: "Café", beerId: null },
    ],
  });
  assert.ok(set.ok && set.changed);
  assert.equal(set.ok && set.product.units_per_pack, 6, "el tamaño del paquete fija las botellas por unidad");
  assert.equal(set.ok && set.product.mix_options.length, 2);

  const lines: import("../lib/cart/types.ts").CartLine[] = [
    { productId: "t-arma", quantity: 1, mix: { "t-mez": 6 } },
    { productId: "t-arma", quantity: 1, mix: { "t-cafe": 3, "t-mez": 3 } },
  ];
  const order = await repo.createOrder({ ...input("mix-1", 1, "t-arma"), lines }, "manual");
  assert.ok(order.ok, JSON.stringify(!order.ok && order.errors));
  if (!order.ok) return;
  assert.equal(order.order.subtotal_cents, 2 * 34000);
  const items = await sql<{ line_no: number; product_name: string; unit_price_cents: number; list_price_cents: number; mix: unknown }[]>`
    select line_no, product_name, unit_price_cents, list_price_cents, mix from order_items where order_id = ${order.order.id} order by line_no`;
  assert.deepEqual(items.map((i) => i.line_no), [1, 2]);
  assert.equal(items[1].product_name, "Arma tu six (3 Café + 3 Mezquite)");
  assert.deepEqual(items[1].mix, { "t-cafe": 3, "t-mez": 3 });
  assert.equal(items[0].list_price_cents, 36000);
  assert.deepEqual(await stock("t-mez"), { stock: 20, reserved: 9 });
  assert.deepEqual(await stock("t-cafe"), { stock: 4, reserved: 3 });

  // Solo queda 1 café libre: otra mezcla con 3 cafés ya no entra.
  const short = await repo.createOrder({ ...input("mix-2", 1, "t-arma"), lines: [{ productId: "t-arma", quantity: 1, mix: { "t-cafe": 3, "t-mez": 3 } }] }, "manual");
  assert.equal(!short.ok && short.errors[0].code, "out_of_stock");
  // Mezcla con una cerveza que no está en el paquete: se rechaza.
  const odd = await repo.createOrder({ ...input("mix-3", 1, "t-arma"), lines: [{ productId: "t-arma", quantity: 1, mix: { "t-six": 6 } }] }, "manual");
  assert.equal(!odd.ok && odd.errors[0].code, "mix_invalid");

  // Cancelar suelta exactamente lo apartado por botella.
  await repo.transitionOrder(order.order.id, "cancelled", "admin", "prueba");
  assert.deepEqual(await stock("t-cafe"), { stock: 4, reserved: 0 });

  // Panel: escalón más caro que el precio y receta fija en un armable se rechazan sin guardar nada a medias.
  const bad = await admin.updateProduct("t-arma", { priceCents: 33000, name: "No debe guardarse" });
  assert.deepEqual(bad, { ok: false, reason: "bad_tiers" });
  const [still] = await sql`select price_cents, name from products where id = 't-arma'`;
  assert.deepEqual({ ...still }, { price_cents: 36000, name: "Arma tu six" });
  assert.deepEqual(await admin.updateProduct("t-arma", { components: [{ itemId: "t-mez", quantity: 6 }] }), { ok: false, reason: "mix_has_recipe" });
  assert.deepEqual(
    await admin.updateProduct("t-arma", { mixOptions: [{ itemId: "t-nada", label: "X", beerId: null }] }),
    { ok: false, reason: "unknown_item", itemId: "t-nada" },
  );
});

test("reseñas: solo pedidos entregados, una por pedido, moderación con bitácora y publicadas sin datos del pedido", { skip }, async () => {
  const reviews = await import("../lib/reviews/repo.ts");
  const created = await repo.createOrder(input("review-1", 1, "t-free"), "manual");
  assert.ok(created.ok);
  if (!created.ok) return;
  const { id, public_token: token } = created.order;
  const body = { rating: 5 as const, body: "Sabrosa, llegó bien fría.", authorName: "Ana R.", city: "Ciudad Juárez", productId: "t-free" };

  assert.deepEqual(await reviews.submitReview(token, body), { ok: false, reason: "not_delivered" });
  assert.deepEqual(await reviews.submitReview("x".repeat(30), body), { ok: false, reason: "not_found" });
  for (const to of ["paid", "preparing", "shipped", "delivered"] as const) await repo.transitionOrder(id, to, "admin", null);

  const sent = await reviews.submitReview(token, { ...body, productId: "no-esta-en-el-pedido" });
  assert.ok(sent.ok);
  if (!sent.ok) return;
  assert.equal(sent.orderNumber, id.replace(/-/g, "").slice(0, 6).toUpperCase());
  assert.deepEqual(await reviews.submitReview(token, body), { ok: false, reason: "already_reviewed" });
  assert.deepEqual(await reviews.reviewOfOrder(id), { status: "pending", rating: 5 });

  // Por aprobar no se publica; el producto que no venía en el pedido cae al del pedido.
  assert.equal((await reviews.queryPublishedReviews()).some((r) => r.id === sent.id), false);
  const pending = await reviews.listReviews("pending");
  assert.equal(pending.find((r) => r.id === sent.id)?.product_id, "t-free");

  assert.deepEqual(await reviews.moderateReview(sent.id, "published", "se ve bien"), { ok: true, changed: true });
  assert.deepEqual(await reviews.moderateReview(sent.id, "published", null), { ok: true, changed: false });
  const pub = (await reviews.queryPublishedReviews()).find((r) => r.id === sent.id);
  assert.deepEqual(
    pub && { name: pub.authorName, verified: pub.verifiedPurchase, city: pub.city, keys: Object.keys(pub).sort() },
    {
      name: "Ana R.",
      verified: true,
      city: "Ciudad Juárez",
      keys: ["authorName", "body", "city", "createdAt", "id", "productId", "rating", "source", "verifiedPurchase"],
    },
  );
  assert.deepEqual(await reviews.moderateReview("no-es-uuid", "rejected", null), { ok: false, reason: "not_found" });
  const log = await sql`select note from admin_audit where entity = 'review' and entity_id = ${sent.id}`;
  assert.equal(log.length, 1);
  assert.ok((await reviews.reviewCounts()).published >= 1);
});

test("reseña abierta: sin pedido no es verificada, y su foto solo es pública al publicarla", { skip }, async () => {
  const reviews = await import("../lib/reviews/repo.ts");
  const photo = { data: new Uint8Array([0xff, 0xd8, 1, 2, 3]), width: 800, height: 600 };
  const sent = await reviews.submitOpenReview({
    rating: 4, body: "La probé en Los Suggars.", authorName: "Luz P.", city: null, productId: null,
    beerId: "no-existe", instagram: "luz.p", photo, avatar: null,
  });
  assert.ok(sent.ok);
  if (!sent.ok) return;
  const row = (await reviews.listReviews("pending")).find((r) => r.id === sent.id)!;
  assert.deepEqual([row.order_number, row.beer_name, row.has_photo, row.has_avatar], [null, null, true, false]);
  assert.equal(await reviews.reviewPhoto(sent.id, "photo", true), null, "por aprobar: no es pública");
  assert.deepEqual(new Uint8Array((await reviews.reviewPhoto(sent.id, "photo", false))!), photo.data);

  await reviews.moderateReview(sent.id, "published", null);
  assert.ok(await reviews.reviewPhoto(sent.id, "photo", true));
  const pub = (await reviews.queryPublishedReviews()).find((r) => r.id === sent.id)!;
  assert.equal(pub.verifiedPurchase, false);
  assert.equal(pub.instagram, "luz.p");
  assert.deepEqual(pub.photo, { src: `/api/reviews/${sent.id}/photo`, width: 800, height: 600 });

  assert.deepEqual(await reviews.deleteReview(sent.id), { ok: false, reason: "not_hidden" });
  await reviews.moderateReview(sent.id, "rejected", null);
  assert.deepEqual(await reviews.deleteReview(sent.id), { ok: true });
  assert.equal(await reviews.reviewPhoto(sent.id, "photo", false), null);
});

test("reporte semanal: semana anterior completa en hora de Juárez, contra la previa, clientes nuevos y que repiten", { skip }, async () => {
  const { weeklyReport } = await import("../lib/reports/weekly.ts");
  const mk = async (key: string, phone: string, paidAt: string) => {
    const r = await repo.createOrder(input(key, 1, "t-free", { phone }), "manual");
    assert.ok(r.ok);
    if (!r.ok) return;
    await sql`update orders set status = 'paid', paid_at = ${paidAt}, inventory_state = 'committed' where id = ${r.order.id}`;
  };
  // Semana reportada: lunes 23 a domingo 29 de nov (Juárez). El domingo 29 a las 23:30 local ya es lunes en UTC.
  await mk("wk-1", "526560000001", "2026-11-18T19:00:00Z"); // semana previa (cliente que luego repite)
  await mk("wk-2", "526560000001", "2026-11-25T19:00:00Z");
  await mk("wk-3", "526560000002", "2026-11-30T06:30:00Z"); // domingo 29, 23:30 en Juárez
  await mk("wk-4", "526560000003", "2026-11-30T08:00:00Z"); // lunes 30 en Juárez: ya es otra semana
  const r = await weeklyReport(new Date("2026-12-01T18:00:00Z"));
  assert.equal(r.weekStart, "2026-11-23");
  assert.equal(r.sales.count, 2);
  assert.equal(r.previous.count, 1);
  assert.deepEqual(r.customers, { new: 1, returning: 1 });
  assert.equal(r.sales.avgCents, Math.round(r.sales.totalCents / 2));
  assert.ok(r.top.some((t) => t.name === "Sin inventario"));
});
