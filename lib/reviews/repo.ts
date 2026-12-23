import "server-only";
/**
 * Reseñas: alta desde el enlace del pedido (solo entregados, una por pedido; "compra verificada") o desde el
 * formulario abierto del home (sin pedido), moderación en el panel y lectura de las publicadas para la vitrina.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { db } from "../db/index.ts";
import type { Review } from "../../content/reviews.ts";
import type { PhotoKind } from "./photo.ts";
import type { ReviewInput } from "./validate.ts";

export type ReviewStatus = "pending" | "published" | "rejected";

export interface AdminReview {
  id: string;
  /** null = sin pedido en el sitio (no verificada). */
  order_number: string | null;
  product_id: string | null;
  product_name: string | null;
  beer_name: string | null;
  instagram: string | null;
  has_photo: boolean;
  has_avatar: boolean;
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

type Tx = Parameters<Parameters<ReturnType<typeof db>["begin"]>[1]>[0];

async function savePhotos(tx: Tx, reviewId: string, input: ReviewInput) {
  for (const kind of ["photo", "avatar"] as const) {
    const p = input[kind];
    if (!p) continue;
    await tx`insert into review_photos (review_id, kind, data, width, height)
             values (${reviewId}, ${kind}, ${Buffer.from(p.data)}, ${p.width}, ${p.height})`;
  }
}

/** Tope de reseñas sin pedido esperando aprobación: si alguien automatiza el formulario, no llena la base. */
const MAX_OPEN_PENDING = 200;

/** Reseña sin pedido (compró por Instagram, WhatsApp o en un punto de venta). Nunca se marca como verificada. */
export async function submitOpenReview(input: ReviewInput): Promise<{ ok: true; id: string } | { ok: false; reason: "full" }> {
  return db().begin(async (tx) => {
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from reviews where status = 'pending' and order_id is null`;
    if (n >= MAX_OPEN_PENDING) return { ok: false, reason: "full" } as const;
    const [row] = await tx<{ id: string }[]>`
      insert into reviews (beer_id, rating, body, author_name, city, instagram, consent)
      values ((select id from beers where id = ${input.beerId ?? null}), ${input.rating}, ${input.body}, ${input.authorName},
              ${input.city}, ${input.instagram ?? null}, true)
      returning id`;
    await savePhotos(tx, row.id, input);
    return { ok: true, id: row.id } as const;
  });
}

/** Por el token del pedido. El producto debe venir en el pedido; si no, se toma el primero. */
export async function submitReview(token: string, input: ReviewInput): Promise<SubmitResult> {
  return db().begin(async (tx) => {
    const [o] = await tx<{ id: string; status: string }[]>`select id, status from orders where public_token = ${token} for update`;
    if (!o) return { ok: false, reason: "not_found" } as const;
    if (o.status !== "delivered") return { ok: false, reason: "not_delivered" } as const;
    const items = await tx<{ product_id: string }[]>`select product_id from order_items where order_id = ${o.id} order by line_no`;
    const productId = items.find((i) => i.product_id === input.productId)?.product_id ?? items[0]?.product_id ?? null;
    const [row] = await tx<{ id: string }[]>`
      insert into reviews (order_id, product_id, rating, body, author_name, city, instagram, consent)
      values (${o.id}, ${productId}, ${input.rating}, ${input.body}, ${input.authorName}, ${input.city}, ${input.instagram ?? null}, true)
      on conflict (order_id) do nothing returning id`;
    if (!row) return { ok: false, reason: "already_reviewed" } as const;
    await savePhotos(tx, row.id, input);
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
           b.name as beer_name, r.instagram,
           exists (select 1 from review_photos f where f.review_id = r.id and f.kind = 'photo') as has_photo,
           exists (select 1 from review_photos f where f.review_id = r.id and f.kind = 'avatar') as has_avatar,
           r.rating, r.body, r.author_name, r.city, r.status, r.created_at
    from reviews r left join products p on p.id = r.product_id
         left join beers b on b.id = coalesce(r.beer_id, p.beer_id)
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

/**
 * Borra para siempre una reseña oculta, con sus fotos (p. ej. si la persona pide que quitemos sus datos).
 * Una publicada primero se oculta.
 */
export async function deleteReview(id: string): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_hidden" }> {
  if (!UUID.test(id)) return { ok: false, reason: "not_found" };
  return db().begin(async (tx) => {
    const [r] = await tx<{ status: ReviewStatus }[]>`select status from reviews where id = ${id} for update`;
    if (!r) return { ok: false, reason: "not_found" } as const;
    if (r.status !== "rejected") return { ok: false, reason: "not_hidden" } as const;
    await tx`delete from reviews where id = ${id}`;
    await tx`insert into admin_audit (entity, entity_id, changes) values ('review', ${id}, ${tx.json({ deleted: true })})`;
    return { ok: true } as const;
  });
}

/** Foto de una reseña. Con `publishedOnly`, solo si la reseña ya está publicada. */
export async function reviewPhoto(id: string, kind: string, publishedOnly: boolean): Promise<Buffer | null> {
  if (!UUID.test(id) || (kind !== "photo" && kind !== "avatar")) return null;
  const [row] = await db()<{ data: Buffer }[]>`
    select f.data from review_photos f join reviews r on r.id = f.review_id
    where f.review_id = ${id} and f.kind = ${kind satisfies PhotoKind} and (r.status = 'published' or not ${publishedOnly}::boolean)`;
  return row?.data ?? null;
}

/** Publicadas, en la forma de `content/reviews.ts` (sin datos del pedido). */
export async function queryPublishedReviews(limit = 24): Promise<Review[]> {
  const rows = await db()<
    {
      id: string;
      verified: boolean;
      product_id: string | null;
      beer_id: string | null;
      author_name: string;
      rating: number;
      body: string;
      city: string | null;
      instagram: string | null;
      created_at: Date;
      photo_w: number | null;
      photo_h: number | null;
      has_avatar: boolean;
    }[]
  >`
    select r.id, r.order_id is not null as verified, r.product_id, coalesce(r.beer_id, p.beer_id) as beer_id, r.author_name,
           r.rating, r.body, r.city, r.instagram, r.created_at, f.width as photo_w, f.height as photo_h,
           exists (select 1 from review_photos a where a.review_id = r.id and a.kind = 'avatar') as has_avatar
    from reviews r
    left join products p on p.id = r.product_id
    left join review_photos f on f.review_id = r.id and f.kind = 'photo'
    where r.status = 'published' order by r.created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    productId: r.product_id ?? "",
    authorName: r.author_name,
    rating: r.rating as Review["rating"],
    body: r.body,
    createdAt: new Date(r.created_at).toISOString(),
    source: "web",
    verifiedPurchase: r.verified,
    ...(r.city && { city: r.city }),
    ...(r.beer_id && { beerId: r.beer_id }),
    ...(r.instagram && { instagram: r.instagram }),
    ...(r.photo_w && r.photo_h && { photo: { src: `/api/reviews/${r.id}/photo`, width: r.photo_w, height: r.photo_h } }),
    ...(r.has_avatar && { avatarSrc: `/api/reviews/${r.id}/avatar` }),
  }));
}

/** Calificación de reseñas publicadas por presentación (todas, no solo las 24 de la vitrina). */
export async function publishedRatings(): Promise<{ productId: string; count: number; sum: number }[]> {
  return db()<{ productId: string; count: number; sum: number }[]>`
    select product_id as "productId", count(*)::int as count, sum(rating)::int as sum
    from reviews where status = 'published' and product_id is not null group by product_id`;
}
