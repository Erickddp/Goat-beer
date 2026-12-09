import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatMoney,
  languageAlternates,
  localeOfPath,
  matchRoute,
  pathFor,
  sectionHref,
  switchLocalePath,
} from "../lib/i18n/config.ts";
import { apiMessages, localeOfBody } from "../lib/i18n/api-messages.ts";
import {
  localizeBeer,
  localizeProduct,
  parseBeerTranslations,
  parseProductTranslations,
  translationProgress,
} from "../lib/catalog/localize.ts";
import es from "../content/i18n/es.ts";
import en from "../content/i18n/en.ts";
import { beers } from "../content/beers.ts";
import { products } from "../content/products.ts";
import { trackPath } from "../lib/analytics/classify.ts";
import { scrubPath } from "../lib/observability/scrub.ts";
import { customerText, customerStatusText, type MessageOrder } from "../lib/notify/messages.ts";

test("rutas: cada página tiene su par en inglés y el selector conserva la página", () => {
  assert.equal(pathFor("es", "shop"), "/tienda");
  assert.equal(pathFor("en", "shop"), "/en/shop");
  assert.equal(pathFor("en", "beer", "mezquite-stout"), "/en/shop/mezquite-stout");
  assert.equal(pathFor("en", "order", "a b"), "/en/order/a%20b");
  assert.equal(sectionHref("en", "historia"), "/en#historia");
  assert.equal(localeOfPath("/en"), "en");
  assert.equal(localeOfPath("/en/shop"), "en");
  assert.equal(localeOfPath("/entrega"), "es");
  assert.deepEqual(matchRoute("/tienda/mezquite-stout/"), { route: "beer", param: "mezquite-stout" });
  assert.equal(matchRoute("/admin"), null);
  assert.equal(switchLocalePath("/tienda/mezquite-stout", "en"), "/en/shop/mezquite-stout");
  assert.equal(switchLocalePath("/en/privacy", "es"), "/aviso-de-privacidad");
  assert.equal(pathFor("es", "rules"), "/reglas-de-venta");
  assert.equal(switchLocalePath("/reglas-de-venta", "en"), "/en/sales-rules");
  assert.equal(switchLocalePath("/", "en", "#historia"), "/en#historia");
  assert.equal(switchLocalePath("/en", "es", "maridaje"), "/#maridaje");
  assert.equal(switchLocalePath("/tienda", "en", "#x"), "/en/shop", "el hash solo aplica en el inicio");
  assert.equal(switchLocalePath("/admin", "en"), "/en", "sin equivalente: inicio del otro idioma");
  assert.deepEqual(languageAlternates("terms"), { "es-MX": "/terminos", "en-US": "/en/terms", "x-default": "/terminos" });
});

test("dinero: siempre pesos; en inglés se marca MX$ para que no parezcan dólares", () => {
  assert.equal(formatMoney(12000, "es"), "$120.00");
  assert.equal(formatMoney(12000, "en"), "MX$120.00");
  assert.notEqual(es.language.price(null), "");
  assert.notEqual(en.language.price(null), "");
});

/** Llaves (y tipo de cada hoja) de un diccionario, para comparar es contra en. */
function shape(v: unknown, prefix = ""): string[] {
  if (Array.isArray(v)) return [`${prefix}[]`, ...(v.length ? shape(v[0], `${prefix}[0]`) : [])];
  if (typeof v === "object" && v !== null) {
    return Object.entries(v).flatMap(([k, x]) => shape(x, prefix ? `${prefix}.${k}` : k));
  }
  return [`${prefix}:${typeof v}`];
}

test("diccionarios: inglés tiene exactamente las mismas llaves que español, sin textos vacíos", () => {
  assert.deepEqual(shape(en).sort(), shape(es).sort());
  const empty = (v: unknown, path: string): string[] =>
    typeof v === "string" ? (v.trim() ? [] : [path])
    : Array.isArray(v) ? v.flatMap((x, i) => empty(x, `${path}[${i}]`))
    : typeof v === "object" && v !== null ? Object.entries(v).flatMap(([k, x]) => empty(x, `${path}.${k}`))
    : [];
  assert.deepEqual(empty(en, "en"), []);
});

test("diccionarios: los arreglos tienen el mismo largo (tarjetas, pasos, capítulos)", () => {
  const lengths = (v: unknown, path = ""): Record<string, number> => {
    if (Array.isArray(v)) return { [path]: v.length, ...Object.assign({}, ...v.map((x, i) => lengths(x, `${path}[${i}]`))) };
    if (typeof v === "object" && v !== null) return Object.assign({}, ...Object.entries(v).map(([k, x]) => lengths(x, `${path}.${k}`)));
    return {};
  };
  const enLen = lengths(en);
  const esLen = lengths(es);
  delete enLen[".meta.keywords"];
  delete esLen[".meta.keywords"];
  assert.deepEqual(enLen, esLen, "las palabras clave de SEO pueden variar por idioma; lo demás no");
});

test("mensajes de la API: mismas llaves en los dos idiomas; el cuerpo elige el idioma", () => {
  assert.deepEqual(Object.keys(apiMessages("en")).sort(), Object.keys(apiMessages("es")).sort());
  assert.equal(localeOfBody({ locale: "en" }), "en");
  assert.equal(localeOfBody({ locale: "fr" }), "es");
  assert.equal(localeOfBody(null), "es");
  assert.match(apiMessages("en").soldOut("Mezquite Stout"), /sold out/);
  assert.match(apiMessages("es").soldOut("Mezquite Stout"), /se nos acabó/);
});

test("traducciones del catálogo: limpia lo que llega y cae al español si falta", () => {
  assert.deepEqual(parseBeerTranslations(null), {});
  assert.deepEqual(parseBeerTranslations({ en: { name: "   ", foo: "x" } }), {}, "vacíos y llaves desconocidas fuera");
  const t = parseBeerTranslations({ en: { tagline: "  Born on the border ", notes: [{ title: "Wood", body: "Toasty" }, { title: "" }] } }, beers[0]);
  assert.equal(t.en?.tagline, "Born on the border");
  assert.equal(t.en?.notes?.length, 1);
  assert.equal(t.en?.notes?.[0].id, beers[0].notes[0].id, "el id de la nota viene del español");
  assert.equal(parseProductTranslations({ en: { name: "x".repeat(500) } }).en?.name?.length, 120);

  const beer = { ...beers[0], translations: { en: { tagline: "Hi" } } };
  const out = localizeBeer(beer, "en");
  assert.equal(out.tagline, "Hi");
  assert.equal(out.name, beers[0].name, "sin traducción: español");
  assert.equal("translations" in out, false, "las traducciones no viajan al navegador");
  assert.equal(localizeBeer(beer, "es").tagline, beers[0].tagline);
  assert.deepEqual(translationProgress("beer", { name: "A", tagline: "B" }), { done: 2, total: 9 });
});

test("presentación: etiqueta por defecto en inglés si el negocio no puso una propia", () => {
  const six = products.find((p) => p.unitsPerPack === 6)!;
  const bare = { ...six, presentation: undefined, translations: undefined };
  assert.equal(localizeProduct(bare, "en", (n) => `${n}-pack`).presentation, "6-pack");
  assert.equal(localizeProduct(bare, "es").presentation, undefined);
  const own = localizeProduct({ ...six, translations: { en: { name: "Six pack EN", presentation: "Sixer" } } }, "en", (n) => `${n}-pack`);
  assert.equal(own.name, "Six pack EN");
  assert.equal(own.presentation, "Sixer");
});

test("contenido: la cerveza y todos los productos ya traen su texto en inglés", () => {
  for (const b of beers) assert.ok(b.translations?.en?.tagline, b.slug);
  for (const p of products) assert.ok(p.translations?.en?.shortDescription, p.id);
});

test("estadísticas y logs: el token del pedido en inglés no se guarda", () => {
  assert.equal(trackPath("/en/order/abc123"), "/en/order");
  assert.equal(scrubPath("/en/order/abc123?x=1"), "/en/order/[token]");
  assert.equal(scrubPath("/pedido/abc123"), "/pedido/[token]");
});

test("avisos al cliente: pedido en inglés, mensaje en inglés y pesos marcados", () => {
  const o: MessageOrder = {
    number: "79D70A",
    status: "paid",
    firstName: "Ann",
    fullName: "Ann Lee",
    phone: "526561234567",
    email: null,
    totalCents: 75000,
    shippingCents: 0,
    discountCents: 0,
    couponCode: null,
    fulfillment: "pickup",
    items: [{ name: "Six pack", quantity: 1, unitPriceCents: 75000 }],
    address: { street: "Av. Juárez 1", neighborhood: "Centro", postalCode: "32000", references: null },
    notes: null,
    paymentProvider: "mercadopago",
    needsReview: false,
    trackingUrl: "https://x.mx/en/order/abc",
    locale: "en",
  };
  const paid = customerText(o, "order.paid");
  assert.match(paid, /We received your payment of MX\$750\.00/);
  assert.match(paid, /ready for pickup/);
  assert.match(customerText({ ...o, locale: "es" }, "order.paid"), /Recibimos tu pago/);
  assert.notEqual(customerStatusText("shipped", "delivery", "en"), customerStatusText("shipped", "delivery", "es"));
});
