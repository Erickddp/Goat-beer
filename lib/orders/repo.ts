import "server-only";
/**
 * Pedidos en Postgres: creación con apartado de inventario, transiciones de estado,
 * pagos de Mercado Pago y consultas. Todo cambio de estado pasa por `transitionTx`,
 * que aplica el efecto en inventario y deja rastro en `order_events`.
 *
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { randomBytes } from "node:crypto";
import type postgres from "postgres";
import { db } from "../db/index.ts";
import { config } from "../config.ts";
import type { CartLine } from "../cart/types.ts";
import type { PriceTier } from "../catalog/tiers.ts";
import type { ValidOrderInput } from "./validate.ts";
import {
  quoteOrder,
  stockNeeds,
  unitsAvailable,
  type StockComponent,
  type CouponRejection,
  type CouponRule,
  type DeliveryZone,
  type PricedProduct,
  type Quote,
  type QuoteError,
} from "./pricing.ts";
import {
  canTransition,
  inventoryEffect,
  isPaidLike,
  nextInventoryState,
  type InventoryState,
  type OrderStatus,
} from "./status.ts";
import type { MpPayment } from "../payments/mercadopago.ts";
import { EFFECTIVE_STATUS } from "../catalog/sql.ts";
import { readStoreStatus } from "../settings.ts";

type Tx = postgres.TransactionSql;
type Source = "checkout" | "webhook" | "admin" | "cron" | "return";
export type PaymentProvider = "mercadopago" | "manual";

export interface OrderRow {
  id: string;
  public_token: string;
  status: OrderStatus;
  inventory_state: InventoryState;
  client_hash: string | null;
  subtotal_cents: number;
  shipping_cents: number;
  total_cents: number;
  currency: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  /** Al recoger, `street`/`postalCode` van vacíos y `neighborhood` lleva el nombre del punto de recogida. */
  address: { street: string; neighborhood: string; postalCode: string; references: string | null };
  zone_id: string | null;
  fulfillment: "delivery" | "pickup";
  discount_cents: number;
  coupon_code: string | null;
  coupon_released: boolean;
  notes: string | null;
  payment_provider: PaymentProvider | null;
  payment_id: string | null;
  payment_status: string | null;
  payment_url: string | null;
  reserved_until: Date | null;
  paid_at: Date | null;
  notified_at: Date | null;
  needs_review: boolean;
  locale: "es" | "en";
  created_at: Date;
  updated_at: Date;
}

export interface OrderItemRow {
  product_id: string;
  product_name: string;
  unit_price_cents: number;
  quantity: number;
}

export type OrderWithItems = OrderRow & { items: OrderItemRow[] };

/** Token de 32 caracteres base64url (192 bits): no adivinable. */
export const newPublicToken = () => randomBytes(24).toString("base64url");

// ------------------------------------------------------------------ lectura

async function itemsOf(sql: postgres.Sql | Tx, orderId: string) {
  return sql<OrderItemRow[]>`
    select product_id, product_name, unit_price_cents, quantity
    from order_items where order_id = ${orderId} order by line_no`;
}

export async function getOrderByToken(token: string): Promise<OrderWithItems | null> {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const sql = db();
  const [order] = await sql<OrderRow[]>`select * from orders where public_token = ${token}`;
  if (!order) return null;
  return { ...order, items: await itemsOf(sql, order.id) };
}

export async function getOrderById(id: string): Promise<OrderWithItems | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sql = db();
  const [order] = await sql<OrderRow[]>`select * from orders where id = ${id}`;
  if (!order) return null;
  return { ...order, items: await itemsOf(sql, order.id) };
}

export async function listOrders(opts: {
  status?: OrderStatus;
  /** Varios estados a la vez (p. ej. "por atender" = paid + preparing). */
  statuses?: OrderStatus[];
  needsReview?: boolean;
  limit?: number;
  before?: Date;
  /** Nombre, teléfono o número de pedido (los primeros 6 caracteres del id). */
  search?: string;
}) {
  const sql = db();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  // Comodines de LIKE escapados: "%" o "_" se buscan tal cual.
  const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;
  const search = opts.search?.trim() ?? "";
  const digits = /^[\d\s()+-]+$/.test(search) ? search.replace(/\D/g, "") : "";
  const number = search.replace(/^#/, "").toLowerCase();
  return sql<(OrderRow & { item_count: number })[]>`
    select o.*, coalesce((select sum(quantity) from order_items i where i.order_id = o.id), 0)::int as item_count
    from orders o
    where true
      ${opts.status ? sql`and o.status = ${opts.status}` : sql``}
      ${opts.statuses?.length ? sql`and o.status = any(${opts.statuses})` : sql``}
      ${opts.needsReview ? sql`and o.needs_review` : sql``}
      ${opts.before ? sql`and o.created_at < ${opts.before}` : sql``}
      ${
        search
          ? sql`and (o.customer_name ilike ${like(search)}
              ${digits.length >= 4 ? sql`or o.customer_phone like ${like(digits)}` : sql``}
              ${/^[0-9a-f]{3,8}$/.test(number) ? sql`or o.id::text like ${`${number}%`}` : sql``})`
          : sql``
      }
    order by o.created_at desc
    limit ${limit}`;
}

/** Quita (o pone) la marca de revisión de un pedido. Devuelve false si no existe. */
export async function setNeedsReview(orderId: string, value: boolean): Promise<boolean> {
  if (!UUID_RE.test(orderId)) return false; // la columna es uuid: un id raro daría error 500
  const r = await db()`update orders set needs_review = ${value}, updated_at = now() where id = ${orderId}`;
  return r.count > 0;
}

/** Conteo por estado y pedidos por revisar, para el panel. */
export async function orderCounts() {
  const rows = await db()<{ status: OrderStatus; n: number }[]>`
    select status, count(*)::int as n from orders group by status`;
  const [review] = await db()<{ n: number }[]>`select count(*)::int as n from orders where needs_review`;
  return { byStatus: Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<OrderStatus, number>>, review: review.n };
}

export async function getOrderEvents(orderId: string) {
  return db()<{ from_status: string | null; to_status: string; source: string; note: string | null; created_at: Date }[]>`
    select from_status, to_status, source, note, created_at
    from order_events where order_id = ${orderId} order by created_at, id`;
}

export interface ZoneRow {
  id: string;
  name: string;
  kind: "delivery" | "pickup";
  shipping_cents: number | null;
  min_order_cents: number | null;
  min_units: number | null;
  free_shipping_from_cents: number | null;
  details: string | null;
  active: boolean;
}

export async function listActiveZones() {
  return db()<ZoneRow[]>`
    select id, name, kind, shipping_cents, min_order_cents, min_units, free_shipping_from_cents, details, active
    from delivery_zones where active order by sort_order, name`;
}

export const toDeliveryZone = (z: ZoneRow): DeliveryZone => ({
  id: z.id,
  name: z.name,
  kind: z.kind,
  shippingCents: z.shipping_cents,
  minOrderCents: z.min_order_cents,
  minUnits: z.min_units,
  freeShippingFromCents: z.free_shipping_from_cents,
  active: z.active,
});

// ------------------------------------------------------------------ cupones

interface CouponRow {
  code: string;
  kind: CouponRule["kind"];
  value: number;
  min_subtotal_cents: number;
  max_uses: number | null;
  uses: number;
  once_per_customer: boolean;
  starts_at: Date | null;
  ends_at: Date | null;
  active: boolean;
}

/**
 * Revisa un cupón: existe, activo, dentro de fechas, con usos y (si se da teléfono) no usado antes por esa persona.
 * Con `lock` bloquea la fila para contar el uso sin carreras.
 */
async function loadCoupon(
  tx: Tx,
  code: string,
  phone: string | null,
  lock: boolean,
): Promise<CouponRule | { rejected: CouponRejection }> {
  const [c] = lock
    ? await tx<CouponRow[]>`select * from coupons where code = ${code} for update`
    : await tx<CouponRow[]>`select * from coupons where code = ${code}`;
  if (!c) return { rejected: "not_found" };
  if (!c.active) return { rejected: "inactive" };
  const now = Date.now();
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return { rejected: "not_started" };
  if (c.ends_at && new Date(c.ends_at).getTime() < now) return { rejected: "expired" };
  if (c.max_uses !== null && c.uses >= c.max_uses) return { rejected: "exhausted" };
  if (phone && c.once_per_customer) {
    const [used] = await tx<{ n: number }[]>`
      select count(*)::int as n from orders
      where coupon_code = ${code} and customer_phone = ${phone}
        and status not in ('expired', 'cancelled', 'rejected')`;
    if (used.n > 0) return { rejected: "already_used" };
  }
  return { code: c.code, kind: c.kind, value: c.value, minSubtotalCents: c.min_subtotal_cents };
}

// ------------------------------------------------------------------ cotización

/**
 * Lee catálogo, componentes, inventario por pieza y zona dentro de la transacción.
 * Con `lock`, bloquea las piezas de inventario que toca el carrito (en orden, para no trabarse) y evita sobreventa.
 */
async function loadForQuote(tx: Tx, lines: readonly CartLine[], zoneId: string, lock: boolean) {
  const ids = [...new Set(lines.map((l) => l.productId))].sort();
  const compRows = await tx<{ product_id: string; item_id: string; quantity: number }[]>`
    select product_id, item_id, quantity from product_components where product_id = any(${ids})`;
  const components = new Map<string, StockComponent[]>();
  for (const r of compRows) {
    const list = components.get(r.product_id) ?? [];
    list.push({ itemId: r.item_id, quantity: r.quantity });
    components.set(r.product_id, list);
  }
  // Paquetes armables: opciones permitidas; las piezas elegidas también se bloquean.
  const mixRows = await tx<{ product_id: string; item_id: string; label: string }[]>`
    select m.product_id, m.item_id, m.label from product_mix_options m left join beers b on b.id = m.beer_id
    where m.product_id = any(${ids}) and coalesce(b.status, 'available') = 'available'
    order by m.sort_order, m.label`;
  const chosen = lines.flatMap((l) => (l.mix ? Object.keys(l.mix) : []));
  const itemIds = [...new Set([...compRows.map((r) => r.item_id), ...chosen])].sort();
  const items = lock
    ? await tx<{ id: string; stock: number | null; reserved: number }[]>`
        select id, stock, reserved from inventory_items where id = any(${itemIds}) order by id for update`
    : await tx<{ id: string; stock: number | null; reserved: number }[]>`
        select id, stock, reserved from inventory_items where id = any(${itemIds})`;
  const free = new Map(items.map((r) => [r.id, r.stock === null ? null : r.stock - r.reserved]));

  const prods = await tx<{ id: string; name: string; price_cents: number | null; status: string; price_tiers: PriceTier[]; mix_size: number | null; units_per_pack: number }[]>`
    select p.id, p.name, p.units_per_pack, p.price_cents, ${tx.unsafe(EFFECTIVE_STATUS)} as status, p.price_tiers, p.mix_size
    from products p left join beers b on b.id = p.beer_id where p.id = any(${ids})`;
  const catalog: PricedProduct[] = prods.map((p) => ({
    id: p.id,
    name: p.name,
    priceCents: p.price_cents,
    status: p.status,
    available: p.mix_size ? null : unitsAvailable(components.get(p.id), free),
    priceTiers: p.price_tiers,
    unitsPerPack: p.units_per_pack,
    mix: p.mix_size
      ? { size: p.mix_size, options: mixRows.filter((m) => m.product_id === p.id).map((m) => ({ id: m.item_id, label: m.label })) }
      : null,
  }));

  const [z] = await tx<ZoneRow[]>`
    select id, name, kind, shipping_cents, min_order_cents, min_units, free_shipping_from_cents, details, active
    from delivery_zones where id = ${zoneId}`;
  return { catalog, zone: z ? toDeliveryZone(z) : null, zoneRow: z ?? null, stock: { components, free } };
}

/** Cotiza sin apartar nada (para mostrar el total antes de pagar). El cupón se revisa sin teléfono. */
export async function quote(lines: readonly CartLine[], zoneId: string, couponCode: string | null = null): Promise<Quote> {
  return db().begin(async (tx) => {
    const store = await readStoreStatus(tx);
    if (store.paused) return { ok: false as const, errors: [{ code: "store_paused" as const, message: store.message }] };
    const { catalog, zone, stock } = await loadForQuote(tx, lines, zoneId, false);
    const coupon = couponCode ? await loadCoupon(tx, couponCode, null, false) : null;
    return quoteOrder(lines, catalog, zone, coupon, stock);
  });
}

// ------------------------------------------------------------------ creación

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CreateOrderResult =
  | { ok: true; order: OrderRow; reused: boolean }
  | { ok: false; errors: QuoteError[] };

/**
 * Crea el pedido `pending` con precios del servidor y aparta inventario, en una transacción.
 * Con la misma `idempotencyKey` devuelve el pedido existente (doble clic, reintento).
 */
export async function createOrder(input: ValidOrderInput, provider: PaymentProvider): Promise<CreateOrderResult> {
  const sql = db();
  const minutes =
    provider === "manual" ? config.manualReservationHours() * 60 : config.reservationMinutes();

  if (input.idempotencyKey) {
    const [existing] = await sql<OrderRow[]>`select * from orders where idempotency_key = ${input.idempotencyKey}`;
    if (existing) return { ok: true, order: existing, reused: true };
  }

  try {
    return await sql.begin(async (tx) => {
      // Tienda en pausa desde el panel: no se aparta ni se cobra nada.
      const store = await readStoreStatus(tx);
      if (store.paused) return { ok: false as const, errors: [{ code: "store_paused" as const, message: store.message }] };
      // Pedidos de mentira que apartan inventario: máximo OPEN_ORDERS_PER_CLIENT (3) esperando pago por cliente (IP) y por teléfono.
      const [open] = await tx<{ by_client: number; by_phone: number }[]>`
        select
          count(*) filter (where ${input.clientHash ?? null}::text is not null and client_hash = ${input.clientHash ?? null})::int as by_client,
          count(*) filter (where customer_phone = ${input.customer.phone})::int as by_phone
        from orders where status = 'pending'`;
      const maxOpen = config.openOrdersPerClient();
      if (open.by_client >= maxOpen || open.by_phone >= maxOpen) {
        return { ok: false as const, errors: [{ code: "too_many_open" as const }] };
      }
      const { catalog, zone, stock } = await loadForQuote(tx, input.lines, input.delivery.zoneId, true);
      // La forma de entrega que eligió la persona debe ser la de la zona (no se puede "recoger" en una zona a domicilio).
      if (zone && zone.kind !== input.delivery.method) return { ok: false as const, errors: [{ code: "zone_unavailable" as const }] };
      const coupon = input.couponCode ? await loadCoupon(tx, input.couponCode, input.customer.phone, true) : null;
      const q = quoteOrder(input.lines, catalog, zone, coupon, stock);
      if (!q.ok) return { ok: false as const, errors: q.errors };
      if (q.couponError) return { ok: false as const, errors: [q.couponError] };

      const pickup = q.zone.kind === "pickup";
      const address = {
        street: pickup ? "" : input.delivery.street,
        neighborhood: pickup ? q.zone.name : input.delivery.neighborhood,
        postalCode: pickup ? "" : input.delivery.postalCode,
        references: input.delivery.references,
      };
      const [order] = await tx<OrderRow[]>`
        insert into orders ${tx({
          public_token: newPublicToken(),
          idempotency_key: input.idempotencyKey,
          client_hash: input.clientHash ?? null,
          status: "pending",
          inventory_state: "reserved",
          subtotal_cents: q.subtotalCents,
          discount_cents: q.discountCents,
          shipping_cents: q.shippingCents,
          total_cents: q.totalCents,
          fulfillment: q.zone.kind,
          coupon_code: q.coupon?.code ?? null,
          currency: "MXN",
          customer_name: input.customer.name,
          customer_phone: input.customer.phone,
          customer_email: input.customer.email,
          address: tx.json(address),
          zone_id: q.zone.id,
          notes: input.notes,
          age_confirmed: true,
          terms_accepted: true,
          payment_provider: provider,
          locale: input.locale,
        })}
        returning *`;
      await tx`update orders set reserved_until = now() + make_interval(mins => ${minutes}) where id = ${order.id}`;
      if (q.coupon) await tx`update coupons set uses = uses + 1 where code = ${q.coupon.code}`;

      for (const [i, l] of q.lines.entries()) {
        await tx`
          insert into order_items ${tx({
            order_id: order.id,
            line_no: i + 1,
            product_id: l.productId,
            product_name: l.name,
            unit_price_cents: l.unitPriceCents,
            list_price_cents: l.listPriceCents,
            quantity: l.quantity,
            mix: l.mix ? tx.json(l.mix as never) : null,
          })}`;
      }
      // Aparta por pieza y guarda la foto de lo apartado (lo que se suelta o descuenta después).
      for (const [itemId, quantity] of stockNeeds(input.lines, stock.components)) {
        await tx`insert into order_stock ${tx({ order_id: order.id, item_id: itemId, quantity })}`;
        await tx`update inventory_items set reserved = reserved + ${quantity}, updated_at = now() where id = ${itemId}`;
      }
      await logEvent(tx, order.id, null, "pending", "checkout", provider === "manual" ? "Pedido por WhatsApp" : null);
      const [fresh] = await tx<OrderRow[]>`select * from orders where id = ${order.id}`;
      return { ok: true as const, order: fresh, reused: false };
    });
  } catch (err) {
    // Dos peticiones simultáneas con la misma clave: gana una, la otra devuelve el mismo pedido.
    if (input.idempotencyKey && isUniqueViolation(err)) {
      const [existing] = await sql<OrderRow[]>`select * from orders where idempotency_key = ${input.idempotencyKey}`;
      if (existing) return { ok: true, order: existing, reused: true };
    }
    throw err;
  }
}

export async function setPaymentUrl(orderId: string, url: string) {
  await db()`update orders set payment_url = ${url} where id = ${orderId}`;
}

// ------------------------------------------------------------------ transiciones

async function logEvent(tx: Tx, orderId: string, from: OrderStatus | null, to: OrderStatus, source: Source, note: string | null) {
  await tx`insert into order_events (order_id, from_status, to_status, source, note)
           values (${orderId}, ${from}, ${to}, ${source}, ${note})`;
}

export type TransitionResult =
  | { ok: true; changed: boolean; order: OrderRow; from: OrderStatus }
  | { ok: false; reason: "not_found" | "invalid_transition"; from?: OrderStatus };

/**
 * Cambia el estado de un pedido con el pedido ya bloqueado (`select … for update`) en `tx`.
 * Mismo estado = sin cambios (idempotente).
 */
async function transitionTx(
  tx: Tx,
  order: OrderRow,
  to: OrderStatus,
  source: Source,
  note: string | null,
  extra: { needsReview?: boolean } = {},
): Promise<TransitionResult> {
  const from = order.status;
  if (from === to) return { ok: true, changed: false, order, from };
  if (!canTransition(from, to)) return { ok: false, reason: "invalid_transition", from };

  const effect = inventoryEffect(from, to, order.inventory_state);
  let reviewNote: string | null = null;

  if (effect !== "none") {
    const taken = await tx<{ item_id: string; quantity: number; name: string; unit: string; stock: number | null; reserved: number }[]>`
      select s.item_id, s.quantity, i.name, i.unit, i.stock, i.reserved
      from order_stock s join inventory_items i on i.id = s.item_id
      where s.order_id = ${order.id} order by s.item_id for update of i`;
    const short: string[] = [];
    for (const it of taken) {
      const q = it.quantity;
      if (effect === "commit") {
        await tx`update inventory_items set stock = case when stock is null then null else stock - ${q} end,
                   reserved = greatest(reserved - ${q}, 0), updated_at = now()
                 where id = ${it.item_id}`;
      } else if (effect === "commit-late") {
        if (it.stock === null) continue;
        const take = Math.min(q, Math.max(0, it.stock - it.reserved));
        if (take < q) short.push(`${q - take} de ${it.name}`);
        if (take > 0) await tx`update inventory_items set stock = stock - ${take}, updated_at = now() where id = ${it.item_id}`;
      } else if (effect === "release") {
        await tx`update inventory_items set reserved = greatest(reserved - ${q}, 0), updated_at = now() where id = ${it.item_id}`;
      } else if (effect === "restock") {
        await tx`update inventory_items set stock = case when stock is null then null else stock + ${q} end, updated_at = now()
                 where id = ${it.item_id}`;
      }
    }
    if (short.length) reviewNote = `Pago tardío: faltaron ${short.join(", ")} en inventario.`;
  }

  // Cupón: el uso se devuelve si el pedido muere sin pagarse, y se vuelve a contar si llega un pago tardío.
  let couponReleased = order.coupon_released;
  if (order.coupon_code) {
    const dies = from === "pending" && (to === "expired" || to === "cancelled" || to === "rejected");
    if (dies && !order.coupon_released) {
      await tx`update coupons set uses = greatest(uses - 1, 0) where code = ${order.coupon_code}`;
      couponReleased = true;
    } else if (to === "paid" && order.coupon_released) {
      await tx`update coupons set uses = uses + 1 where code = ${order.coupon_code}`;
      couponReleased = false;
    }
  }

  const needsReview = Boolean(extra.needsReview || reviewNote || (from === "expired" && to === "paid"));
  const [updated] = await tx<OrderRow[]>`
    update orders set
      status = ${to},
      inventory_state = ${nextInventoryState(effect, order.inventory_state)},
      paid_at = ${to === "paid" ? tx`now()` : tx`paid_at`},
      reserved_until = ${effect === "commit" || effect === "release" ? null : order.reserved_until},
      needs_review = needs_review or ${needsReview},
      coupon_released = ${couponReleased}
    where id = ${order.id}
    returning *`;
  await logEvent(tx, order.id, from, to, source, [note, reviewNote].filter(Boolean).join(" · ") || null);
  return { ok: true, changed: true, order: updated, from };
}

/** Cambio de estado desde fuera (admin, cron). */
export async function transitionOrder(orderId: string, to: OrderStatus, source: Source, note: string | null = null) {
  return db().begin(async (tx) => {
    const [order] = await tx<OrderRow[]>`select * from orders where id = ${orderId} for update`;
    if (!order) return { ok: false, reason: "not_found" } as TransitionResult;
    return transitionTx(tx, order, to, source, note);
  });
}

/** Vence los pedidos `pending` cuya reserva ya pasó y suelta su inventario. */
export async function expireStaleOrders(limit = 100): Promise<number> {
  const sql = db();
  const stale = await sql<{ id: string }[]>`
    select id from orders
    where status = 'pending' and reserved_until is not null and reserved_until < now()
    order by reserved_until limit ${limit}`;
  let n = 0;
  for (const { id } of stale) {
    const r = await sql.begin(async (tx) => {
      // skip locked: si el webhook está procesando este pedido justo ahora, se deja para la próxima pasada.
      const [order] = await tx<OrderRow[]>`
        select * from orders where id = ${id} and status = 'pending' and reserved_until < now()
        for update skip locked`;
      if (!order) return false;
      const t = await transitionTx(tx, order, "expired", "cron", "La reserva venció sin pago.");
      return t.ok && t.changed;
    });
    if (r) n++;
  }
  return n;
}

// ------------------------------------------------------------------ pagos (Mercado Pago)

export interface ApplyPaymentResult {
  orderId: string | null;
  /** El pedido pasó a `paid` con este pago (hay que avisar al negocio). */
  becamePaid: boolean;
  status: OrderStatus | null;
  note?: string;
}

const PAYMENT_MAX_EXTENSION_DAYS = 4;

/**
 * Aplica el estado real de un pago (consultado a la API, nunca el cuerpo del webhook).
 * Idempotente: el mismo pago aplicado dos veces no cambia nada la segunda vez.
 */
export async function applyMercadoPagoPayment(payment: MpPayment, source: Source): Promise<ApplyPaymentResult> {
  const orderId = payment.external_reference ?? null;
  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) {
    return { orderId: null, becamePaid: false, status: null, note: "Pago sin referencia a pedido." };
  }
  const paymentId = String(payment.id);

  return db().begin(async (tx) => {
    const [order] = await tx<OrderRow[]>`select * from orders where id = ${orderId} for update`;
    if (!order) return { orderId: null, becamePaid: false, status: null, note: "Pedido no encontrado." };

    await tx`
      insert into payment_events (provider, event_id, payment_id, order_id, status, payload)
      values ('mercadopago', ${`${paymentId}:${payment.status}`}, ${paymentId}, ${order.id}, ${payment.status},
              ${tx.json(payment as unknown as postgres.JSONValue)})
      on conflict do nothing`;

    // El pago que manda es el más reciente que llega; un aprobado nunca se pisa con uno rechazado.
    const keepApproved = order.payment_status === "approved" && payment.status !== "approved" &&
      payment.status !== "refunded" && payment.status !== "charged_back";
    if (!keepApproved) {
      await tx`update orders set payment_id = ${paymentId}, payment_status = ${payment.status} where id = ${order.id}`;
      order.payment_id = paymentId;
      order.payment_status = payment.status;
    }

    switch (payment.status) {
      case "approved": {
        const cents = Math.round(Number(payment.transaction_amount) * 100);
        if (payment.currency_id !== order.currency || cents !== order.total_cents) {
          await tx`update orders set needs_review = true where id = ${order.id}`;
          await logEvent(tx, order.id, order.status, order.status, source,
            `Pago ${paymentId} aprobado por ${cents / 100} ${payment.currency_id}; el pedido es de ${order.total_cents / 100} ${order.currency}. Revisar.`);
          return { orderId: order.id, becamePaid: false, status: order.status, note: "monto distinto" };
        }
        if (isPaidLike(order.status)) return { orderId: order.id, becamePaid: false, status: order.status };
        if (order.status === "cancelled" || order.status === "refunded") {
          // Pagaron un pedido que ya se canceló: hay que devolver el dinero a mano.
          await tx`update orders set needs_review = true where id = ${order.id}`;
          await logEvent(tx, order.id, order.status, order.status, source, `Llegó el pago ${paymentId} de un pedido cancelado. Reembolsar.`);
          return { orderId: order.id, becamePaid: false, status: order.status, note: "pagado tras cancelar" };
        }
        const t = await transitionTx(tx, order, "paid", source, `Mercado Pago ${paymentId} (${payment.payment_type_id ?? "?"})`);
        return { orderId: order.id, becamePaid: t.ok && t.changed, status: t.ok ? t.order.status : order.status };
      }

      case "pending":
      case "in_process":
      case "authorized": {
        // OXXO / SPEI: la ficha vence días después; se extiende el apartado hasta entonces (con tope).
        if (order.status === "pending" && payment.date_of_expiration) {
          const exp = new Date(payment.date_of_expiration);
          const cap = new Date(Date.now() + PAYMENT_MAX_EXTENSION_DAYS * 86_400_000);
          const until = exp > cap ? cap : exp;
          if (!Number.isNaN(until.getTime()) && (!order.reserved_until || until > order.reserved_until)) {
            await tx`update orders set reserved_until = ${until} where id = ${order.id}`;
          }
        }
        return { orderId: order.id, becamePaid: false, status: order.status };
      }

      case "refunded":
      case "charged_back": {
        if (isPaidLike(order.status)) {
          const t = await transitionTx(tx, order, "refunded", source, `Mercado Pago: ${payment.status}`, {
            needsReview: payment.status === "charged_back",
          });
          return { orderId: order.id, becamePaid: false, status: t.ok ? t.order.status : order.status };
        }
        return { orderId: order.id, becamePaid: false, status: order.status };
      }

      default:
        // rejected / cancelled: la persona puede reintentar con otra tarjeta en la misma preferencia.
        // El pedido sigue `pending` hasta que vence la reserva.
        return { orderId: order.id, becamePaid: false, status: order.status };
    }
  });
}

// ------------------------------------------------------------------ notificaciones

export async function markNotified(orderId: string) {
  await db()`update orders set notified_at = now() where id = ${orderId} and notified_at is null`;
}

/** Pedidos que debieron avisarse al negocio y no se pudo (para reintentar desde el cron). */
export async function ordersPendingNotification(limit = 20) {
  return db()<{ id: string }[]>`
    select id from orders
    where notified_at is null
      and created_at > now() - interval '3 days'
      and (status in ('paid', 'preparing') or (status = 'pending' and payment_provider = 'manual'))
    order by created_at limit ${limit}`;
}

// ------------------------------------------------------------------ util

function isUniqueViolation(err: unknown) {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "23505";
}

// ------------------------------------------------------------------ resumen operativo

export interface OpsDigest {
  /** Pedidos cobrados en las últimas 24 h (por fecha de pago). */
  paid24h: { count: number; totalCents: number };
  /** Pagados o preparando: hay que entregarlos. */
  toFulfill: number;
  /** Pagados hace más de `stuckHours` y todavía sin avanzar a "en camino". */
  stuck: { id: string; customer_name: string; paid_at: Date }[];
  needsReview: number;
  /** Piezas agotadas o bajo su aviso (según la última revisión de inventario). */
  lowStock: { name: string; unit: string; free: number; level: "low" | "out" }[];
}

export async function opsDigest(stuckHours = 12): Promise<OpsDigest> {
  const sql = db();
  const [p] = await sql<{ count: number; total: number }[]>`
    select count(*)::int as count, coalesce(sum(total_cents), 0)::int as total
    from orders where paid_at > now() - interval '24 hours'`;
  const [f] = await sql<{ n: number }[]>`select count(*)::int as n from orders where status in ('paid', 'preparing')`;
  const stuck = await sql<{ id: string; customer_name: string; paid_at: Date }[]>`
    select id, customer_name, paid_at from orders
    where status in ('paid', 'preparing') and paid_at < now() - make_interval(hours => ${stuckHours})
    order by paid_at limit 10`;
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from orders where needs_review`;
  const lowStock = await sql<{ name: string; unit: string; free: number; level: "low" | "out" }[]>`
    select name, unit, greatest(stock - reserved, 0)::int as free, alert_level as level
    from inventory_items where alert_level is not null and stock is not null
    order by alert_level = 'out' desc, stock - reserved, name`;
  return { paid24h: { count: p.count, totalCents: p.total }, toFulfill: f.n, stuck, needsReview: r.n, lowStock };
}

// ------------------------------------------------------------------ exportar

/**
 * Pedidos para el CSV del panel, por fecha de creación [from, to). `paidOnly` = solo cobrados
 * (pagado, preparando, en camino, entregado), lo que normalmente quiere contabilidad.
 */
export async function ordersForExport(from: Date, to: Date, paidOnly: boolean, limit = 5000) {
  const sql = db();
  const rows = await sql<{
    id: string; created_at: Date; paid_at: Date | null; status: string; customer_name: string; customer_phone: string;
    customer_email: string | null; fulfillment: "delivery" | "pickup"; zone_name: string | null; address: OrderRow["address"];
    payment_provider: string | null; payment_id: string | null; coupon_code: string | null; subtotal_cents: number;
    discount_cents: number; shipping_cents: number; total_cents: number; product_name: string; quantity: number;
    unit_price_cents: number; list_price_cents: number | null;
  }[]>`
    select o.id, o.created_at, o.paid_at, o.status, o.customer_name, o.customer_phone, o.customer_email, o.fulfillment,
           z.name as zone_name, o.address, o.payment_provider, o.payment_id, o.coupon_code, o.subtotal_cents,
           o.discount_cents, o.shipping_cents, o.total_cents, i.product_name, i.quantity, i.unit_price_cents, i.list_price_cents
    from orders o join order_items i on i.order_id = o.id left join delivery_zones z on z.id = o.zone_id
    where o.created_at >= ${from} and o.created_at < ${to}
      and (${!paidOnly} or o.status in ('paid', 'preparing', 'shipped', 'delivered'))
    order by o.created_at, o.id, i.line_no
    limit ${limit}`;
  return rows.map((r) => ({
    number: r.id.replace(/-/g, "").slice(0, 6).toUpperCase(),
    createdAt: r.created_at,
    paidAt: r.paid_at,
    status: r.status,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    customerEmail: r.customer_email,
    fulfillment: r.fulfillment,
    zone: r.zone_name,
    neighborhood: r.address.neighborhood,
    paymentProvider: r.payment_provider,
    paymentId: r.payment_id,
    couponCode: r.coupon_code,
    subtotalCents: r.subtotal_cents,
    discountCents: r.discount_cents,
    shippingCents: r.shipping_cents,
    totalCents: r.total_cents,
    item: { name: r.product_name, quantity: r.quantity, unitPriceCents: r.unit_price_cents, listPriceCents: r.list_price_cents },
  }));
}
