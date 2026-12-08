/**
 * Acceso al panel: clave propia (scrypt), nombre del dispositivo, candado de origen y, contra Postgres
 * (TEST_DATABASE_URL), el ciclo completo de sesiones con las rutas reales.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { hashPassword, passwordProblem, verifyPassword } from "../lib/admin-auth/password.ts";
import { deviceLabel } from "../lib/admin-auth/device.ts";

const url = process.env.TEST_DATABASE_URL;
const skip = !url && "sin TEST_DATABASE_URL";
const MASTER = "llave-maestra-de-prueba-0123456789";
process.env.ADMIN_TOKEN = MASTER;
if (url) process.env.DATABASE_URL = url;

let sql: postgres.Sql;
before(async () => {
  if (!url) return;
  sql = postgres(url, { prepare: false, max: 2, onnotice: () => {} });
  await sql`delete from admin_sessions`;
  await sql`delete from admin_password`;
  await sql`delete from rate_limits where key like 'admin-fail:%'`;
});
after(async () => {
  if (!url) return;
  await sql`delete from admin_sessions`;
  await sql`delete from admin_password`;
  await sql`delete from rate_limits where key like 'admin-fail:%'`;
  await sql.end();
  const { db } = await import("../lib/db/index.ts");
  await db().end();
});

test("clave: scrypt con sal, verifica la buena y rechaza la mala", async () => {
  const h1 = await hashPassword("cabra-negra-en-el-desierto");
  const h2 = await hashPassword("cabra-negra-en-el-desierto");
  assert.match(h1, /^scrypt\$32768\$8\$1\$/);
  assert.notEqual(h1, h2, "cada hash lleva su sal");
  assert.equal(await verifyPassword("cabra-negra-en-el-desierto", h1), true);
  assert.equal(await verifyPassword("cabra-negra-en-el-desiertO", h1), false);
  assert.equal(await verifyPassword("x", "basura"), false);
  assert.equal(await verifyPassword("x", "scrypt$99999999$8$1$aa$bb"), false, "parámetros absurdos no se ejecutan");
});

test("clave: reglas de una clave nueva", () => {
  assert.match(passwordProblem("corta", null)!, /al menos 10/);
  assert.match(passwordProblem("aaaaaaaaaaaa", null)!, /fácil/);
  assert.match(passwordProblem("1234567890abc", null)!, /fácil/);
  assert.match(passwordProblem(MASTER, MASTER)!, /maestra/);
  assert.equal(passwordProblem("cabra-negra-en-el-desierto", MASTER), null);
});

test("dispositivo: nombre legible desde el user-agent", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  assert.equal(deviceLabel(iphone), "iPhone · Safari");
  assert.equal(deviceLabel(android), "Android · Chrome");
  assert.equal(deviceLabel("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131 Safari/537.36 Edg/131"), "Windows · Edge");
  assert.equal(deviceLabel(null), "Dispositivo");
});

test("origen: con cookie, un cambio solo vale desde el mismo sitio", async () => {
  const { sameOrigin } = await import("../lib/admin-auth/session.ts");
  const req = (method: string, headers: Record<string, string>) => new Request("https://goat.mx/api/admin/x", { method, headers });
  assert.equal(sameOrigin(req("GET", { origin: "https://malo.com" })), true, "leer no cambia nada");
  assert.equal(sameOrigin(req("POST", { origin: "https://goat.mx", host: "goat.mx" })), true);
  assert.equal(sameOrigin(req("POST", { origin: "https://malo.com", host: "goat.mx" })), false);
  assert.equal(sameOrigin(req("POST", { "sec-fetch-site": "cross-site", host: "goat.mx" })), false);
  assert.equal(sameOrigin(req("POST", { host: "goat.mx" })), false, "sin Origin ni Sec-Fetch-Site no se confía");
});

// ---------- Con base de datos (las rutas HTTP se prueban en e2e/checkout.e2e.ts) ----------

const reqWith = (cookie?: string) =>
  new Request("https://goat.mx/api/admin/session", {
    headers: {
      "x-forwarded-proto": "https",
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1",
      ...(cookie ? { cookie } : {}),
    },
  });
const cookieOf = (setCookie: string) => setCookie.split(";")[0];

test("sesiones: cookie segura, solo el hash en la base, vencen y se cierran a distancia", { skip }, async () => {
  const s = await import("../lib/admin-auth/session.ts");
  assert.equal(await s.findSession(reqWith()), null);
  assert.equal(await s.findSession(reqWith("__Host-goat_admin=no-valida")), null);

  const setA = await s.createSession(reqWith(), "master", true);
  assert.match(setA, /^__Host-goat_admin=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=2592000$/);
  const setB = await s.createSession(reqWith(), "password", false);
  assert.doesNotMatch(setB, /Max-Age/, "sin recordar: cookie de pestaña");
  const a = cookieOf(setA);
  const b = cookieOf(setB);

  const [row] = await sql<{ token_hash: string; label: string }[]>`select token_hash, label from admin_sessions where method = 'master'`;
  assert.notEqual(row.token_hash, a.split("=")[1], "en la base solo el hash");
  assert.equal(row.label, "iPhone · Safari");
  const [tab] = await sql<{ hours: number }[]>`
    select round(extract(epoch from expires_at - now()) / 3600)::int as hours from admin_sessions where method = 'password'`;
  assert.equal(tab.hours, 12);

  const sa = await s.findSession(reqWith(a));
  assert.equal(sa?.method, "master");
  assert.equal((await s.findSession(reqWith(b)))?.method, "password");
  // En http local la cookie se llama distinto: la de https no se acepta ahí.
  assert.equal(await s.findSession(new Request("http://localhost/x", { headers: { cookie: a } })), null);

  const list = await s.listSessions(sa!.id);
  assert.equal(list.length, 2);
  assert.equal(list.filter((x) => x.current).length, 1);

  assert.equal(await s.deleteOtherSessions(sa!.id), 1);
  assert.equal(await s.findSession(reqWith(b)), null, "cerrada a distancia");

  await sql`update admin_sessions set expires_at = now() - interval '1 minute'`;
  assert.equal(await s.findSession(reqWith(a)), null, "vencida");
  await s.endSession(reqWith(a));
  assert.equal((await sql`select 1 from admin_sessions`).length, 0);
  assert.match(s.clearSessionCookie(reqWith()), /Max-Age=0/);
});
