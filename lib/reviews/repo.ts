import "server-only";
/**
 * Reseñas: alta desde el enlace del pedido (solo entregados, una por pedido), moderación en el panel
 * y lectura de las publicadas para la vitrina.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { db } from "../db/index.ts";
import type { Review } from "../../content/reviews.ts";
import type { ReviewInput } from "./validate.ts";

export type ReviewStatus = "pending" | "published" | "rejected";

export interface AdminReview {
  id: string;
  order_number: string;
  product_id: string | null;
  product_name: string | null;
  rating: number;
  body: string;
  author_name: string;
  city: string | null;
  status: ReviewStatus;
  created_at: Date;
}

export type SubmitResult =
  | { ok: true; id: string; orderNumber: string }
  | { ok: false; reason: "not_found" | "not_delivered" | "already_reviewed" };

/** Por el token del pedido. El producto debe venir en el pedido; si no, se toma el primero. */
export async function submitReview(token: string, input: ReviewInput): Promise<SubmitResult> {
  return db().begin(async (tx) => {
    const [o] = await tx<{ id: string; status: string }[]>`select id, status from orders where public_token = ${token} for update`;
    if (!o) return { ok: false, reason: "not_found" } as const;
    if (o.status !== "delivered") return { ok: false, reason: "not_delivered" } as const;
    const items = await tx<{ product_id: string }[]>`select product_id from order_items where order_id = ${o.id} order by line_no`;
    const productId = items.find((i) => i.product_id === input.productId)?.product_id ?? items[0]?.product_id ?? null;
    const [row] = await tx<{ id: string }[]>`
      insert into reviews (order_id, product_id, rating, body, author_name, city, consent)
      values (${o.id}, ${productId}, ${input.rating}, ${input.body}, ${input.authorName}, ${input.city}, true)
      on conflict (order_id) do nothing returning id`;
    if (!row) return { ok: false, reason: "already_reviewed" } as const;
    return { ok: true, id: row.id, orderNumber: o.id.replace(/-/g, "").slice(0, 6).toUpperCase() } as const;
  });
}

/** Lo que ve el comprador en su página de pedido. */
export async function reviewOfOrder(orderId: string): Promise<{ status: ReviewStatus; rating: number } | null> {
  const [r] = await db()<{ status: ReviewStatus; rating: number }[]>`select status, rating from reviews where order_id = ${orderId}`;
  return r ?? null;
}

export async function listReviews(status: ReviewStatus | "all" = "pending", limit = 50): Promise<AdminReview[]> {
  const sql = db();
  return sql<AdminReview[]>`
    select r.id, upper(left(replace(r.order_id::text, '-', ''), 6)) as order_number, r.product_id, p.name as product_name,
           r.rating, r.body, r.author_name, r.city, r.status, r.created_at
    from reviews r left join products p on p.id = r.product_id
    where ${status === "all"} or r.status = ${status}
    order by r.created_at desc limit ${limit}`;
}

export async function reviewCounts(): Promise<Record<ReviewStatus, number>> {
  const rows = await db()<{ status: ReviewStatus; n: number }[]>`select status, count(*)::int as n from reviews group by status`;
  const out: Record<ReviewStatus, number> = { pending: 0, published: 0, rejected: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Publicar u ocultar. Queda en la bitácora. El texto no se edita: nunca se cambia lo que dijo el cliente. */
export async function moderateReview(id: string, status: "published" | "rejected", note: string | null) {
  if (!UUID.test(id)) return { ok: false as const, reason: "not_found" as const };
  return db().begin(async (tx) => {
    const [r] = await tx<{ status: ReviewStatus }[]>`select status from reviews where id = ${id} for update`;
    if (!r) return { ok: false as const, reason: "not_found" as const };
    if (r.status === status) return { ok: true as const, changed: false };
    await tx`update reviews set status = ${status}, moderated_at = now() where id = ${id}`;
    await tx`insert into admin_audit (entity, entity_id, changes, note)
             values ('review', ${id}, ${tx.json({ status: { from: r.status, to: status } })}, ${note})`;
    return { ok: true as const, changed: true };
  });
}

/** Publicadas, en la forma de `content/reviews.ts` (sin datos del pedido). */
export async function queryPublishedReviews(limit = 24): Promise<Review[]> {
  const rows = await db()<{ id: string; product_id: string | null; author_name: string; rating: number; body: string; city: string | null; created_at: Date }[]>`
    select id, product_id, author_name, rating, body, city, created_at from reviews
    where status = 'published' order by created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    productId: r.product_id ?? "",
    authorName: r.author_name,
    rating: r.rating as Review["rating"],
    body: r.body,
    createdAt: new Date(r.created_at).toISOString(),
    source: "web",
    verifiedPurchase: true,
    ...(r.city && { city: r.city }),
  }));
}

/** Calificación de reseñas publicadas por presentación (todas, no solo las 24 de la vitrina). */
export async function publishedRatings(): Promise<{ productId: string; count: number; sum: number }[]> {
  return db()<{ productId: string; count: number; sum: number }[]>`
    select product_id as "productId", count(*)::int as count, sum(rating)::int as sum
    from reviews where status = 'published' and product_id is not null group by product_id`;
}
