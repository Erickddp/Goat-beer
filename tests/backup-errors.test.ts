/** Respaldos (cifrado, orden de carga, estado) y avisos de error (limpieza de datos, huellas, textos). Puras. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BackupKeyError, decryptBackup, encryptBackup, isBackupFile } from "../lib/backup/crypto.ts";
import { loadOrder, parseBackup } from "../lib/backup/dump.ts";
import { backupWarning, NO_BACKUP } from "../lib/backup/status.ts";
import { fingerprintOf, scrubPath, scrubText, shouldAlert } from "../lib/observability/scrub.ts";
import { backupFailedText, dailyDigestText, errorAlertText } from "../lib/notify/messages.ts";

const KEY = "una-frase-larga-de-prueba-123456";

test("respaldo: cifra y descifra igual; el archivo no deja ver el contenido", () => {
  const plain = Buffer.from(JSON.stringify({ customer_phone: "5216561234567", name: "Ana" }));
  const enc = encryptBackup(plain, KEY);
  assert.ok(isBackupFile(enc));
  assert.ok(!enc.includes(Buffer.from("6561234567")) && !enc.includes(Buffer.from("Ana")));
  assert.deepEqual(decryptBackup(enc, KEY), plain);
  // Cada respaldo usa sal e iv nuevos.
  assert.notDeepEqual(encryptBackup(plain, KEY), enc);
});

test("respaldo: llave equivocada, archivo alterado o llave corta → error claro", () => {
  const enc = encryptBackup(Buffer.from("hola"), KEY);
  assert.throws(() => decryptBackup(enc, `${KEY}x`), BackupKeyError);
  const bad = Buffer.from(enc);
  bad[bad.length - 1] ^= 1;
  assert.throws(() => decryptBackup(bad, KEY), BackupKeyError);
  assert.throws(() => decryptBackup(Buffer.from("no soy un respaldo"), KEY), /No es un archivo/);
  assert.throws(() => encryptBackup(Buffer.from("x"), "corta"), BackupKeyError);
});

test("respaldo: orden de carga respeta llaves foráneas", () => {
  const deps = new Map([
    ["order_items", new Set(["orders", "products"])],
    ["orders", new Set(["delivery_zones"])],
    ["products", new Set(["beers", "products"])], // auto-referencia no bloquea
  ]);
  const order = loadOrder(["order_items", "orders", "products", "beers", "delivery_zones"], deps);
  const at = (t: string) => order.indexOf(t);
  assert.equal(order.length, 5);
  assert.ok(at("beers") < at("products") && at("products") < at("order_items"));
  assert.ok(at("delivery_zones") < at("orders") && at("orders") < at("order_items"));
  // Un ciclo no cuelga: sale todo igual.
  assert.equal(loadOrder(["a", "b"], new Map([["a", new Set(["b"])], ["b", new Set(["a"])]])).length, 2);
});

test("respaldo: parseBackup rechaza otros formatos", () => {
  assert.throws(() => parseBackup('{"hola":1}'), /formato/);
  const doc = parseBackup('{"format":"goat-backup","version":1,"createdAt":"x","migrations":[],"tables":{}}');
  assert.equal(doc.format, "goat-backup");
});

test("respaldo: aviso en el resumen si falló, si no hay o si es viejo", () => {
  const now = new Date("2026-12-05T15:00:00Z");
  assert.equal(backupWarning(NO_BACKUP, false, now), null, "sin llave configurada no se molesta");
  assert.match(backupWarning(NO_BACKUP, true, now)!, /Todavía no hay/);
  assert.match(backupWarning({ ...NO_BACKUP, ok: false, error: "Blob 500" }, true, now)!, /falló: Blob 500/);
  assert.equal(backupWarning({ ...NO_BACKUP, ok: true, lastOkAt: "2026-12-05T09:37:00Z" }, true, now), null);
  assert.match(backupWarning({ ...NO_BACKUP, ok: true, lastOkAt: "2026-12-03T09:37:00Z" }, true, now)!, /hace 53 h/);
});

test("errores: se quitan teléfonos, correos, tokens y contraseñas", () => {
  const raw =
    'connect postgres://goat:SuperSecreta@db.x.supabase.co:6543/postgres fallo para ana.r@gmail.com tel +52 656 123 4567 ' +
    "Bearer APP_USR-1234567890-abcdef token=abc123def456ghi /pedido/9f3c2a1b4d5e6f708192a3b4c5d6e7f8";
  const s = scrubText(raw);
  for (const leak of ["SuperSecreta", "ana.r@gmail.com", "123 4567", "APP_USR-1234567890", "abc123def456ghi", "9f3c2a1b4d5e6f708192a3b4c5d6e7f8"]) {
    assert.ok(!s.includes(leak), `se filtró ${leak}: ${s}`);
  }
  assert.match(s, /postgres:\/\/\*\*\*@db\.x\.supabase\.co/);
  assert.match(s, /\*\*\*67/, "deja ver los últimos 2 dígitos del teléfono");
  assert.equal(scrubText("x".repeat(900)).length, 500);
});

test("errores: la ruta pierde el token del pedido y la query", () => {
  assert.equal(scrubPath("/pedido/abc123?payment_id=99"), "/pedido/[token]");
  assert.equal(scrubPath("/api/orders/abc123/review"), "/api/orders/[token]/review");
  assert.equal(scrubPath("/tienda/mezquite?utm=x"), "/tienda/mezquite");
  assert.equal(scrubPath(null), null);
});

test("errores: la huella agrupa el mismo problema aunque cambien números e ids", () => {
  const a = fingerprintOf("server", "webhook", "/api/x", "Timeout tras 8001 ms en pedido 3f2a1b4c-1111-2222-3333-444455556666");
  const b = fingerprintOf("server", "webhook", "/api/x", "timeout tras 8003 ms en pedido 9e8d7c6b-aaaa-bbbb-cccc-ddddeeeeffff");
  assert.equal(a, b);
  assert.notEqual(a, fingerprintOf("server", "checkout", "/api/x", "Timeout tras 8001 ms"));
});

test("errores: cuándo avisar (primera vez, recordatorio, umbral del navegador)", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  assert.ok(shouldAlert({ count: 1, lastAlertAt: null, source: "server" }, now, 60, 3));
  assert.ok(!shouldAlert({ count: 5, lastAlertAt: ago(10), source: "server" }, now, 60, 3), "silencio tras avisar");
  assert.ok(shouldAlert({ count: 50, lastAlertAt: ago(61), source: "job" }, now, 60, 3), "recordatorio si sigue");
  assert.ok(!shouldAlert({ count: 2, lastAlertAt: null, source: "client" }, now, 60, 3));
  assert.ok(shouldAlert({ count: 3, lastAlertAt: null, source: "client" }, now, 60, 3));
});

test("avisos: texto de error, de respaldo fallido y resumen diario con salud del sitio", () => {
  const t = errorAlertText(
    { source: "server", scope: "checkout", message: "connect <ECONNREFUSED>", path: "/api/checkout", count: 1, firstSeen: new Date(), reminder: false },
    "https://x.mx/admin",
  );
  assert.match(t, /Error en el sitio/);
  assert.match(t, /servidor · <code>\/api\/checkout<\/code>/);
  assert.match(t, /&lt;ECONNREFUSED&gt;/, "escapa HTML para Telegram");
  const r = errorAlertText(
    { source: "job", scope: "cron", message: "x", path: null, count: 12, firstSeen: new Date(Date.now() - 3 * 3_600_000), reminder: true },
    "https://x.mx/admin",
  );
  assert.match(r, /Sigue fallando<\/b> \(12 veces\)/);
  assert.match(r, /Desde hace 3 h/);
  assert.match(backupFailedText("Blob 503", "https://x.mx/admin"), /respaldo de hoy falló/);

  const base = { paid24h: { count: 0, totalCents: 0 }, toFulfill: 0, stuck: [], needsReview: 0, adminUrl: "https://x.mx/admin" };
  assert.equal(dailyDigestText(base), null);
  const d = dailyDigestText({ ...base, openErrors: 2, backupWarning: "El último respaldo falló: x" })!;
  assert.match(d, /Errores sin revisar en el sitio: <b>2<\/b>/);
  assert.match(d, /💾 El último respaldo falló/);
});
