/* eslint-disable @typescript-eslint/no-explicit-any -- se inspecciona JSON-LD anidado */
/** Estadísticas (clasificación, validación) y datos estructurados para Google. Puras. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceOf, isBot, parseTrack, sourceOf, trackPath } from "../lib/analytics/classify.ts";
import { absoluteUrl, businessJsonLd, ldJson, productJsonLd } from "../lib/seo/jsonld.ts";
import { site } from "../content/site.ts";
import { weeklyReportText } from "../lib/notify/messages.ts";

const HOST = "drunkgoat.mx";

test("estadísticas: de dónde llegó la visita", () => {
  assert.equal(sourceOf("https://www.google.com.mx/", null, HOST), "Google");
  assert.equal(sourceOf("https://l.instagram.com/?u=x", null, HOST), "Instagram");
  assert.equal(sourceOf("https://m.facebook.com/", null, HOST), "Facebook");
  assert.equal(sourceOf("", null, HOST), "Directo");
  assert.equal(sourceOf(null, null, HOST), "Directo");
  assert.equal(sourceOf("https://www.drunkgoat.mx/tienda", null, HOST), null, "navegar dentro del sitio no es fuente");
  assert.equal(sourceOf("https://blog-cervecero.com/post", null, HOST), "blog-cervecero.com");
  assert.equal(sourceOf("https://google.com", "Instagram", HOST), "Instagram", "utm_source gana");
  assert.equal(sourceOf(null, "volante-feria", HOST), "volante-feria");
  assert.equal(sourceOf("no es url", null, HOST), "Directo");
});

test("estadísticas: dispositivo, bots y rutas", () => {
  assert.equal(deviceOf(375), "mobile");
  assert.equal(deviceOf(800), "tablet");
  assert.equal(deviceOf(1440), "desktop");
  assert.ok(isBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"));
  assert.ok(isBot("WhatsApp/2.23.20.0"));
  assert.ok(isBot("Mozilla/5.0 ... HeadlessChrome/120"));
  assert.ok(isBot(null));
  assert.ok(!isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"));
  assert.equal(trackPath("/tienda/?utm_source=x"), "/tienda");
  assert.equal(trackPath("/pedido/AbCdEf123456789012345"), "/pedido", "sin el token del pedido");
  assert.equal(trackPath("/admin"), null);
  assert.equal(trackPath("/api/checkout"), null);
  assert.equal(trackPath("https://otro.com/"), null);
  assert.equal(trackPath("/"), "/");
});

test("estadísticas: validación de lo que manda el navegador", () => {
  assert.deepEqual(parseTrack({ n: "pageview", p: "/", w: 390, r: "https://instagram.com/" }, HOST), {
    name: "pageview",
    path: "/",
    source: "Instagram",
    device: "mobile",
    productId: null,
    quantity: null,
  });
  // Páginas siguientes de la visita: sin r/u no hay fuente.
  assert.equal(parseTrack({ n: "pageview", p: "/tienda", w: 390 }, HOST)?.source, null);
  assert.equal(parseTrack({ n: "add_to_cart", p: "/tienda", id: "mezquite-stout-6", q: 2 }, HOST)?.quantity, 2);
  assert.equal(parseTrack({ n: "add_to_cart", p: "/tienda" }, HOST), null, "carrito sin producto no cuenta");
  assert.equal(parseTrack({ n: "borrar_todo", p: "/" }, HOST), null);
  assert.equal(parseTrack({ n: "pageview", p: "/admin" }, HOST), null);
  assert.equal(parseTrack({ n: "add_to_cart", p: "/", id: "x'; drop table", q: 1 }, HOST), null);
  assert.equal(parseTrack({ n: "pageview", p: "/", w: "ancho" }, HOST)?.device, null);
  assert.equal(parseTrack(null, HOST), null);
});

test("Google: sin dirección se publica como Organización, sin inventar datos", () => {
  const ld = businessJsonLd(site, "https://drunkgoat.mx");
  assert.equal(ld["@type"], "Organization");
  assert.equal(ld.address, undefined);
  assert.equal(ld.openingHoursSpecification, undefined);
  assert.equal(ld.telephone, undefined, "sin WhatsApp confirmado no hay teléfono");
  assert.deepEqual(ld.areaServed, [{ "@type": "City", name: "Ciudad Juárez" }]);
  assert.equal(ld.logo, "https://drunkgoat.mx/icon.png");
});

test("Google: con dirección se publica como cervecería local con horario y mapa", () => {
  const full = {
    ...site,
    contact: { ...site.contact, whatsappNumber: "5216561234567" },
    social: [{ network: "instagram" as const, label: "Instagram", url: "https://instagram.com/drunkgoat" }],
    local: {
      ...site.local,
      streetAddress: "Av. Ejemplo 123",
      postalCode: "32000",
      geo: { lat: 31.7, lng: -106.4 },
      openingHours: [{ days: ["Fr" as const, "Sa" as const], opens: "14:00", closes: "22:00" }],
      mapsUrl: "https://maps.app.goo.gl/x",
    },
  };
  const ld = businessJsonLd(full, "https://drunkgoat.mx") as Record<string, any>;
  assert.equal(ld["@type"], "Brewery");
  assert.equal(ld.address.streetAddress, "Av. Ejemplo 123");
  assert.equal(ld.address.addressRegion, "Chihuahua");
  assert.equal(ld.telephone, "+5216561234567");
  assert.deepEqual(ld.sameAs, ["https://instagram.com/drunkgoat"]);
  assert.deepEqual(ld.openingHoursSpecification[0].dayOfWeek, ["Friday", "Saturday"]);
  assert.equal(ld.geo.latitude, 31.7);
  assert.equal(ld.hasMap, "https://maps.app.goo.gl/x");
});

test("Google: ficha de producto con precios reales, foto de Blob y estrellas solo si hay reseñas", () => {
  const base = "https://drunkgoat.mx";
  const input = {
    name: "Mezquite Stout",
    slug: "mezquite-stout",
    description: "Stout con pechitas",
    image: "https://abc.public.blob.vercel-storage.com/catalogo/beers/x.webp",
    abv: 6,
    volumeMl: 355,
    offers: [
      { sku: "mezquite-stout-1", name: "Botella", priceCents: 6500, inStock: true },
      { sku: "mezquite-stout-6", name: "Six pack", priceCents: 0, inStock: true },
    ],
    rating: null,
    reviews: [],
  };
  const ld = productJsonLd(input, site, base) as Record<string, any>;
  assert.equal(ld.image, input.image, "una URL completa no se le antepone el dominio");
  assert.equal(ld.offers.length, 1, "precio 0 (por confirmar) no se publica");
  assert.equal(ld.offers[0].price, "65.00");
  assert.equal(ld.offers[0].availability, "https://schema.org/InStock");
  assert.equal(ld.aggregateRating, undefined);

  const rated = productJsonLd(
    { ...input, rating: { count: 4, average: 4.75 }, reviews: [{ author: "Ana R.", rating: 5, body: "Buenísima", date: "2026-12-01T10:00:00Z" }] },
    site,
    base,
  ) as Record<string, any>;
  assert.equal(rated.aggregateRating.ratingValue, "4.8");
  assert.equal(rated.aggregateRating.reviewCount, 4);
  assert.equal(rated.review[0].datePublished, "2026-12-01");
  assert.equal(absoluteUrl("/media/x.png", base), "https://drunkgoat.mx/media/x.png");
  assert.ok(!ldJson({ x: "</script><script>alert(1)</script>" }).includes("</script>"));
});

test("reporte semanal: visitantes y conversión", () => {
  const r = {
    weekStart: "2026-11-30",
    sales: { count: 5, totalCents: 170000, avgCents: 34000 },
    previous: { count: 0, totalCents: 0 },
    top: [],
    coupons: [],
    customers: { new: 4, returning: 1 },
    pickupShare: 0,
    reviewsPending: 0,
    traffic: { visitors: 250, whatsappClicks: 12 },
  };
  assert.match(weeklyReportText(r, "https://x/admin"), /👀 Visitantes: 250 · compran 2\.0% · 12 a WhatsApp/);
  assert.doesNotMatch(weeklyReportText({ ...r, traffic: { visitors: 0, whatsappClicks: 0 } }, "https://x/admin"), /Visitantes/);
});
