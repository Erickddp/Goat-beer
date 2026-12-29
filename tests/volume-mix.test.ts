import { test } from "node:test";
import assert from "node:assert/strict";
import { nextTier, parseTiers, unitPriceFor } from "../lib/catalog/tiers.ts";
import { checkMix, lineKey, mixSummary, normalizeMix } from "../lib/cart/mix.ts";
import { quoteOrder, stockNeeds, type PricedProduct } from "../lib/orders/pricing.ts";
import { parseLines } from "../lib/orders/validate.ts";
import { computeTotals, lineLabel, maxQtyForLine, reconcileLines } from "../lib/cart/logic.ts";
import { buildListing } from "../lib/catalog/listing.ts";
import { parseProductPatch } from "../lib/catalog/admin-validate.ts";
import { inventoryItems, products, type Product } from "../content/products.ts";
import { beers } from "../content/beers.ts";
import type { CartLine } from "../lib/cart/types.ts";

const tiers = [
  { minQty: 2, priceCents: 33000 },
  { minQty: 4, priceCents: 31000 },
];

test("volumen: el escalón más alto alcanzado; nunca más caro que la lista", () => {
  assert.equal(unitPriceFor(35000, tiers, 1), 35000);
  assert.equal(unitPriceFor(35000, tiers, 2), 33000);
  assert.equal(unitPriceFor(35000, tiers, 3), 33000);
  assert.equal(unitPriceFor(35000, tiers, 10), 31000);
  assert.equal(unitPriceFor(35000, [{ minQty: 2, priceCents: 40000 }], 5), 35000);
  assert.equal(unitPriceFor(35000, undefined, 5), 35000);
  assert.deepEqual(nextTier(35000, tiers, 1), { minQty: 2, priceCents: 33000, missing: 1 });
  assert.deepEqual(nextTier(35000, tiers, 3), { minQty: 4, priceCents: 31000, missing: 1 });
  assert.equal(nextTier(35000, tiers, 4), null);
});

test("volumen: validación del panel", () => {
  assert.deepEqual(parseTiers([{ minQty: 4, priceCents: 31000 }, { minQty: 2, priceCents: 33000 }], 35000), tiers);
  assert.deepEqual(parseTiers(null, 35000), []);
  for (const bad of [
    [{ minQty: 1, priceCents: 100 }],
    [{ minQty: 2, priceCents: 35000 }],
    [{ minQty: 2, priceCents: 30000 }, { minQty: 4, priceCents: 31000 }],
    [{ minQty: 2, priceCents: 30000 }, { minQty: 2, priceCents: 29000 }],
    [{ minQty: 2.5, priceCents: 30000 }],
    "x",
  ]) {
    assert.equal(parseTiers(bad, 35000), undefined, JSON.stringify(bad));
  }
});

test("mezcla: limpia, ordena, identifica la línea y valida tamaño y opciones", () => {
  assert.deepEqual(normalizeMix({ "cafe-355": 3, "mezquite-355": 3, "otra-355": 0 }), { "cafe-355": 3, "mezquite-355": 3 });
  assert.equal(normalizeMix({ "Mayús": 1 }), null);
  assert.equal(normalizeMix({ "a-355": -1 }), null);
  assert.equal(normalizeMix({ "a-355": 1.5 }), null);
  assert.equal(normalizeMix([]), null);
  assert.equal(normalizeMix({}), null);
  assert.equal(lineKey({ productId: "six" }), "six");
  assert.equal(lineKey({ productId: "six", mix: { b: 2, a: 4 } }), lineKey({ productId: "six", mix: { a: 4, b: 2 } }));
  assert.notEqual(lineKey({ productId: "six", mix: { a: 3, b: 3 } }), lineKey({ productId: "six", mix: { a: 4, b: 2 } }));
  const spec = { size: 6, options: ["a", "b"] };
  assert.equal(checkMix({ a: 3, b: 3 }, spec), null);
  assert.equal(checkMix({ a: 3, b: 2 }, spec), "wrong_size");
  assert.equal(checkMix({ a: 3, c: 3 }, spec), "option_unavailable");
  assert.equal(checkMix(undefined, spec), "missing");
  assert.equal(checkMix({ a: 1 }, null), "not_mix");
  assert.equal(checkMix(undefined, null), null);
  assert.equal(mixSummary({ a: 2, b: 4 }, { a: "Mezquite", b: "Café" }), "4 Café + 2 Mezquite");
});

const mixProduct: PricedProduct = {
  id: "arma-six",
  name: "Arma tu six",
  priceCents: 36000,
  status: "available",
  available: null,
  priceTiers: [{ minQty: 2, priceCents: 34000 }],
  mix: { size: 6, options: [{ id: "mez-355", label: "Mezquite" }, { id: "cafe-355", label: "Café" }] },
};
const zone = { id: "z", name: "Z", kind: "delivery" as const, shippingCents: 5000, minOrderCents: null, freeShippingFromCents: null, active: true };

test("cotización: paquete armable aparta por botella elegida; dos mezclas suman para el volumen", () => {
  const lines: CartLine[] = [
    { productId: "arma-six", quantity: 1, mix: { "mez-355": 6 } },
    { productId: "arma-six", quantity: 1, mix: { "cafe-355": 3, "mez-355": 3 } },
  ];
  const free = new Map<string, number | null>([["mez-355", 9], ["cafe-355", 3]]);
  const q = quoteOrder(lines, [mixProduct], zone, null, { components: new Map(), free });
  assert.ok(q.ok);
  if (!q.ok) return;
  assert.deepEqual(q.lines.map((l) => [l.unitPriceCents, l.listPriceCents]), [[34000, 36000], [34000, 36000]]);
  assert.equal(q.subtotalCents, 68000);
  assert.equal(q.lines[1].name, "Arma tu six (3 Café + 3 Mezquite)");
  assert.deepEqual(q.lines[1].mix, { "cafe-355": 3, "mez-355": 3 });
  assert.deepEqual(Object.fromEntries(stockNeeds(lines, new Map())), { "mez-355": 9, "cafe-355": 3 });

  // Una botella más de café ya no alcanza: el error es de esa línea.
  const short = quoteOrder([{ productId: "arma-six", quantity: 1, mix: { "cafe-355": 4, "mez-355": 2 } }], [mixProduct], zone, null, {
    components: new Map(),
    free: new Map([["mez-355", 9], ["cafe-355", 3]]),
  });
  assert.equal(!short.ok && short.errors[0].code, "out_of_stock");

  for (const [mix, problem] of [
    [undefined, "missing"],
    [{ "mez-355": 5 }, "wrong_size"],
    [{ "mez-355": 3, "ipa-355": 3 }, "option_unavailable"],
  ] as const) {
    const bad = quoteOrder([{ productId: "arma-six", quantity: 1, ...(mix && { mix }) }], [mixProduct], zone);
    assert.ok(!bad.ok && bad.errors[0].code === "mix_invalid" && bad.errors[0].problem === problem, String(problem));
  }
  const normal: PricedProduct = { id: "six", name: "Six", priceCents: 35000, status: "available", available: null, priceTiers: tiers };
  const notMix = quoteOrder([{ productId: "six", quantity: 1, mix: { "mez-355": 6 } }], [normal], zone);
  assert.ok(!notMix.ok && notMix.errors[0].code === "mix_invalid");
  const vol = quoteOrder([{ productId: "six", quantity: 4 }], [normal], zone);
  assert.ok(vol.ok && vol.subtotalCents === 4 * 31000);
});

test("carrito: líneas por mezcla al validar, reconciliar y sumar", () => {
  const parsed = parseLines([
    { productId: "arma-six", quantity: 1, mix: { "mez-355": 3, "cafe-355": 3 } },
    { productId: "arma-six", quantity: 2, mix: { "cafe-355": 3, "mez-355": 3 } },
    { productId: "arma-six", quantity: 1, mix: { "mez-355": 6 } },
    { productId: "arma-six", quantity: 1, mix: { "MAL": 6 } },
    { productId: "six", quantity: 1 },
  ]);
  assert.deepEqual(parsed, [
    { productId: "arma-six", quantity: 3, mix: { "cafe-355": 3, "mez-355": 3 } },
    { productId: "arma-six", quantity: 1, mix: { "mez-355": 6 } },
    { productId: "six", quantity: 1 },
  ]);

  const catalog: Product[] = [
    {
      id: "arma-six",
      slug: "arma-six",
      name: "Arma tu six",
      style: "",
      shortDescription: "",
      unitsPerPack: 6,
      priceCents: 36000,
      currency: "MXN",
      status: "available",
      stock: 2,
      priceTiers: [{ minQty: 2, priceCents: 34000 }],
      mix: {
        size: 6,
        options: [
          { id: "mez-355", label: "Mezquite", available: 12 },
          { id: "cafe-355", label: "Café", available: 3 },
        ],
      },
    },
  ];
  assert.equal(maxQtyForLine(catalog[0], { mix: { "cafe-355": 3, "mez-355": 3 } }), 1);
  assert.equal(maxQtyForLine(catalog[0], { mix: { "mez-355": 6 } }), 2);
  const r = reconcileLines(
    [
      { productId: "arma-six", quantity: 3, mix: { "cafe-355": 3, "mez-355": 3 } },
      { productId: "arma-six", quantity: 1, mix: { "ipa-355": 6 } },
      { productId: "arma-six", quantity: 1, mix: { "mez-355": 6 } },
    ],
    catalog,
  );
  assert.deepEqual(r.lines, [
    { productId: "arma-six", quantity: 1, mix: { "cafe-355": 3, "mez-355": 3 } },
    { productId: "arma-six", quantity: 1, mix: { "mez-355": 6 } },
  ]);
  assert.deepEqual(r.removed, ["Arma tu six"]);
  assert.deepEqual(r.reduced, ["Arma tu six"]);
  assert.equal(computeTotals(r.lines, catalog).subtotalCents, 2 * 34000);
  assert.equal(lineLabel(r.lines[0], catalog[0]), "Arma tu six (3 Café + 3 Mezquite)");

  const listing = buildListing([], catalog);
  assert.equal(listing[0].kind, "mix");
  assert.ok(listing[0].kind === "mix" && listing[0].size === 6 && listing[0].tiers.length === 1);
});

test("panel: precios por volumen y paquete armable en el PATCH de producto", () => {
  assert.deepEqual(parseProductPatch({ priceTiers: [{ minQty: 2, priceCents: 33000 }] }), {
    ok: true,
    value: { priceTiers: [{ minQty: 2, priceCents: 33000 }] },
  });
  assert.deepEqual(
    parseProductPatch({ mixSize: 6, mixOptions: [{ itemId: "mez-355", label: " Mezquite ", beerId: "mezquite-stout" }] }),
    { ok: true, value: { mixSize: 6, mixOptions: [{ itemId: "mez-355", label: "Mezquite", beerId: "mezquite-stout" }] } },
  );
  for (const bad of [
    { priceTiers: [{ minQty: 1, priceCents: 1 }] },
    { mixSize: 1 },
    { mixOptions: [{ itemId: "a", label: "" }] },
    { mixOptions: [{ itemId: "a", label: "A" }, { itemId: "a", label: "B" }] },
  ]) {
    assert.equal(parseProductPatch(bad).ok, false, JSON.stringify(bad));
  }
});

test("caja de 12 surtida: opciones al día con las cervezas y sus piezas", () => {
  const box = products.find((p) => p.id === "caja-12-surtida")!;
  assert.equal(box.mix!.size, 12);
  assert.equal(box.unitsPerPack, 12);
  assert.equal(box.priceCents, null, "precio por confirmar con el cliente");
  for (const o of box.mix!.options) {
    const beer = beers.find((b) => b.id === o.beerId);
    assert.ok(beer, o.id);
    assert.equal(o.soon ?? false, beer.status === "coming-soon", o.id);
    assert.ok(inventoryItems.some((i) => i.id === o.id), o.id);
  }
});

test("caja surtida con precio: un estilo próximamente se enseña pero no entra al carrito", () => {
  const box: Product = { ...products.find((p) => p.id === "caja-12-surtida")!, priceCents: 72000 };
  const withSoon = { productId: box.id, quantity: 1, mix: { "mezquite-stout-355": 9, "goat-ipa-355": 3 } };
  const onlyReady = { productId: box.id, quantity: 1, mix: { "mezquite-stout-355": 12 } };
  const r = reconcileLines([withSoon, onlyReady], [box]);
  assert.deepEqual(r.lines, [onlyReady]);
  assert.deepEqual(r.removed, [box.name]);

  const [l] = buildListing(beers, [box]).filter((x) => x.kind === "mix");
  assert.ok(l.kind === "mix" && l.status === "available");
  assert.deepEqual(l.options.map((o) => o.soldOut), [false, false, false, false]);
  const allSoon = { ...box, mix: { ...box.mix!, options: box.mix!.options.filter((o) => o.soon) } };
  assert.equal(buildListing([], [allSoon])[0].status, "sold-out");
});
