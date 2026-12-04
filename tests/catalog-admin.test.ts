import { test } from "node:test";
import assert from "node:assert/strict";
import { parseProductPatch, parseZonePatch, pesosToCents } from "../lib/catalog/admin-validate.ts";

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
