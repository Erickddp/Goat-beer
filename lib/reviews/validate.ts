/** Validación de la reseña que manda el comprador. Pura, para probarse con `node --test`. */
import { apiMessages } from "../i18n/api-messages.ts";
import type { Locale } from "../i18n/config.ts";
import { parseReviewPhoto, type ReviewPhoto } from "./photo.ts";

export interface ReviewInput {
  rating: 1 | 2 | 3 | 4 | 5;
  body: string;
  authorName: string;
  city: string | null;
  /** Producto del pedido que reseña (null = el primero del pedido). */
  productId: string | null;
  /** Cerveza que probó (reseñas sin pedido). */
  beerId?: string | null;
  /** Usuario de Instagram a mostrar, sin @. */
  instagram?: string | null;
  photo?: ReviewPhoto | null;
  avatar?: ReviewPhoto | null;
}

export type ReviewField = "rating" | "body" | "authorName" | "city" | "consent" | "instagram" | "photo" | "avatar";

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Quita enlaces: una reseña no es lugar para publicidad ni spam. */
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|mx|net|org|io|xyz|shop)\b)/i;

export function parseReviewInput(
  body: unknown,
  locale: Locale = "es",
): { ok: true; value: ReviewInput } | { ok: false; errors: Partial<Record<ReviewField, string>> } {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const m = apiMessages(locale);
  const errors: Partial<Record<ReviewField, string>> = {};
  const rating = b.rating;
  if (!(typeof rating === "number" && Number.isInteger(rating) && rating >= 1 && rating <= 5)) errors.rating = m.reviewRating;
  const text = typeof b.body === "string" ? b.body.trim().replace(/\s+\n/g, "\n").slice(0, 600) : "";
  if (text.length < 10) errors.body = m.reviewShort;
  else if (LINK.test(text)) errors.body = m.reviewLinks;
  const authorName = clean(b.authorName, 40);
  if (authorName.length < 2) errors.authorName = m.reviewName;
  else if (LINK.test(authorName) || /@/.test(authorName)) errors.authorName = m.reviewNameOnly;
  const city = clean(b.city, 40) || null;
  // Se acepta "@usuario" o el enlace del perfil, que es lo que la gente pega.
  const instagram =
    clean(b.instagram, 120)
      .toLowerCase()
      .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, "")
      .replace(/^@/, "")
      .replace(/[/?#].*$/, "") || null;
  if (instagram && !/^[a-z0-9._]{1,30}$/.test(instagram)) errors.instagram = m.reviewInstagram;
  const photo = parseReviewPhoto(b.photo, "photo");
  if (photo === null) errors.photo = m.reviewPhoto;
  const avatar = parseReviewPhoto(b.avatar, "avatar");
  if (avatar === null) errors.avatar = m.reviewPhoto;
  if (b.consent !== true) errors.consent = m.reviewConsent;
  const slug = (v: unknown) => (typeof v === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v) ? v : null);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      rating: rating as ReviewInput["rating"],
      body: text,
      authorName,
      city,
      productId: slug(b.productId),
      beerId: slug(b.beerId),
      instagram,
      photo: photo ?? null,
      avatar: avatar ?? null,
    },
  };
}
