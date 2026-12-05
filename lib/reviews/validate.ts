/** Validación de la reseña que manda el comprador. Pura, para probarse con `node --test`. */

export interface ReviewInput {
  rating: 1 | 2 | 3 | 4 | 5;
  body: string;
  authorName: string;
  city: string | null;
  /** Producto del pedido que reseña (null = el primero del pedido). */
  productId: string | null;
}

export type ReviewField = "rating" | "body" | "authorName" | "city" | "consent";

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Quita enlaces: una reseña no es lugar para publicidad ni spam. */
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|mx|net|org|io|xyz|shop)\b)/i;

export function parseReviewInput(
  body: unknown,
): { ok: true; value: ReviewInput } | { ok: false; errors: Partial<Record<ReviewField, string>> } {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const errors: Partial<Record<ReviewField, string>> = {};
  const rating = b.rating;
  if (!(typeof rating === "number" && Number.isInteger(rating) && rating >= 1 && rating <= 5)) errors.rating = "Elige de 1 a 5 estrellas.";
  const text = typeof b.body === "string" ? b.body.trim().replace(/\s+\n/g, "\n").slice(0, 600) : "";
  if (text.length < 10) errors.body = "Cuéntanos un poco más (mínimo 10 letras).";
  else if (LINK.test(text)) errors.body = "Sin enlaces, por favor.";
  const authorName = clean(b.authorName, 40);
  if (authorName.length < 2) errors.authorName = "¿Con qué nombre la publicamos? (p. ej. Ana R.)";
  else if (LINK.test(authorName) || /@/.test(authorName)) errors.authorName = "Solo tu nombre, sin correos ni enlaces.";
  const city = clean(b.city, 40) || null;
  if (b.consent !== true) errors.consent = "Necesitamos tu permiso para publicarla.";
  const productId = typeof b.productId === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(b.productId) ? b.productId : null;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { rating: rating as ReviewInput["rating"], body: text, authorName, city, productId } };
}
