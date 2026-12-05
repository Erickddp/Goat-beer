import { test } from "node:test";
import assert from "node:assert/strict";
import { buildListing, groupByLine, presentationLabel, selectedProduct, type BeerListing } from "../lib/catalog/listing.ts";
import type { Beer } from "../content/beers.ts";
import type { Product } from "../content/products.ts";

const beer = (id: string, extra: Partial<Beer> = {}): Beer => ({
  id,
  slug: id,
  name: id.toUpperCase(),
  style: "Stout",
  tagline: "",
  description: "",
  specs: { abv: 6, ibu: 25, srm: 30, volumeMl: 355 },
  notes: [],
  ingredients: [],
  pairings: [],
  serving: "",
  image: { src: "/x.png", alt: "x", width: 1, height: 3 },
  status: "available",
  ...extra,
});

const prod = (id: string, beerId: string | undefined, units: number, price: number | null, extra: Partial<Product> = {}): Product => ({
  id,
  slug: id,
  name: id,
  style: "Stout",
  shortDescription: "",
  unitsPerPack: units,
  priceCents: price,
  currency: "MXN",
  status: "available",
  beerId,
  ...extra,
});

test("etiqueta de presentación: la del negocio o según botellas", () => {
  assert.equal(presentationLabel({ unitsPerPack: 1 }), "Botella");
  assert.equal(presentationLabel({ unitsPerPack: 6 }), "Six");
  assert.equal(presentationLabel({ unitsPerPack: 24 }), "Caja de 24");
  assert.equal(presentationLabel({ unitsPerPack: 1, presentation: " Lata 473 ml " }), "Lata 473 ml");
});

test("una tarjeta por cerveza con sus presentaciones ordenadas, precio por botella y ahorro", () => {
  const products = [
    prod("s-12", "stout", 12, 72000),
    prod("s-1", "stout", 1, 7000),
    prod("s-6", "stout", 6, 37800, { featured: true }),
    prod("pack", undefined, 6, 40000),
  ];
  const listing = buildListing([beer("stout")], products);
  assert.equal(listing.length, 2);
  const l = listing[0] as BeerListing;
  assert.equal(l.kind, "beer");
  assert.deepEqual(l.options.map((o) => o.productId), ["s-1", "s-6", "s-12"]);
  assert.deepEqual(l.options.map((o) => o.unitPriceCents), [7000, 6300, 6000]);
  assert.deepEqual(l.options.map((o) => o.savingsPct), [0, 10, 14]);
  assert.equal(l.defaultProductId, "s-6", "la destacada primero");
  assert.equal(l.fromPriceCents, 7000);
  assert.equal(listing[1].kind, "product");
  assert.equal(selectedProduct(l, "s-12")?.id, "s-12");
  assert.equal(selectedProduct(l, "otro")?.id, "s-6", "una opción que no es de esta cerveza cae al default");
});

test("agotadas, precio por confirmar y próximamente", () => {
  const products = [prod("a-1", "a", 1, null, { stock: 0 }), prod("a-6", "a", 6, null, { stock: 2 })];
  const [l] = buildListing([beer("a")], products) as BeerListing[];
  assert.equal(l.options[0].soldOut, true);
  assert.equal(l.defaultProductId, "a-6", "salta la agotada");
  assert.equal(l.fromPriceCents, null);
  assert.equal(l.status, "available");

  const sold = buildListing([beer("b")], [prod("b-1", "b", 1, 100, { stock: 0 })])[0];
  assert.equal(sold.status, "sold-out");

  // Próximamente: sin presentaciones también se anuncia, y va al final
  const all = buildListing([beer("nueva", { status: "coming-soon" }), beer("c")], [prod("c-1", "c", 1, 100)]);
  assert.deepEqual(all.map((x) => (x.kind === "beer" ? x.beer.id : x.product.id)), ["c", "nueva"]);
  // A la venta pero sin presentaciones: no se muestra
  assert.equal(buildListing([beer("vacia")], []).length, 0);
});

test("sabores agrupados por línea", () => {
  const products = [prod("o-1", "orig", 1, 100), prod("c-1", "cafe", 1, 120), prod("i-1", "ipa", 1, 90)];
  const beers = [
    beer("orig", { line: "Mezquite Stout", flavor: "Original" }),
    beer("ipa"),
    beer("cafe", { line: "Mezquite Stout", flavor: "Café de olla" }),
  ];
  const groups = groupByLine(buildListing(beers, products));
  assert.deepEqual(
    groups.map((g) => [g.line, g.beers.map((b) => b.beer.id)]),
    [["Mezquite Stout", ["orig", "cafe"]], ["IPA", ["ipa"]]],
  );
});
