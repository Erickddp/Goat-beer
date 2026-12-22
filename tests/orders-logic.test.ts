import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, parseCheckoutBody, parseLines, MAX_LINE_QTY } from "../lib/orders/validate.ts";
import {
  couponDiscount,
  normalizeCouponCode,
  quoteOrder,
  stockNeeds,
  unitsAvailable,
  quoteErrorMessage,
  type DeliveryZone,
  type PricedProduct,
} from "../lib/orders/pricing.ts";
import { canTransition, inventoryEffect, nextInventoryState } from "../lib/orders/status.ts";
import { buildManifest, signManifest, verifyMpSignature } from "../lib/payments/mp-signature.ts";

// ------------------------------------------------------------------ validación

const goodBody = {
  lines: [{ productId: "six", quantity: 2 }],
  locale: "es",
  customer: { name: "  Ana   Pérez ", phone: "656 123 4567", email: "ANA@correo.mx" },
  delivery: { zoneId: "cd-juarez", street: "Av. Juárez 123", neighborhood: "Centro", postalCode: "32000" },
  ageConfirmed: true,
  termsAccepted: true,
  idempotencyKey: "4b9c6f0e-1111-4222-8333-944455556666",
};

test("teléfonos: 10 dígitos → México; 521 viejo; EE. UU.; basura", () => {
  assert.equal(normalizePhone("(656) 123-4567"), "526561234567");
  assert.equal(normalizePhone("+52 1 656 123 4567"), "526561234567");
  assert.equal(normalizePhone("+1 915 555 0100"), "19155550100");
  assert.equal(normalizePhone("12345"), null);
  assert.equal(normalizePhone(5551234567), null);
});

test("líneas: junta repetidas, descarta inválidas y acota cantidad", () => {
  const l = parseLines([
    { productId: "a", quantity: 30 },
    { productId: "a", quantity: 30 },
    { productId: "b", quantity: 1.5 },
    { productId: "c", quantity: -1 },
    { productId: 7, quantity: 1 },
    null,
  ]);
  assert.deepEqual(l, [{ productId: "a", quantity: MAX_LINE_QTY }]);
});

test("cuerpo sin cliente = solo validar carrito (modal de la preview)", () => {
  const r = parseCheckoutBody({ lines: [{ productId: "x", quantity: 1 }], locale: "es" });
  assert.equal(r.kind, "cart-only");
});

test("cuerpo completo se limpia y normaliza", () => {
  const r = parseCheckoutBody(goodBody);
  assert.equal(r.kind, "order");
  if (r.kind !== "order") return;
  assert.equal(r.input.customer.name, "Ana Pérez");
  assert.equal(r.input.customer.phone, "526561234567");
  assert.equal(r.input.customer.email, "ana@correo.mx");
  assert.equal(r.input.delivery.references, null);
  assert.equal(r.input.idempotencyKey, goodBody.idempotencyKey);
});

test("faltan casillas y datos → errores por campo", () => {
  const r = parseCheckoutBody({ ...goodBody, ageConfirmed: false, termsAccepted: "true", customer: { name: "A" }, delivery: { postalCode: "1234" } });
  assert.equal(r.kind, "invalid");
  if (r.kind !== "invalid") return;
  for (const k of ["ageConfirmed", "termsAccepted", "customer.name", "customer.phone", "delivery.zoneId", "delivery.street", "delivery.postalCode"]) {
    assert.ok(r.fieldErrors && k in r.fieldErrors, `falta error de ${k}`);
  }
});

test("carrito vacío o cuerpo raro → inválido", () => {
  assert.equal(parseCheckoutBody(null).kind, "invalid");
  assert.equal(parseCheckoutBody({ lines: [] }).kind, "invalid");
  assert.equal(parseCheckoutBody("hola").kind, "invalid");
});

// ------------------------------------------------------------------ cotización

const cat: PricedProduct[] = [
  { id: "one", name: "Botella", priceCents: 6500, status: "available", available: null },
  { id: "six", name: "Six", priceCents: 35000, status: "available", available: 3 },
  { id: "tbd", name: "Sin precio", priceCents: null, status: "available", available: null },
  { id: "soon", name: "Próximamente", priceCents: null, status: "coming-soon", available: null },
];
const zone: DeliveryZone = {
  id: "cd-juarez",
  name: "Ciudad Juárez",
  kind: "delivery",
  shippingCents: 5000,
  minOrderCents: 30000,
  freeShippingFromCents: null,
  active: true,
};
const pickup: DeliveryZone = { ...zone, id: "recoger", name: "Cervecería", kind: "pickup", shippingCents: null, minOrderCents: null };

test("total = subtotal + envío, con precios del servidor", () => {
  const q = quoteOrder([{ productId: "six", quantity: 2 }, { productId: "one", quantity: 1 }], cat, zone);
  assert.ok(q.ok);
  if (!q.ok) return;
  assert.equal(q.subtotalCents, 76500);
  assert.equal(q.shippingCents, 5000);
  assert.equal(q.totalCents, 81500);
});

test("stock insuficiente, sin precio, no disponible, zona y mínimo", () => {
  const codes = (lines: { productId: string; quantity: number }[], z: DeliveryZone | null = zone) => {
    const q = quoteOrder(lines, cat, z);
    return q.ok ? [] : q.errors.map((e) => e.code);
  };
  assert.deepEqual(codes([{ productId: "six", quantity: 4 }]), ["out_of_stock"]);
  assert.deepEqual(codes([{ productId: "tbd", quantity: 1 }]), ["price_pending"]);
  assert.deepEqual(codes([{ productId: "soon", quantity: 1 }]), ["unavailable"]);
  assert.deepEqual(codes([{ productId: "nope", quantity: 1 }]), ["unavailable"]);
  assert.deepEqual(codes([{ productId: "six", quantity: 1 }], null), ["zone_unavailable"]);
  assert.deepEqual(codes([{ productId: "six", quantity: 1 }], { ...zone, shippingCents: null }), ["shipping_pending"]);
  assert.deepEqual(codes([{ productId: "one", quantity: 1 }]), ["below_minimum"]);
});

test("mensajes de error legibles", () => {
  const q = quoteOrder([{ productId: "one", quantity: 1 }], cat, zone);
  assert.ok(!q.ok);
  if (q.ok) return;
  assert.match(quoteErrorMessage(q.errors), /mínimo es de \$300\.00/);
});

test("recoger: sin envío aunque la zona no tenga costo, y sin mínimo", () => {
  const q = quoteOrder([{ productId: "one", quantity: 1 }], cat, pickup);
  assert.ok(q.ok);
  if (!q.ok) return;
  assert.equal(q.shippingCents, 0);
  assert.equal(q.totalCents, 6500);
  assert.equal(q.freeShippingRemainingCents, null);
});

test("envío gratis desde un monto: cuánto falta y cuándo aplica", () => {
  const z = { ...zone, freeShippingFromCents: 70000 };
  const under = quoteOrder([{ productId: "six", quantity: 1 }], cat, z);
  assert.ok(under.ok && under.shippingCents === 5000 && under.freeShippingRemainingCents === 35000);
  const over = quoteOrder([{ productId: "six", quantity: 2 }], cat, z);
  assert.ok(over.ok && over.shippingCents === 0 && over.totalCents === 70000 && over.freeShippingRemainingCents === null);
});

test("cupones: porcentaje redondea hacia abajo, fijo no pasa del subtotal, envío gratis", () => {
  const lines = [{ productId: "six", quantity: 1 }];
  const pct = quoteOrder(lines, cat, zone, { code: "X", kind: "percent", value: 15, minSubtotalCents: 0 });
  assert.ok(pct.ok && pct.discountCents === 5250 && pct.totalCents === 35000 - 5250 + 5000);
  const odd = quoteOrder([{ productId: "one", quantity: 5 }], cat, zone, { code: "X", kind: "percent", value: 33, minSubtotalCents: 0 });
  assert.ok(odd.ok && odd.discountCents === 10725); // 32500 × 0.33 = 10725
  assert.equal(couponDiscount({ code: "X", kind: "percent", value: 33, minSubtotalCents: 0 }, 999), 329);
  const fixed = quoteOrder(lines, cat, zone, { code: "X", kind: "fixed", value: 99_999_999, minSubtotalCents: 0 });
  assert.ok(fixed.ok && fixed.discountCents === 35000 && fixed.totalCents === 5000);
  const ship = quoteOrder(lines, cat, zone, { code: "X", kind: "free_shipping", value: 0, minSubtotalCents: 0 });
  assert.ok(ship.ok && ship.discountCents === 0 && ship.shippingCents === 0 && ship.totalCents === 35000);
});

test("cupones: el descuento cuenta para el umbral de envío gratis; el mínimo de compra no", () => {
  const z = { ...zone, freeShippingFromCents: 70000 };
  const q = quoteOrder([{ productId: "six", quantity: 2 }], cat, z, { code: "X", kind: "fixed", value: 1000, minSubtotalCents: 0 });
  assert.ok(q.ok && q.shippingCents === 5000 && q.freeShippingRemainingCents === 1000);
  // Subtotal 35,000 ≥ mínimo 30,000 aunque el descuento lo deje abajo: se permite.
  const m = quoteOrder([{ productId: "six", quantity: 1 }], cat, zone, { code: "X", kind: "fixed", value: 10000, minSubtotalCents: 0 });
  assert.ok(m.ok);
});

test("cupones: rechazados no rompen la cotización y traen mensaje", () => {
  const lines = [{ productId: "six", quantity: 1 }];
  const min = quoteOrder(lines, cat, zone, { code: "X", kind: "percent", value: 10, minSubtotalCents: 50000 });
  assert.ok(min.ok && min.discountCents === 0 && min.couponError?.reason === "min_subtotal");
  assert.match(quoteErrorMessage([min.couponError!]), /desde \$500\.00/);
  const used = quoteOrder(lines, cat, zone, { rejected: "already_used" });
  assert.ok(used.ok && used.couponError?.reason === "already_used" && used.totalCents === 40000);
});

test("código de cupón: normaliza espacios y minúsculas; rechaza basura", () => {
  assert.equal(normalizeCouponCode(" goat 10 "), "GOAT10");
  assert.equal(normalizeCouponCode("frontera-2027"), "FRONTERA-2027");
  assert.equal(normalizeCouponCode("ab"), null);
  assert.equal(normalizeCouponCode("x'; drop table"), null);
  assert.equal(normalizeCouponCode(42), null);
});

test("checkout: al recoger no pide dirección; a domicilio sí", () => {
  const base = { lines: [{ productId: "six", quantity: 1 }], customer: { name: "Ana", phone: "6561234567" }, ageConfirmed: true, termsAccepted: true };
  const p = parseCheckoutBody({ ...base, delivery: { method: "pickup", zoneId: "recoger" } });
  assert.equal(p.kind, "order");
  if (p.kind === "order") assert.deepEqual([p.input.delivery.method, p.input.delivery.street], ["pickup", ""]);
  const d = parseCheckoutBody({ ...base, delivery: { zoneId: "cd-juarez" } });
  assert.equal(d.kind, "invalid");
  if (d.kind === "invalid") assert.ok(d.fieldErrors?.["delivery.street"] && d.fieldErrors?.["delivery.postalCode"]);
  const c = parseCheckoutBody({ ...base, delivery: { method: "pickup", zoneId: "r" }, couponCode: "!!" });
  assert.ok(c.kind === "invalid" && c.fieldErrors?.couponCode);
});

// ------------------------------------------------------------------ estados

test("transiciones permitidas y prohibidas", () => {
  assert.ok(canTransition("pending", "paid"));
  assert.ok(canTransition("expired", "paid"));
  assert.ok(canTransition("shipped", "delivered"));
  assert.ok(!canTransition("delivered", "pending"));
  assert.ok(!canTransition("cancelled", "paid"));
  assert.ok(!canTransition("pending", "shipped"));
});

test("efecto en inventario", () => {
  assert.equal(inventoryEffect("pending", "paid", "reserved"), "commit");
  assert.equal(inventoryEffect("expired", "paid", "released"), "commit-late");
  assert.equal(inventoryEffect("pending", "expired", "reserved"), "release");
  assert.equal(inventoryEffect("paid", "cancelled", "committed"), "restock");
  assert.equal(inventoryEffect("shipped", "refunded", "committed"), "none");
  assert.equal(nextInventoryState("commit", "reserved"), "committed");
  assert.equal(nextInventoryState("none", "committed"), "committed");
});

// ------------------------------------------------------------------ firma Mercado Pago

test("firma de webhook: válida, alterada, sin cabecera", () => {
  const secret = "secreto-de-prueba";
  const ts = "1704908010";
  const v1 = signManifest(buildManifest("123456", "req-abc", ts), secret);
  const ok = { xSignature: `ts=${ts},v1=${v1}`, xRequestId: "req-abc", dataId: "123456", secret };
  assert.ok(verifyMpSignature(ok));
  assert.ok(!verifyMpSignature({ ...ok, dataId: "999" }));
  assert.ok(!verifyMpSignature({ ...ok, secret: "otra" }));
  assert.ok(!verifyMpSignature({ ...ok, xSignature: null }));
  assert.ok(!verifyMpSignature({ ...ok, xSignature: `ts=${ts},v1=zz` }));
});

test("manifiesto: data.id alfanumérico va en minúsculas", () => {
  assert.equal(buildManifest("ABC123", "r", "1"), "id:abc123;request-id:r;ts:1;");
  assert.equal(buildManifest(null, null, "1"), "ts:1;");
});

test("inventario por pieza: líneas que comparten botella se cuentan juntas", () => {
  const components = new Map([
    ["uno", [{ itemId: "botella", quantity: 1 }]],
    ["six", [{ itemId: "botella", quantity: 6 }]],
    ["mix", [{ itemId: "botella", quantity: 2 }, { itemId: "ipa", quantity: 2 }]],
  ]);
  const free = new Map<string, number | null>([["botella", 10], ["ipa", null]]);
  const lines = [
    { productId: "six", quantity: 1 },
    { productId: "uno", quantity: 4 },
  ];
  assert.deepEqual([...stockNeeds(lines, components)], [["botella", 10]]);
  assert.equal(unitsAvailable(components.get("mix"), free), 5);
  assert.equal(unitsAvailable(components.get("mix"), new Map([["botella", null], ["ipa", null]])), null);
  assert.equal(unitsAvailable(undefined, free), null);
  assert.equal(unitsAvailable(components.get("six"), free, new Map([["botella", 5]])), 0);

  const catalog = ["uno", "six"].map((id) => ({ id, name: id, priceCents: 100, status: "available", available: 99 }));
  const zone = { id: "z", name: "Z", kind: "pickup" as const, shippingCents: 0, minOrderCents: null, freeShippingFromCents: null, active: true };
  assert.ok(quoteOrder(lines, catalog, zone, null, { components, free }).ok);
  const over = quoteOrder([lines[0], { productId: "uno", quantity: 5 }], catalog, zone, null, { components, free });
  assert.ok(!over.ok && over.errors.every((e) => e.code === "out_of_stock"));
});

test("pedido en línea con demasiadas piezas se manda a mayoreo; cupón sin pistas", async () => {
  const { MAX_ORDER_UNITS } = await import("../lib/orders/validate.ts");
  const { quoteErrorMessage } = await import("../lib/orders/pricing.ts");
  const lines = [
    { productId: "a", quantity: MAX_LINE_QTY },
    { productId: "b", quantity: MAX_ORDER_UNITS - MAX_LINE_QTY + 1 },
  ];
  const r = parseCheckoutBody({ ...goodBody, lines });
  assert.equal(r.kind, "invalid");
  assert.match(r.kind === "invalid" ? r.message : "", /Instagram/);
  // Sin distinguir si el código existe, está pausado o vencido
  const msgs = (["not_found", "inactive", "expired", "not_started"] as const).map((reason) =>
    quoteErrorMessage([{ code: "coupon_invalid", reason }]),
  );
  assert.equal(new Set(msgs).size, 1);
});

test("niveles de inventario: bajo, agotado, sin control; solo se avisa si empeora; días que alcanza", async () => {
  const { stockLevel, isWorse, daysLeft } = await import("../lib/inventory/levels.ts");
  assert.equal(stockLevel(null, 12), null);
  assert.equal(stockLevel(0, 12), "out");
  assert.equal(stockLevel(-2, 12), "out");
  assert.equal(stockLevel(12, 12), "low");
  assert.equal(stockLevel(13, 12), "ok");
  assert.equal(stockLevel(1, 0), "ok");
  assert.equal(isWorse(null, "low"), true);
  assert.equal(isWorse("low", "out"), true);
  assert.equal(isWorse("out", "low"), false);
  assert.equal(isWorse("low", null), false);
  assert.equal(isWorse("low", "low"), false);
  assert.equal(daysLeft(30, 0), null);
  assert.equal(daysLeft(30, 30), 30);
  assert.equal(daysLeft(10, 60), 5);
  assert.equal(daysLeft(0, 60), 0);
});

test("ajustes: pausa de tienda valida el cuerpo; sumar existencias y aviso por pieza", async () => {
  const { parseStorePatch, parseItemPatch } = await import("../lib/catalog/admin-validate.ts");
  assert.deepEqual(parseStorePatch({ paused: true, message: "  Volvemos el lunes " }), {
    ok: true,
    value: { paused: true, message: "Volvemos el lunes", note: null },
  });
  assert.deepEqual(parseStorePatch({ paused: false, message: "" }), { ok: true, value: { paused: false, message: null, note: null } });
  for (const bad of [{}, { paused: "sí" }, null]) assert.equal(parseStorePatch(bad).ok, false);
  assert.deepEqual(parseItemPatch({ addStock: 48 }), { ok: true, value: { addStock: 48 } });
  assert.deepEqual(parseItemPatch({ lowStockAt: null }), { ok: true, value: { lowStockAt: null } });
  assert.deepEqual(parseItemPatch({ lowStockAt: 24 }), { ok: true, value: { lowStockAt: 24 } });
  for (const bad of [{ addStock: 0 }, { addStock: 1.5 }, { addStock: 5, stock: 10 }, { lowStockAt: -1 }]) {
    assert.equal(parseItemPatch(bad).ok, false, JSON.stringify(bad));
  }
});

test("reseña: valida estrellas, texto, nombre autorizado y permiso; sin enlaces", async () => {
  const { parseReviewInput } = await import("../lib/reviews/validate.ts");
  const ok = parseReviewInput({ rating: 5, body: "  Sabrosa y bien fría,\n llegó rapidísimo. ", authorName: " Ana  R. ", city: "", consent: true, productId: "mezquite-stout-6" });
  assert.deepEqual(ok, {
    ok: true,
    value: { rating: 5, body: "Sabrosa y bien fría,\n llegó rapidísimo.", authorName: "Ana R.", city: null, productId: "mezquite-stout-6", beerId: null, instagram: null, photo: null, avatar: null },
  });
  const bad = parseReviewInput({ rating: 6, body: "corta", authorName: "x", consent: false });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(!bad.ok ? bad.errors : {}).sort(), ["authorName", "body", "consent", "rating"]);
  const spam = parseReviewInput({ rating: 5, body: "Compra seguidores en www.spam.com ya", authorName: "Ana", consent: true });
  assert.ok(!spam.ok && spam.errors.body);
  const mail = parseReviewInput({ rating: 5, body: "Muy buena cerveza, repito.", authorName: "ana@x.mx", consent: true });
  assert.ok(!mail.ok && mail.errors.authorName);
});

test("CSV: escapa comas y comillas, neutraliza fórmulas, BOM y hora local; medianoche de Juárez", async () => {
  const { csvCell, ordersCsv, localStamp, startOfDay, shiftDay } = await import("../lib/orders/csv.ts");
  assert.equal(csvCell('Ana "La Cabra", R.'), '"Ana ""La Cabra"", R."');
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell("+52 656"), "'+52 656");
  assert.equal(csvCell(-5), "-5");
  assert.equal(csvCell(null), "");
  const tz = "America/Ciudad_Juarez";
  assert.equal(localStamp(new Date("2026-12-05T01:30:00Z"), tz), "2026-12-04 18:30");
  assert.equal(startOfDay("2026-12-04", tz).toISOString(), "2026-12-04T07:00:00.000Z");
  assert.equal(startOfDay("2026-07-04", tz).toISOString(), "2026-07-04T06:00:00.000Z");
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
  const csv = ordersCsv(
    [
      {
        number: "79D70A", createdAt: new Date("2026-12-04T20:00:00Z"), paidAt: null, status: "paid", customerName: "Ana, R.",
        customerPhone: "526561234567", customerEmail: null, fulfillment: "pickup", zone: "Cervecería", neighborhood: "Centro",
        paymentProvider: "manual", paymentId: null, couponCode: null, subtotalCents: 70000, discountCents: 0, shippingCents: 0,
        totalCents: 70000, item: { name: "Six", quantity: 2, unitPriceCents: 35000, listPriceCents: 35000 },
      },
    ],
    tz,
  );
  assert.ok(csv.startsWith("﻿Pedido,Creado"));
  const row = csv.split("\r\n")[1];
  assert.equal(row, '79D70A,2026-12-04 13:00,,paid,"Ana, R.",526561234567,,Recoge,Cervecería,Centro,manual,,,Six,2,350.00,350.00,700.00,700.00,0.00,0.00,700.00');
});

test("mínimo de botellas: un six cuenta 6 y recoger no lleva mínimo", () => {
  const c: PricedProduct[] = [
    { id: "one", name: "Botella", priceCents: 6000, status: "available", available: null, unitsPerPack: 1 },
    { id: "six", name: "Six", priceCents: 36000, status: "available", available: null, unitsPerPack: 6 },
  ];
  const z: DeliveryZone = { ...zone, minOrderCents: null, minUnits: 12 };
  const short = quoteOrder([{ productId: "six", quantity: 1 }, { productId: "one", quantity: 5 }], c, z);
  assert.ok(!short.ok);
  if (!short.ok) {
    assert.deepEqual(short.errors, [{ code: "below_min_units", minUnits: 12, units: 11 }]);
    assert.match(quoteErrorMessage(short.errors), /12 botellas. Llevas 11/);
  }
  assert.ok(quoteOrder([{ productId: "six", quantity: 1 }, { productId: "one", quantity: 6 }], c, z).ok);
  assert.ok(quoteOrder([{ productId: "one", quantity: 1 }], c, { ...pickup, minUnits: null }).ok);
});
