import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseBeerInput,
  parseBeerPatch,
  parseCouponInput,
  parseCouponPatch,
  parseItemInput,
  parseItemPatch,
  parseProductInput,
  parseProductPatch,
  parseZonePatch,
  pesosToCents,
  slugify,
} from "../lib/catalog/admin-validate.ts";

test("pesos a centavos: formatos comunes y vacío = por confirmar", () => {
  assert.equal(pesosToCents("$65"), 6500);
  assert.equal(pesosToCents("1,250.5"), 125050);
  assert.equal(pesosToCents("1,250"), 125000);
  // Coma decimal: antes "80,50" se guardaba como $8,050.
  assert.equal(pesosToCents("80,50"), 8050);
  assert.equal(pesosToCents("80,5"), 8050);
  assert.equal(pesosToCents("1,25,0"), undefined);
  assert.equal(pesosToCents(" 350.00 "), 35000);
  assert.equal(pesosToCents(""), null);
  assert.equal(pesosToCents("abc"), undefined);
  assert.equal(pesosToCents("12.345"), undefined);
  assert.equal(pesosToCents("-5"), undefined);
});

test("producto: acepta precio, estado y receta; null = por confirmar, receta vacía = sin control", () => {
  assert.deepEqual(parseProductPatch({ priceCents: 6500, status: "available" }), {
    ok: true,
    value: { priceCents: 6500, status: "available" },
  });
  assert.deepEqual(parseProductPatch({ priceCents: null }), { ok: true, value: { priceCents: null } });
  assert.deepEqual(parseProductPatch({ components: [{ itemId: "mezquite-stout-355", quantity: 6 }] }), {
    ok: true,
    value: { components: [{ itemId: "mezquite-stout-355", quantity: 6 }] },
  });
  assert.deepEqual(parseProductPatch({ components: [] }), { ok: true, value: { components: [] } });
  for (const bad of [
    [{ itemId: "Mayúsculas", quantity: 1 }],
    [{ itemId: "botella", quantity: 0 }],
    [{ itemId: "botella", quantity: 1.5 }],
    [
      { itemId: "botella", quantity: 1 },
      { itemId: "botella", quantity: 2 },
    ],
    "botella",
  ]) {
    assert.equal(parseProductPatch({ components: bad }).ok, false, JSON.stringify(bad));
  }
});

test("pieza de inventario: existencias, nombre y alta", () => {
  assert.deepEqual(parseItemPatch({ stock: 40, note: " lote 3 " }), { ok: true, value: { stock: 40, note: "lote 3" } });
  assert.deepEqual(parseItemPatch({ stock: null }), { ok: true, value: { stock: null } });
  for (const bad of [{ stock: -3 }, { stock: 1.5 }, { name: "x" }, {}, null]) {
    assert.equal(parseItemPatch(bad).ok, false, JSON.stringify(bad));
  }
  assert.deepEqual(parseItemInput({ id: "ipa-frontera-355", name: "IPA Frontera 355 ml" }), {
    ok: true,
    value: { id: "ipa-frontera-355", name: "IPA Frontera 355 ml", unit: "botella", stock: null },
  });
  assert.equal(parseItemInput({ id: "IPA", name: "IPA" }).ok, false);
  assert.equal(parseItemInput({ id: "ipa", name: "IPA", stock: -1 }).ok, false);
});

test("producto: rechaza decimales, negativos, montos absurdos, estados raros y cuerpos vacíos", () => {
  for (const bad of [
    { priceCents: 65.5 },
    { priceCents: -1 },
    { priceCents: 6_000_000 },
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

test("validación de cervezas: id, notas, ficha e imagen segura", () => {
  const ok = parseBeerInput({
    id: "mezquite-cafe",
    name: "Mezquite Stout Café de olla",
    line: "Mezquite Stout",
    flavor: "Café de olla",
    specs: { abv: 6.55, ibu: 28, srm: 32, volumeMl: 355 },
    notes: [{ title: "Canela", body: "De la olla." }, { title: "Canela", body: "repetida" }],
    image: { src: "/media/cafe.png", alt: "Botella", width: 500, height: 1500 },
  });
  assert.ok(ok.ok);
  assert.equal(ok.ok && ok.value.slug, "mezquite-cafe");
  assert.equal(ok.ok && ok.value.status, "coming-soon", "nace próximamente");
  assert.equal(ok.ok && ok.value.specs?.abv, 6.6);
  assert.deepEqual(ok.ok && ok.value.notes?.map((n) => n.id), ["canela", "canela-2"]);

  assert.equal(parseBeerInput({ id: "X Mal", name: "x" }).ok, false);
  assert.equal(parseBeerInput({ id: "sin-nombre" }).ok, false);
  for (const src of ["javascript:alert(1)", "//evil.com/x.png", "/media/../../etc", "data:image/png;base64,AAA", "http://x.com/a.png"]) {
    assert.equal(parseBeerPatch({ image: { src, alt: "a", width: 1, height: 1 } }).ok, false, src);
  }
  assert.equal(parseBeerPatch({ image: { src: "https://cdn.example.com/a.png", alt: "a", width: 1, height: 1 } }).ok, false, "solo Vercel Blob");
  assert.equal(
    parseBeerPatch({ image: { src: "https://abc123.public.blob.vercel-storage.com/catalogo/beers/x-1a2b.webp", alt: "a", width: 1, height: 1 } }).ok,
    true,
  );
  assert.equal(parseProductPatch({ image: { src: "/media/uploads/products/six-1.webp", alt: "Six", width: 800, height: 800 } }).ok, true);
  assert.deepEqual(parseProductPatch({ image: null }), { ok: true, value: { image: null } });
  assert.equal(parseBeerPatch({ specs: { abv: 99, ibu: 1, srm: 1, volumeMl: 355 } }).ok, false);
  assert.equal(parseBeerPatch({ notes: Array.from({ length: 13 }, (_, i) => ({ title: `n${i}` })) }).ok, false);
  assert.equal(parseBeerPatch({ note: "solo nota" }).ok, false, "nada que cambiar");
  assert.deepEqual(parseBeerPatch({ line: "  " }), { ok: true, value: { line: null } });
  assert.equal(slugify("Café de Olla!"), "cafe-de-olla");
});

test("validación de presentaciones nuevas", () => {
  const r = parseProductInput({ id: "stout-24", beerId: "mezquite-stout", unitsPerPack: 24, presentation: "Caja de 24" });
  assert.ok(r.ok);
  assert.equal(r.ok && r.value.status, "hidden", "nace oculta");
  assert.equal(r.ok && r.value.priceCents, null);
  assert.equal(parseProductInput({ id: "suelto", unitsPerPack: 1 }).ok, false, "sin cerveza necesita nombre");
  assert.equal(parseProductInput({ id: "x-1", beerId: "a", unitsPerPack: 0 }).ok, false);
  assert.equal(parseProductInput({ id: "x-1", beerId: "a", unitsPerPack: 1, components: [{ itemId: "a", quantity: 0 }] }).ok, false);
});

test("zona: mínimo de botellas entero de 1 a 999, o null", () => {
  assert.deepEqual(parseZonePatch({ minUnits: 12 }), { ok: true, value: { minUnits: 12 } });
  assert.deepEqual(parseZonePatch({ minUnits: null }), { ok: true, value: { minUnits: null } });
  for (const bad of [0, 1.5, 1000, "12"]) assert.equal(parseZonePatch({ minUnits: bad }).ok, false);
});
