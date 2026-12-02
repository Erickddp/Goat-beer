import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, parseCheckoutBody, parseLines, MAX_LINE_QTY } from "../lib/orders/validate.ts";
import { quoteOrder, quoteErrorMessage, type DeliveryZone, type PricedProduct } from "../lib/orders/pricing.ts";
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
const zone: DeliveryZone = { id: "cd-juarez", name: "Ciudad Juárez", shippingCents: 5000, minOrderCents: 30000, active: true };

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
