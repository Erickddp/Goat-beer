import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCouponInput, parseCouponPatch, parseProductPatch, parseZonePatch, pesosToCents } from "../lib/catalog/admin-validate.ts";

test("pesos a centavos: formatos comunes y vacío = por confirmar", () => {
  assert.equal(pesosToCents("$65"), 6500);
  assert.equal(pesosToCents("1,250.5"), 125050);
  assert.equal(pesosToCents(" 350.00 "), 35000);
  assert.equal(pesosToCents(""), null);
  assert.equal(pesosToCents("abc"), undefined);
  assert.equal(pesosToCents("12.345"), undefined);
  assert.equal(pesosToCents("-5"), undefined);
});

test("producto: acepta precio, estado y stock válidos; null significa por confirmar / sin control", () => {
  assert.deepEqual(parseProductPatch({ priceCents: 6500, status: "available", stock: 40 }), {
    ok: true,
    value: { priceCents: 6500, status: "available", stock: 40 },
  });
  assert.deepEqual(parseProductPatch({ priceCents: null, stock: null }), { ok: true, value: { priceCents: null, stock: null } });
});

test("producto: rechaza decimales, negativos, montos absurdos, estados raros y cuerpos vacíos", () => {
  for (const bad of [
    { priceCents: 65.5 },
    { priceCents: -1 },
    { priceCents: 6_000_000 },
    { stock: -3 },
    { stock: 1.5 },
    { status: "sold-out" },
    {},
    null,
    "x",
  ]) {
    assert.equal(parseProductPatch(bad).ok, false, JSON.stringify(bad));
  }
});

test("zonas: id seguro al crear, nombre obligatorio, montos en centavos", () => {
  assert.equal(parseZonePatch({ id: "el-paso", name: "El Paso", shippingCents: 9000 }, true).ok, true);
  assert.equal(parseZonePatch({ id: "El Paso", name: "El Paso" }, true).ok, false);
  assert.equal(parseZonePatch({ id: "ok-id", name: "" }, true).ok, false);
  assert.equal(parseZonePatch({ shippingCents: 12.5 }).ok, false);
  assert.equal(parseZonePatch({}).ok, false);
  assert.deepEqual(parseZonePatch({ active: false, minOrderCents: null }), { ok: true, value: { active: false, minOrderCents: null } });
});

test("zona: tipo solo al crear, detalles y envío gratis", () => {
  const c = parseZonePatch({ id: "recoger-centro", name: "Centro", kind: "pickup", details: "  Av. 16 #1  " }, true);
  assert.ok(c.ok);
  assert.equal(c.value.kind, "pickup");
  assert.equal(c.value.details, "Av. 16 #1");
  assert.ok(!parseZonePatch({ id: "x-y", name: "Zona", kind: "dron" }, true).ok);
  const u = parseZonePatch({ kind: "pickup", freeShippingFromCents: 60000, details: "" });
  assert.ok(u.ok);
  assert.equal(u.value.kind, undefined);
  assert.equal(u.value.freeShippingFromCents, 60000);
  assert.equal(u.value.details, null);
  assert.ok(!parseZonePatch({ freeShippingFromCents: -1 }).ok);
});

test("cupón: alta válida y reglas", () => {
  const ok = parseCouponInput({ code: " cabra 10 ", kind: "percent", value: 10, maxUses: 50 });
  assert.ok(ok.ok);
  assert.equal(ok.value.code, "CABRA10");
  assert.equal(ok.value.oncePerCustomer, true);
  assert.equal(ok.value.minSubtotalCents, 0);
  assert.ok(!parseCouponInput({ code: "AB", kind: "percent", value: 10 }).ok);
  assert.ok(!parseCouponInput({ code: "CABRA", kind: "percent", value: 0 }).ok);
  assert.ok(!parseCouponInput({ code: "CABRA", kind: "percent", value: 101 }).ok);
  assert.ok(!parseCouponInput({ code: "CABRA", kind: "fixed", value: 0 }).ok);
  assert.ok(!parseCouponInput({ code: "CABRA", kind: "regalo", value: 1 }).ok);
  const fs = parseCouponInput({ code: "ENVIOGRATIS", kind: "free_shipping", value: 999 });
  assert.ok(fs.ok);
  assert.equal(fs.value.value, 0);
  assert.ok(!parseCouponInput({ code: "CABRA", kind: "fixed", value: 5000, startsAt: "2026-12-10", endsAt: "2026-12-01" }).ok);
  assert.ok(!parseCouponInput({ code: "CABRA", kind: "fixed", value: 5000, endsAt: "mañana" }).ok);
});

test("cupón: cambios permitidos", () => {
  assert.deepEqual(parseCouponPatch({ active: false }), { ok: true, value: { active: false } });
  assert.ok(!parseCouponPatch({ value: 50 }).ok);
  assert.ok(!parseCouponPatch({ maxUses: 0 }).ok);
  const e = parseCouponPatch({ endsAt: null, maxUses: null });
  assert.ok(e.ok);
  assert.equal(e.value.endsAt, null);
});
