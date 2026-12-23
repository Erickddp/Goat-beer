/**
 * Prueba de compra de punta a punta en un navegador real: tienda → checkout → Mercado Pago simulado
 * → webhook firmado → página del pedido → panel. Sin credenciales reales ni servicios externos.
 *
 *   E2E_DATABASE_URL=postgres://postgres:postgres@localhost:5432/goat_e2e npm run e2e
 *
 * Qué hace:
 * 1. Borra y recrea el esquema de E2E_DATABASE_URL (solo si el nombre de la base dice "test" o "e2e"),
 *    aplica las migraciones, siembra el catálogo y fija precios, inventario, zonas y un cupón conocidos.
 * 2. Compila el sitio en .next-e2e (E2E_SKIP_BUILD=1 reutiliza el build anterior) y lo levanta en :3199
 *    en modo mercadopago, apuntando al simulador (scripts/mp-mock.ts) en :4199.
 * 3. Recorre los escenarios con Playwright (Chromium). Requiere el paquete `playwright` con su navegador:
 *    npm i -D playwright && npx playwright install chromium
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import postgres from "postgres";

const ROOT = join(import.meta.dirname, "..");
const DB_URL = process.env.E2E_DATABASE_URL ?? "";
const PORT = Number(process.env.E2E_PORT ?? 3199);
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 4199);
const BASE = `http://localhost:${PORT}`;
const ADMIN_TOKEN = "e2e-admin-token-0123456789";
const DIST = ".next-e2e";

const ENV: Record<string, string> = {
  DATABASE_URL: DB_URL,
  CHECKOUT_MODE: "mercadopago",
  MP_API_URL: `http://localhost:${MOCK_PORT}`,
  MP_ACCESS_TOKEN: "TEST-e2e",
  MP_WEBHOOK_SECRET: "secreto-e2e",
  MP_MOCK_PORT: String(MOCK_PORT),
  MP_MOCK_WEBHOOK_DELAY_MS: "200",
  ADMIN_TOKEN,
  CRON_SECRET: "e2e-cron-secret-0123456789",
  NEXT_PUBLIC_SITE_URL: BASE,
  NEXT_DIST_DIR: DIST,
  CHECKOUT_RATE_LIMIT: "1000",
  OPEN_ORDERS_PER_CLIENT: "1000",
  NEXT_TELEMETRY_DISABLED: "1",
};
// Que ningún aviso real salga durante la prueba aunque el entorno tenga llaves.
for (const k of ["TELEGRAM_BOT_TOKEN", "WHATSAPP_TOKEN", "RESEND_API_KEY", "N8N_ORDERS_WEBHOOK_URL"]) ENV[k] = "";

const dbName = DB_URL ? new URL(DB_URL).pathname.slice(1) : "";
const skip = !DB_URL
  ? "sin E2E_DATABASE_URL"
  : !/test|e2e/i.test(dbName)
    ? `la base "${dbName}" no parece de prueba (el nombre debe incluir "test" o "e2e"): se borra completa`
    : false;

// Playwright se carga en tiempo de ejecución para que el resto del repo (y su build) no dependan de él;
// por eso sus tipos quedan abiertos aquí.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Browser = any;
type Page = any;
/* eslint-enable @typescript-eslint/no-explicit-any */
const require = createRequire(import.meta.url);

let sql: postgres.Sql;
let browser: Browser;
const procs: ChildProcess[] = [];

function run(cmd: string, args: string[], label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...ENV }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${label} falló (${code}):\n${out.slice(-3000)}`))));
  });
}

function startBg(cmd: string, args: string[], label: string): ChildProcess {
  // Grupo de procesos propio: `npx next start` deja un hijo (next-server) que hay que cerrar también.
  const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...ENV }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let out = "";
  p.stdout?.on("data", (d) => (out = (out + d).slice(-4000)));
  p.stderr?.on("data", (d) => (out = (out + d).slice(-4000)));
  p.on("exit", (code) => {
    if (code && code !== 143) console.error(`[e2e] ${label} terminó (${code}):\n${out}`);
  });
  procs.push(p);
  return p;
}

async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, ms = 20_000, what = "condición"): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Tiempo agotado esperando ${what}${last ? `: ${(last as Error).message}` : ""}`);
}

const lastOrder = async () =>
  (
    await sql<
      {
        id: string;
        status: string;
        payment_status: string | null;
        needs_review: boolean;
        inventory_state: string;
        fulfillment: string;
        discount_cents: number;
        shipping_cents: number;
        total_cents: number;
        coupon_code: string | null;
      }[]
    >`select * from orders order by created_at desc limit 1`
  )[0];

const stock = async (id = "mezquite-stout-355") =>
  (await sql<{ stock: number; reserved: number }[]>`select stock, reserved from inventory_items where id = ${id}`)[0];

before(async () => {
  if (skip) return;
  let chromium: { launch: () => Promise<Browser> };
  try {
    ({ chromium } = require("playwright"));
  } catch {
    throw new Error("Falta Playwright: npm i -D playwright && npx playwright install chromium");
  }

  sql = postgres(DB_URL, { prepare: false, max: 2, onnotice: () => {} });
  await sql`drop schema public cascade`;
  await sql`create schema public`;
  await run("node", ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/db-migrate.ts"], "migraciones");
  await run("node", ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/db-seed.ts"], "semilla");
  await sql`update products set price_cents = case id
              when 'mezquite-stout-1' then 6500 when 'mezquite-stout-6' then 35000 when 'mezquite-stout-12' then 66000 end,
            status = 'available' where id in ('mezquite-stout-1', 'mezquite-stout-6', 'mezquite-stout-12')`;
  // Las tres presentaciones comparten la botella (receta de la semilla): 1, 6 y 12.
  await sql`update inventory_items set stock = 120 where id = 'mezquite-stout-355'`;
  await sql`update delivery_zones set shipping_cents = 5000, min_order_cents = 30000, min_units = null, free_shipping_from_cents = 60000, active = true
            where id = 'cd-juarez'`;
  await sql`update delivery_zones set details = 'Av. de prueba 123 · Lun a Sáb de 12 a 20 h', active = true
            where id = 'recoger-cerveceria'`;
  await sql`insert into coupons (code, kind, value, once_per_customer) values ('E2E10', 'percent', 10, false)`;

  if (process.env.E2E_SKIP_BUILD !== "1" || !existsSync(join(ROOT, DIST))) {
    await run("npx", ["next", "build"], "next build");
  }
  startBg("node", ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/mp-mock.ts"], "simulador MP");
  startBg("npx", ["next", "start", "-p", String(PORT)], "next start");
  await waitFor(() => fetch(`http://localhost:${MOCK_PORT}/pagos`).then((r) => r.ok), 20_000, "el simulador");
  await waitFor(() => fetch(`${BASE}/robots.txt`).then((r) => r.ok), 60_000, "el sitio");
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  for (const p of procs) {
    try {
      if (p.pid) process.kill(-p.pid, "SIGTERM");
    } catch {
      p.kill("SIGTERM");
    }
  }
  await sql?.end();
});

async function newPage(width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    try {
      sessionStorage.setItem("goat-age-notice", "1");
      sessionStorage.setItem("goat-preloaded", "1");
    } catch {}
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => assert.fail(`Error en la página: ${e.message}`));
  return page;
}

/** Tienda → agregar → carrito → Pagar → paso de datos. */
/** Tienda → tarjeta de la cerveza → presentación en el selector → Agregar → Pagar. */
async function toCheckout(page: Page, presentation: "Six" | "Caja de 12") {
  await page.goto(`${BASE}/tienda`, { waitUntil: "networkidle" });
  const card = page.locator("article", { has: page.getByRole("heading", { name: "Mezquite Stout", exact: true }) }).first();
  await card.getByRole("radio", { name: new RegExp(`^${presentation}`) }).check();
  await card.getByRole("button", { name: new RegExp(`Agregar .*${presentation}`, "i") }).click();
  await page.getByRole("button", { name: /Abrir carrito/ }).first().click();
  await page.getByRole("button", { name: "Pagar" }).click();
  await page.getByLabel("Nombre completo").waitFor();
}

async function fillDelivery(page: Page, phone = "6561234567") {
  await page.getByLabel("Nombre completo").fill("Prueba Automática");
  await page.getByLabel(/Teléfono/).fill(phone);
  await page.getByLabel("Calle y número").fill("Av. Juárez 123");
  await page.getByLabel("Colonia").fill("Centro");
  await page.getByLabel("Código postal").fill("32000");
}

async function accept(page: Page) {
  await page.getByLabel(/Soy mayor de 18/).check();
  await page.getByRole("checkbox").nth(1).check();
}

const summary = (page: Page) => page.locator("#checkout-summary ~ dl").innerText();

async function payWith(page: Page, outcome: RegExp) {
  await page.getByRole("button", { name: /Ir a pagar/ }).click();
  await page.waitForURL(new RegExp(`localhost:${MOCK_PORT}/pagar/`));
  await page.getByRole("button", { name: outcome }).click();
  await page.waitForURL(/\/pedido\//);
}

test("a domicilio con tarjeta aprobada: cobra, descuenta inventario y vacía el carrito", { skip }, async () => {
  const page = await newPage();
  await toCheckout(page, "Six");
  await fillDelivery(page);
  await accept(page);
  await page.getByText("$400.00").first().waitFor();
  assert.match(await summary(page), /Te faltan \$250\.00 para el envío gratis/);
  await payWith(page, /Tarjeta aprobada/);
  await page.getByRole("heading", { name: "Pagado" }).waitFor({ timeout: 15_000 });
  const o = await lastOrder();
  assert.equal(o.status, "paid");
  assert.equal(o.inventory_state, "committed");
  assert.equal(o.total_cents, 40000);
  assert.deepEqual(await stock(), { stock: 114, reserved: 0 }); // un six = 6 botellas
  await waitFor(() => page.evaluate(() => !localStorage.getItem("goat-cart")?.includes("mezquite")), 5000, "carrito vacío");
  await page.context().close();
});

test("en inglés: /en/shop → Mercado Pago → /en/order, pedido guardado en inglés", { skip }, async () => {
  const page = await newPage(1280);
  await page.goto(`${BASE}/en/shop`, { waitUntil: "networkidle" });
  assert.equal(await page.getAttribute("html", "lang"), "en-US");
  const card = page.locator("article", { has: page.getByRole("heading", { name: "Mezquite Stout", exact: true }) }).first();
  await card.getByRole("radio", { name: /^Six-pack/ }).check();
  await card.getByRole("button", { name: /Add .*Six-pack.* to cart/i }).click();
  await page.getByRole("button", { name: /Open cart/ }).first().click();
  await page.getByRole("button", { name: "Checkout" }).click();
  await page.getByLabel("Full name").fill("Automated Test");
  await page.getByLabel(/Phone/).fill("6567654321");
  await page.getByLabel("Street and number").fill("Av. Juárez 123");
  await page.getByLabel(/Neighborhood/).fill("Centro");
  await page.getByLabel("Postal code").fill("32000");
  await page.getByLabel(/I'm 18 or older/).check();
  await page.getByRole("checkbox").nth(1).check();
  await page.getByText("MX$400.00").first().waitFor();
  await page.getByRole("button", { name: /Go to payment/ }).click();
  await page.waitForURL(new RegExp(`localhost:${MOCK_PORT}/pagar/`));
  await page.getByRole("button", { name: /Tarjeta aprobada/ }).click();
  await page.waitForURL(/\/en\/order\//);
  await page.getByRole("heading", { name: "Paid" }).waitFor({ timeout: 15_000 });
  const [o] = await sql<{ locale: string; status: string }[]>`select locale, status from orders order by created_at desc limit 1`;
  assert.deepEqual({ ...o }, { locale: "en", status: "paid" });
  // El selector de idioma lleva al mismo pedido en español.
  const href = await page.getByRole("link", { name: /español/i }).getAttribute("href");
  assert.match(href ?? "", /^\/pedido\//);
  await page.context().close();
});

test("tarjeta rechazada y reintento con el mismo pedido", { skip }, async () => {
  const page = await newPage();
  await toCheckout(page, "Six");
  await fillDelivery(page);
  await accept(page);
  await payWith(page, /Tarjeta rechazada/);
  await waitFor(async () => (await lastOrder()).payment_status === "rejected", 10_000, "el rechazo");
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Pago no aprobado" }).waitFor();
  const first = await lastOrder();
  assert.equal(first.status, "pending");
  assert.equal(first.inventory_state, "reserved");
  await page.getByRole("link", { name: /Ir a pagar|Intentar de nuevo/ }).click();
  await page.getByRole("button", { name: /Tarjeta aprobada/ }).click();
  await page.getByRole("heading", { name: "Pagado" }).waitFor({ timeout: 15_000 });
  const again = await lastOrder();
  assert.equal(again.id, first.id);
  assert.equal(again.status, "paid");
  await page.context().close();
});

test("OXXO pendiente y luego pagado: la página se actualiza sola", { skip }, async () => {
  const page = await newPage();
  await toCheckout(page, "Six");
  await fillDelivery(page);
  await accept(page);
  await payWith(page, /OXXO/);
  await waitFor(async () => (await lastOrder()).payment_status === "pending", 10_000, "la ficha OXXO");
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText(/Ya generaste tu ficha de pago/).waitFor();
  const pays = (await (await fetch(`http://localhost:${MOCK_PORT}/pagos`)).json()) as { id: number; payment_type_id: string }[];
  const oxxo = pays.filter((p) => p.payment_type_id === "ticket").pop()!;
  await fetch(`http://localhost:${MOCK_PORT}/pagos/${oxxo.id}/estado`, { method: "POST", body: JSON.stringify({ status: "approved" }) });
  await page.getByRole("heading", { name: "Pagado" }).waitFor({ timeout: 25_000 });
  assert.equal((await lastOrder()).status, "paid");
  await page.context().close();
});

test("pago con monto distinto queda para revisión y no se da por pagado", { skip }, async () => {
  const page = await newPage();
  await toCheckout(page, "Six");
  await fillDelivery(page);
  await accept(page);
  await payWith(page, /monto distinto/);
  const o = await waitFor(async () => {
    const x = await lastOrder();
    return x.needs_review ? x : null;
  }, 10_000, "la marca de revisión");
  assert.equal(o.status, "pending");
  await page.context().close();
});

test("recoger en la cervecería con cupón: cobra con descuento y el negocio lo marca listo", { skip }, async () => {
  const page = await newPage();
  await toCheckout(page, "Six");
  await page.getByText("Paso por ella").click();
  await page.getByRole("heading", { name: "¿Quién pasa por ella?" }).waitFor();
  assert.equal(await page.getByLabel("Calle y número").count(), 0);
  await page.getByText("Av. de prueba 123").waitFor();
  await page.getByLabel("Nombre completo").fill("Prueba Recoge");
  await page.getByLabel(/Teléfono/).fill("6567654321");

  await page.getByRole("button", { name: /código de descuento/ }).click();
  await page.getByLabel("Código de descuento").fill("noexiste");
  await page.getByRole("button", { name: "Aplicar" }).click();
  await page.getByText(/Ese código no es válido/).waitFor();
  await page.getByRole("button", { name: "Quitar" }).click();
  await page.getByLabel("Código de descuento").fill("e2e10");
  await page.getByLabel("Código de descuento").press("Enter");
  await page.getByText("Código E2E10 aplicado.").waitFor();
  await accept(page);
  const s = await summary(page);
  assert.match(s, /Descuento \(E2E10\)\s+−\$35\.00/);
  assert.match(s, /\$315\.00/);

  await page.getByRole("button", { name: /Ir a pagar/ }).click();
  await page.waitForURL(new RegExp(`localhost:${MOCK_PORT}/pagar/`));
  assert.match(await page.locator("tr.total").innerText(), /\$315\.00/);
  await page.getByRole("button", { name: /Tarjeta aprobada/ }).click();
  await page.getByRole("heading", { name: "Pagado" }).waitFor({ timeout: 15_000 });
  const o = await lastOrder();
  assert.deepEqual(
    [o.fulfillment, o.discount_cents, o.shipping_cents, o.total_cents, o.coupon_code],
    ["pickup", 3500, 0, 31500, "E2E10"],
  );

  for (const status of ["preparing", "shipped"]) {
    const r = await fetch(`${BASE}/api/admin/orders/${o.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    assert.equal(r.status, 200);
  }
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Listo para recoger" }).waitFor();
  await page.context().close();
});

test("envío gratis al llegar al monto de la zona", { skip }, async () => {
  const page = await newPage();
  await toCheckout(page, "Caja de 12");
  await page.getByText("Tu envío va por la casa.").waitFor();
  assert.match(await summary(page), /Envío\s+Gratis/);
  await page.context().close();
});

test("webhook con firma falsa se rechaza", { skip }, async () => {
  const r = await fetch(`${BASE}/api/checkout/webhook?data.id=123&type=payment`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-request-id": "x", "x-signature": "ts=1,v1=deadbeef" },
    body: JSON.stringify({ type: "payment", data: { id: "123" } }),
  });
  assert.equal(r.status, 401);
});

test("panel: clave incorrecta, alta y pausa de cupón", { skip }, async () => {
  const page = await newPage(1280);
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await page.getByLabel("Clave de acceso").fill("clave-equivocada-123456");
  await page.keyboard.press("Enter");
  await page.getByText("Clave incorrecta.").waitFor();
  await page.getByLabel("Clave de acceso").fill(ADMIN_TOKEN);
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Tienda", exact: true }).click();
  await page.getByRole("heading", { name: "Cupones" }).waitFor();
  await page.getByRole("button", { name: "+ Nuevo cupón" }).click();
  await page.getByLabel("Código").fill("panel 50");
  await page.getByLabel("Tipo").selectOption("fixed");
  await page.getByLabel("Monto (MXN)").fill("50");
  await page.getByRole("button", { name: "Crear cupón" }).click();
  const card = page.locator("article", { has: page.getByRole("heading", { name: "PANEL50" }) });
  await card.waitFor();
  await card.getByRole("button", { name: "Pausar" }).click();
  await card.getByRole("button", { name: "Reactivar" }).waitFor();
  const [c] = await sql<{ active: boolean; value: number }[]>`select active, value from coupons where code = 'PANEL50'`;
  assert.deepEqual({ ...c }, { active: false, value: 5000 });
  // Inventario por pieza: bajar las botellas a 11 deja la caja de 12 agotada en la tienda.
  const bottle = page.locator("article", { has: page.getByRole("heading", { name: "Mezquite Stout 355 ml" }) });
  await bottle.getByLabel(/Existencias/).fill("11");
  await bottle.getByRole("button", { name: "Guardar" }).click();
  // Al guardar, el panel recarga y la tarjeta se vuelve a montar con el valor nuevo.
  await waitFor(async () => (await stock()).stock === 11, 10_000, "las existencias guardadas");
  // Libres = 11 − 6 apartadas por el pedido del escenario de monto distinto (sigue en pago).
  const fresh = page.locator("article", { has: page.getByRole("heading", { name: "Mezquite Stout 355 ml" }) });
  await waitFor(async () => (await fresh.getByLabel(/Existencias/).inputValue()) === "11", 10_000, "el valor en el panel");
  await fresh.getByText("Quedan 5").waitFor();
  const box = page.locator("article", { has: page.getByRole("heading", { name: "Mezquite Stout · Caja de 12" }) });
  await box.getByText("Agotado").waitFor();
  const r = await fetch(`${BASE}/api/checkout/quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines: [{ productId: "mezquite-stout-12", quantity: 1 }], zoneId: "cd-juarez" }),
  });
  assert.match(((await r.json()) as { quote: { message: string } }).quote.message, /Caja de 12/);

  // El cupón con el que se compró en la prueba anterior muestra su uso.
  const e2e = page.locator("article", { has: page.getByRole("heading", { name: "E2E10" }) });
  assert.match(await e2e.innerText(), /Pagados\s+1/);
  await page.context().close();
});

test("panel: recordar dispositivo, Face ID/huella (llave virtual), clave propia y sesiones", { skip }, async () => {
  const page = await newPage(390);
  const ctx = page.context();
  // Autenticador virtual de Chromium: hace las veces del Face ID del celular.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Entrar con Face ID o huella" }).waitFor();

  // Entrar con la llave maestra; "Recordar este dispositivo" viene marcado.
  assert.equal(await page.getByLabel("Recordar este dispositivo 30 días").isChecked(), true);
  await page.getByLabel("Clave de acceso").fill(ADMIN_TOKEN);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("heading", { name: "Resumen" }).waitFor();
  const cookie = (await ctx.cookies()).find((c: { name: string }) => c.name === "goat_admin");
  assert.ok(cookie, "cookie de sesión");
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, "Strict");
  const days = (cookie.expires * 1000 - Date.now()) / 86_400_000;
  assert.ok(days > 29 && days <= 30, `recordada 30 días (${days})`);

  // Al volver a abrir el panel ya no pide clave.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Resumen" }).waitFor();

  // Ajustes → activar Face ID / huella en este dispositivo.
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  await page.getByRole("heading", { name: "Face ID y huella" }).waitFor();
  await page.getByLabel("Nombre (opcional)").fill("iPhone de prueba");
  await page.getByRole("button", { name: "Activar en este dispositivo" }).click();
  await page.getByText(/^Listo\./).waitFor();
  await page.getByText("iPhone de prueba").waitFor();

  // Clave propia: con la llave maestra como clave actual.
  await page.getByLabel("Llave maestra").fill(ADMIN_TOKEN);
  await page.getByLabel("Clave nueva", { exact: true }).fill("cabra-negra-en-el-desierto");
  await page.getByLabel("Repite la clave nueva").fill("cabra-negra-en-el-desierto");
  await page.getByRole("button", { name: "Guardar clave" }).click();
  await page.getByText(/^Clave guardada\./).waitFor();
  const [pw] = await sql<{ hash: string }[]>`select hash from admin_password`;
  assert.match(pw.hash, /^scrypt\$/);

  // Salir y volver a entrar solo con Face ID / huella.
  await page.getByRole("button", { name: "Salir" }).click();
  await page.getByRole("button", { name: "Entrar con Face ID o huella" }).click();
  await page.getByRole("heading", { name: "Resumen" }).waitFor();
  const [last] = await sql<{ method: string }[]>`select method from admin_sessions order by id desc limit 1`;
  assert.equal(last.method, "passkey");
  const [key] = await sql<{ name: string; last_used_at: Date | null }[]>`select name, last_used_at from admin_passkeys`;
  assert.equal(key.name, "iPhone de prueba");
  assert.ok(key.last_used_at);

  // Otro dispositivo entra con la clave nueva, sin recordar (cookie de pestaña)…
  const other = await newPage(1280);
  await other.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await other.getByLabel("Recordar este dispositivo 30 días").uncheck();
  await other.getByLabel("Clave de acceso").fill("cabra-negra-en-el-desierto");
  await other.getByRole("button", { name: "Entrar", exact: true }).click();
  await other.getByRole("heading", { name: "Resumen" }).waitFor();
  const tabCookie = (await other.context().cookies()).find((c: { name: string }) => c.name === "goat_admin");
  assert.equal(tabCookie.expires, -1, "sin recordar: se borra al cerrar el navegador");

  // …y desde el primero se cierra a distancia.
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  await page.getByRole("button", { name: "Cerrar todos los demás" }).click();
  await waitFor(async () => (await sql`select 1 from admin_sessions`).length === 1, 10_000, "que se cierre la otra sesión");
  await other.getByRole("button", { name: "Actualizar" }).click();
  await other.getByLabel("Clave de acceso").waitFor();

  // Con la cookie, un cambio pedido desde otro sitio se rechaza.
  const sessionCookie = (await ctx.cookies()).find((c: { name: string }) => c.name === "goat_admin");
  const csrf = await fetch(`${BASE}/api/admin/sessions`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Cookie: `goat_admin=${sessionCookie.value}`, Origin: "https://malo.example" },
    body: JSON.stringify({ others: true }),
  });
  assert.equal(csrf.status, 403);

  await other.context().close();
  await ctx.close();
});
