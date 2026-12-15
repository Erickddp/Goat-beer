import { test } from "node:test";
import assert from "node:assert/strict";
import { businessActions, businessTelegramText, customerText, dailyDigestText, stockAlertText, type MessageOrder } from "../lib/notify/messages.ts";
import { decodeAction, encodeAction, telegramKeyboard } from "../lib/notify/telegram.ts";
import { businessTemplate, htmlToWhatsApp, reportTemplate, templateFor, templateParam } from "../lib/notify/whatsapp.ts";
import { parseCommand, samePhone } from "../lib/notify/whatsapp-commands.ts";

const o: MessageOrder = {
  number: "79D70A",
  status: "paid",
  firstName: "Ana",
  fullName: "Ana <Pérez>",
  phone: "526561234567",
  email: null,
  totalCents: 75000,
  shippingCents: 5000,
  discountCents: 0,
  couponCode: null,
  fulfillment: "delivery",
  items: [{ name: "Six pack", quantity: 2, unitPriceCents: 35000 }],
  address: { street: "Av. Juárez 1", neighborhood: "Centro", postalCode: "32000", references: "Portón negro" },
  notes: null,
  paymentProvider: "mercadopago",
  needsReview: false,
  trackingUrl: "https://x.mx/pedido/abc",
};
const id = "79d70a52-74f7-439f-b236-c00dce2814e5";

test("aviso al negocio: escapa HTML y trae todo para despachar", () => {
  const t = businessTelegramText(o, "Pedido PAGADO");
  assert.match(t, /Ana &lt;Pérez&gt;/);
  assert.match(t, /wa\.me\/526561234567/);
  assert.match(t, /Portón negro/);
  assert.match(t, /Total \$750\.00/);
  assert.doesNotMatch(t, /REVISAR/);
  assert.match(businessTelegramText({ ...o, needsReview: true }, "x"), /REVISAR/);
});

test("botones según estado", () => {
  assert.deepEqual(businessActions("pending", "mercadopago"), []);
  assert.deepEqual(businessActions("pending", "manual").map((a) => a.to), ["paid"]);
  assert.deepEqual(businessActions("paid", "mercadopago").map((a) => a.to), ["preparing", "shipped"]);
  assert.deepEqual(businessActions("delivered", "manual"), []);
  const kb = telegramKeyboard(id, o);
  assert.equal(kb.inline_keyboard[0].length, 2);
});

test("callback_data cabe en 64 bytes y se decodifica; basura no", () => {
  const data = encodeAction(id, "delivered");
  assert.ok(Buffer.byteLength(data) <= 64);
  assert.deepEqual(decodeAction(data), { orderId: id, to: "delivered" });
  assert.equal(decodeAction("st:../../x:paid"), null);
});

test("mensajes al comprador personalizados", () => {
  assert.match(customerText(o, "order.paid"), /^¡Salud, Ana!.*\$750\.00.*#79D70A/);
  assert.match(customerText({ ...o, status: "shipped" }, "order.status_changed"), /va en camino/);
  assert.deepEqual(templateFor("order.paid", o), {
    name: "goat_pago_confirmado",
    params: ["Ana", "$750.00", "79D70A", "https://x.mx/pedido/abc"],
  });
});

test("resumen diario: nada que contar → no se manda", () => {
  assert.equal(
    dailyDigestText({ paid24h: { count: 0, totalCents: 0 }, toFulfill: 0, stuck: [], needsReview: 0, adminUrl: "https://x.mx/admin" }),
    null,
  );
});

test("resumen diario: ventas, atorados escapados y revisión", () => {
  const t = dailyDigestText({
    paid24h: { count: 3, totalCents: 120000 },
    toFulfill: 2,
    stuck: [{ number: "ABC123", name: "Luis <x>", hours: 15 }],
    needsReview: 1,
    adminUrl: "https://x.mx/admin",
  })!;
  assert.match(t, /3<\/b> pedidos · \$1,200\.00/);
  assert.match(t, /#ABC123 · Luis &lt;x&gt; · hace 15 h/);
  assert.match(t, /Por revisar: <b>1<\/b>/);
  assert.match(t, /x\.mx\/admin/);
});

test("recoger y cupón: sin dirección, con descuento y acciones de recogida", () => {
  const p: MessageOrder = {
    ...o,
    fulfillment: "pickup",
    shippingCents: 0,
    discountCents: 7000,
    couponCode: "CABRA10",
    address: { street: "", neighborhood: "Cervecería (Centro)", postalCode: "", references: null },
  };
  const t = businessTelegramText(p, "Pedido PAGADO");
  assert.match(t, /Recoge en Cervecería/);
  assert.doesNotMatch(t, /CP /);
  assert.match(t, /Descuento \(CABRA10\) — −\$70\.00/);
  assert.deepEqual(businessActions("preparing", "mercadopago", "pickup").map((a) => a.label), ["📦 Listo para recoger"]);
  assert.match(customerText({ ...p, status: "shipped" }, "order.status_changed"), /listo para recoger/);
  assert.match(customerText(p, "order.paid"), /cuando esté listo para recoger/);
});

test("inventario: agotado primero con lo que ya no se vende; resumen diario lo incluye aunque no haya ventas", () => {
  const t = stockAlertText(
    [
      { name: "Mezquite 355", unit: "botella", free: 8, level: "low", products: ["Botella"] },
      { name: "Café <de olla>", unit: "botella", free: 0, level: "out", products: ["Six", "Caja de 12"] },
      { name: "Barril", unit: "barril", free: 1, level: "low", products: [] },
    ],
    "https://x.mx/admin",
  );
  const lines = t.split("\n");
  assert.match(lines[1], /🔴 <b>Agotado: Café &lt;de olla&gt;<\/b>/);
  assert.match(lines[2], /Ya no se puede comprar: Six, Caja de 12/);
  assert.match(t, /Quedan 1 barril de/);
  assert.match(t, /Quedan 8 botellas de <b>Mezquite 355<\/b>/);

  const d = dailyDigestText({
    paid24h: { count: 0, totalCents: 0 },
    toFulfill: 0,
    stuck: [],
    needsReview: 0,
    lowStock: [{ name: "Mezquite 355", unit: "botella", free: 0, level: "out" }],
    adminUrl: "https://x.mx/admin",
  });
  assert.ok(d && d.includes("🔴 Mezquite 355: agotado"));
});

test("entregado: el mensaje al cliente lleva el enlace a su reseña; aviso de reseña escapa el texto", async () => {
  const t = customerText({ ...o, status: "delivered" }, "order.status_changed");
  assert.match(t, /Deja tu reseña aquí: \S+#resena$/);
  const { reviewText } = await import("../lib/notify/messages.ts");
  const r = reviewText({ rating: 4, authorName: "Ana <R>", body: "Muy buena & fría", orderNumber: "79D70A" }, "https://x.mx/admin");
  assert.match(r, /★★★★☆ — Ana &lt;R&gt;/);
  assert.match(r, /Muy buena &amp; fría/);
});

test("reporte semanal: tendencia contra la semana anterior y secciones solo si hay datos", async () => {
  const { weeklyReportText } = await import("../lib/notify/messages.ts");
  const base = {
    weekStart: "2026-11-23",
    sales: { count: 4, totalCents: 150000, avgCents: 37500 },
    previous: { count: 2, totalCents: 100000 },
    top: [{ name: "Six <pack>", units: 6 }],
    coupons: [{ code: "GOAT10", uses: 1, discountCents: 3500 }],
    customers: { new: 3, returning: 1 },
    pickupShare: 0.25,
    reviewsPending: 2,
  };
  const t = weeklyReportText(base, "https://x.mx/admin");
  assert.match(t, /4 pedidos · \$1,500\.00 \(▲ 50% vs\. la anterior\)/);
  assert.match(t, /1\. Six &lt;pack&gt; — 6/);
  assert.match(t, /GOAT10: 1 uso · −\$35\.00/);
  assert.match(t, /Recogen en la cervecería: 25%/);
  assert.match(t, /Reseñas por aprobar: <b>2<\/b>/);
  const empty = weeklyReportText(
    { ...base, sales: { count: 0, totalCents: 0, avgCents: 0 }, top: [], coupons: [], reviewsPending: 0, pickupShare: 0 },
    "https://x.mx/admin",
  );
  assert.match(empty, /Sin ventas esta semana \(la anterior: \$1,000\.00\)/);
  assert.doesNotMatch(empty, /Lo más vendido|Cupones|Ticket/);
});

test("aviso al negocio por WhatsApp: 7 parámetros sin saltos de línea", () => {
  const t = businessTemplate("order.paid", { ...o, notes: "Tocar\nel timbre", needsReview: true }, "https://x.mx/admin");
  assert.equal(t.name, "goat_aviso_pedido");
  assert.equal(t.params.length, 7);
  assert.equal(t.params[0], "Pedido PAGADO");
  assert.match(t.params[2], /Ana <Pérez> \(\+526561234567\)/);
  assert.equal(t.params[3], "2 × Six pack");
  assert.match(t.params[4], /Mercado Pago · REVISAR/);
  assert.match(t.params[5], /Av\. Juárez 1, Centro, CP 32000 \(Ref\.: Portón negro\) · Notas: Tocar · el timbre/);
  for (const p of t.params) assert.doesNotMatch(p, /[\n\t]| {5}/);
});

test("parámetro de plantilla: nunca vacío y recortado", () => {
  assert.equal(templateParam("   "), "—");
  assert.equal(templateParam("x".repeat(400)).length, 300);
});

test("reporte al negocio por WhatsApp: título, resumen en una línea y enlace al panel", () => {
  const html = dailyDigestText({
    paid24h: { count: 2, totalCents: 150000 },
    toFulfill: 1,
    stuck: [{ number: "ABC123", name: "Ana <P>", hours: 14 }],
    needsReview: 0,
    adminUrl: "https://x.mx/admin",
  })!;
  const t = reportTemplate(html, "https://fallback/admin");
  assert.equal(t.name, "goat_reporte");
  assert.equal(t.params[0], "🐐 Resumen del día");
  assert.match(t.params[1], /Ventas últimas 24 h: 2 pedidos · \$1,500\.00 · 📦 Por entregar: 1 · ⚠️ Pagados que no han salido: · • #ABC123 · Ana <P>/);
  assert.equal(t.params[2], "https://x.mx/admin");
  for (const p of t.params) assert.doesNotMatch(p, /[\n\t<]b>|\*/);
});

test("HTML de Telegram a WhatsApp: negritas con asterisco y sin entidades", () => {
  assert.equal(htmlToWhatsApp("<b>Hola</b> &lt;3 &amp; <a href=\"x\">link</a>"), "*Hola* <3 & link");
});

test("comandos del dueño por WhatsApp", () => {
  assert.equal(parseCommand("Ventas de HOY"), "resumen");
  assert.equal(parseCommand("pendientes?"), "resumen");
  assert.equal(parseCommand("¿Cómo va la semana?"), "semana");
  assert.equal(parseCommand("inventario"), "inventario");
  assert.equal(parseCommand("hola"), "ayuda");
});

test("teléfono del dueño: 521 y 52 son el mismo celular de México", () => {
  assert.ok(samePhone("526561112233", "5216561112233"));
  assert.ok(!samePhone("526561112233", "526561112234"));
});
