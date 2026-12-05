/**
 * Simulador local de Mercado Pago (Checkout Pro) para probar la compra sin credenciales.
 * Solo para desarrollo: imita las dos rutas que usa el sitio y manda el webhook firmado.
 *
 *   npm run mp:mock                      # escucha en http://localhost:4010
 *   MP_API_URL=http://localhost:4010 MP_ACCESS_TOKEN=TEST-local MP_WEBHOOK_SECRET=secreto-local \
 *   CHECKOUT_MODE=mercadopago npm run dev
 *
 * Rutas que imita:
 *   POST /checkout/preferences   → { id, init_point }  (init_point apunta a la pantalla de pago simulada)
 *   GET  /v1/payments/:id        → el pago, como lo devuelve Mercado Pago
 * Rutas propias del simulador:
 *   GET  /pagar/:prefId          → pantalla para elegir el resultado (aprobado, rechazado, OXXO pendiente…)
 *   POST /pagar/:prefId          → crea el pago, manda el webhook y regresa al sitio (back_urls)
 *   POST /pagos/:id/estado       → { status } cambia un pago existente (OXXO pagado, reembolso, contracargo) y avisa
 *   GET  /pagos                  → lista de pagos simulados (JSON)
 *
 * Variables: MP_MOCK_PORT (4010), MP_WEBHOOK_SECRET (firma igual que Mercado Pago),
 * MP_MOCK_WEBHOOK_DELAY_MS (300; con valor alto se prueba que /pedido confirme el pago al regresar).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHmac, randomUUID } from "node:crypto";

const PORT = Number(process.env.MP_MOCK_PORT ?? 4010);
const SECRET = process.env.MP_WEBHOOK_SECRET ?? "";
const DELAY = Number(process.env.MP_MOCK_WEBHOOK_DELAY_MS ?? 300);
const BASE = `http://localhost:${PORT}`;

interface Item {
  id: string;
  title: string;
  quantity: number;
  unit_price: number;
}
interface Preference {
  id: string;
  items: Item[];
  external_reference: string;
  notification_url: string;
  back_urls: { success: string; pending: string; failure: string };
  expiration_date_to?: string;
}
interface Payment {
  id: number;
  status: string;
  status_detail: string;
  external_reference: string;
  transaction_amount: number;
  currency_id: string;
  payment_type_id: string;
  date_of_expiration: string | null;
  date_approved: string | null;
  preference_id: string;
}

const preferences = new Map<string, Preference>();
const payments = new Map<number, Payment>();
// Únicos aunque se reinicie el simulador (en Mercado Pago real los ids nunca se repiten).
let nextPaymentId = Math.floor(Date.now() / 1000) * 100;

const OUTCOMES = {
  approved: { status: "approved", detail: "accredited", type: "credit_card", label: "Tarjeta aprobada", back: "success" },
  rejected: { status: "rejected", detail: "cc_rejected_insufficient_amount", type: "credit_card", label: "Tarjeta rechazada (fondos insuficientes)", back: "failure" },
  oxxo: { status: "pending", detail: "pending_waiting_payment", type: "ticket", label: "OXXO: ficha generada (pendiente)", back: "pending" },
  spei: { status: "pending", detail: "pending_waiting_transfer", type: "bank_transfer", label: "SPEI: esperando transferencia", back: "pending" },
  wrong_amount: { status: "approved", detail: "accredited", type: "credit_card", label: "Aprobado con monto distinto (debe ir a revisión)", back: "success" },
} as const;
type Outcome = keyof typeof OUTCOMES;

const total = (p: Preference) => Math.round(p.items.reduce((s, i) => s + i.unit_price * i.quantity, 0) * 100) / 100;

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/** Manda la notificación como Mercado Pago: cuerpo mínimo + x-signature sobre id, request-id y ts. */
async function notify(pref: Preference, payment: Payment) {
  const requestId = randomUUID();
  const ts = String(Math.floor(Date.now() / 1000));
  const dataId = String(payment.id);
  const url = new URL(pref.notification_url);
  url.searchParams.set("data.id", dataId);
  url.searchParams.set("type", "payment");
  const headers: Record<string, string> = { "Content-Type": "application/json", "x-request-id": requestId };
  if (SECRET) {
    const v1 = createHmac("sha256", SECRET).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest("hex");
    headers["x-signature"] = `ts=${ts},v1=${v1}`;
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "payment.updated", type: "payment", data: { id: dataId } }),
    });
    console.log(`→ webhook pago ${dataId} (${payment.status}): ${res.status} ${await res.text()}`);
  } catch (err) {
    console.error(`→ webhook pago ${dataId} falló:`, (err as Error).message);
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function payPage(pref: Preference): string {
  const rows = pref.items
    .map((i) => `<tr><td>${i.quantity} × ${esc(i.title)}</td><td>$${(i.unit_price * i.quantity).toFixed(2)}</td></tr>`)
    .join("");
  const buttons = (Object.keys(OUTCOMES) as Outcome[])
    .map((k) => `<button name="outcome" value="${k}">${OUTCOMES[k].label}</button>`)
    .join("");
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mercado Pago (simulado)</title>
<style>body{font:16px system-ui;max-width:480px;margin:2rem auto;padding:0 1rem;background:#f5f5f5;color:#222}
.card{background:#fff;border-radius:12px;padding:1.5rem;box-shadow:0 2px 8px #0001}h1{font-size:1.1rem;color:#009ee3}
table{width:100%;border-collapse:collapse;margin:1rem 0}td{padding:.4rem 0;border-bottom:1px solid #eee}td+td{text-align:right}
.total{font-weight:700;font-size:1.2rem}button{display:block;width:100%;margin:.5rem 0;padding:.9rem;border:0;border-radius:8px;background:#009ee3;color:#fff;font-size:1rem;cursor:pointer}
button[value=rejected],button[value=wrong_amount]{background:#666}.warn{font-size:.8rem;color:#a00}</style>
<div class="card"><h1>Mercado Pago · SIMULADOR LOCAL</h1><p class="warn">Solo pruebas. No se cobra nada.</p>
<table>${rows}<tr class="total"><td>Total</td><td>$${total(pref).toFixed(2)} MXN</td></tr></table>
<form method="post">${buttons}</form></div></html>`;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", BASE);
  const path = url.pathname;
  try {
    if (req.method === "POST" && path === "/checkout/preferences") {
      if (!req.headers.authorization?.startsWith("Bearer ")) return json(res, 401, { message: "unauthorized" });
      const body = JSON.parse(await readBody(req)) as Omit<Preference, "id">;
      const id = `pref-${randomUUID().slice(0, 8)}`;
      preferences.set(id, { ...body, id });
      console.log(`preferencia ${id}: pedido ${body.external_reference}, $${total({ ...body, id })}`);
      return json(res, 201, { id, init_point: `${BASE}/pagar/${id}` });
    }

    const payMatch = /^\/v1\/payments\/(\d+)$/.exec(path);
    if (req.method === "GET" && payMatch) {
      if (!req.headers.authorization?.startsWith("Bearer ")) return json(res, 401, { message: "unauthorized" });
      const p = payments.get(Number(payMatch[1]));
      return p ? json(res, 200, p) : json(res, 404, { message: "Payment not found" });
    }

    const prefMatch = /^\/pagar\/([\w-]+)$/.exec(path);
    if (prefMatch) {
      const pref = preferences.get(prefMatch[1]);
      if (!pref) return json(res, 404, { message: "preferencia no encontrada" });
      if (req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(payPage(pref));
      }
      const form = new URLSearchParams(await readBody(req));
      const outcome = (form.get("outcome") ?? "approved") as Outcome;
      const o = OUTCOMES[outcome] ?? OUTCOMES.approved;
      const amount = outcome === "wrong_amount" ? Math.max(1, total(pref) - 100) : total(pref);
      const payment: Payment = {
        id: nextPaymentId++,
        status: o.status,
        status_detail: o.detail,
        external_reference: pref.external_reference,
        transaction_amount: amount,
        currency_id: "MXN",
        payment_type_id: o.type,
        date_of_expiration: o.status === "pending" ? new Date(Date.now() + 3 * 86_400_000).toISOString() : null,
        date_approved: o.status === "approved" ? new Date().toISOString() : null,
        preference_id: pref.id,
      };
      payments.set(payment.id, payment);
      console.log(`pago ${payment.id}: ${outcome} ($${amount})`);
      setTimeout(() => void notify(pref, payment), DELAY);

      const back = new URL(pref.back_urls[o.back]);
      back.searchParams.set("payment_id", String(payment.id));
      back.searchParams.set("status", payment.status);
      back.searchParams.set("collection_status", payment.status);
      back.searchParams.set("external_reference", pref.external_reference);
      back.searchParams.set("preference_id", pref.id);
      res.writeHead(303, { Location: back.toString() });
      return res.end();
    }

    const stateMatch = /^\/pagos\/(\d+)\/estado$/.exec(path);
    if (req.method === "POST" && stateMatch) {
      const p = payments.get(Number(stateMatch[1]));
      if (!p) return json(res, 404, { message: "pago no encontrado" });
      const { status } = JSON.parse(await readBody(req)) as { status: string };
      p.status = status;
      if (status === "approved") p.date_approved = new Date().toISOString();
      const pref = preferences.get(p.preference_id)!;
      await notify(pref, p);
      return json(res, 200, p);
    }

    if (req.method === "GET" && path === "/pagos") return json(res, 200, [...payments.values()]);
    json(res, 404, { message: "ruta no simulada" });
  } catch (err) {
    console.error(err);
    json(res, 500, { message: (err as Error).message });
  }
});

server.listen(PORT, () => {
  console.log(`Mercado Pago simulado en ${BASE} (firma ${SECRET ? "activada" : "desactivada"}, webhook a ${DELAY} ms)`);
});
