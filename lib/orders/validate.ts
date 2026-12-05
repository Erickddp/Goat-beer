/**
 * Validación del cuerpo de POST /api/checkout. Pura (sin base de datos), para probarse con `node --test`.
 * Lo que manda el navegador es solo una petición: aquí se limpia y se acota; precios y stock
 * se resuelven después en servidor.
 */
import { normalizeCouponCode } from "./pricing.ts";
import { lineKey, normalizeMix } from "../cart/mix.ts";
import type {
  CartLine,
  CheckoutCustomer,
  CheckoutFieldErrors,
  CheckoutRequest,
} from "../cart/types.ts";

/** Tope de líneas distintas por pedido. */
export const MAX_LINES = 20;
/** Tope de unidades por línea (igual que el carrito). */
export const MAX_LINE_QTY = 48;
/** Tope de unidades por pedido en línea; más que eso es mayoreo y se arregla por WhatsApp. */
export const MAX_ORDER_UNITS = 60;

const LIMITS = {
  name: 80,
  email: 120,
  street: 160,
  neighborhood: 80,
  references: 240,
  notes: 500,
  idempotencyKey: 100,
} as const;

export interface ValidOrderInput {
  lines: CartLine[];
  locale: "es" | "en";
  customer: Required<Pick<CheckoutCustomer, "name" | "phone">> & { email: string | null };
  delivery: {
    method: "delivery" | "pickup";
    zoneId: string;
    /** Vacíos al recoger. */
    street: string;
    neighborhood: string;
    postalCode: string;
    references: string | null;
  };
  notes: string | null;
  couponCode: string | null;
  /** Hash de la IP (lo pone la ruta, no el navegador): limita pedidos abiertos por cliente. */
  clientHash?: string | null;
  idempotencyKey: string | null;
}

export type ParseResult =
  | { kind: "cart-only"; lines: CartLine[]; locale: "es" | "en" }
  | { kind: "order"; input: ValidOrderInput }
  | { kind: "invalid"; message: string; fieldErrors?: CheckoutFieldErrors };

/** Quita caracteres de control y espacios de más. `null` si queda vacío. */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const s = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/[ \t]+/g, " ").trim();
  if (!s) return null;
  return s.slice(0, max);
}

/**
 * Normaliza un teléfono a formato internacional sin "+" (como lo usa wa.me).
 * - 10 dígitos → México: "52" + número.
 * - 12 dígitos que empiezan con 52, o 11 con 1 (EE. UU., El Paso) → se dejan.
 * - "521" + 10 (formato viejo de celular) → se quita el 1.
 */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let d = value.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 13 && d.startsWith("521")) d = "52" + d.slice(3);
  if (d.length === 10) return "52" + d;
  if (d.length === 12 && d.startsWith("52")) return d;
  if (d.length === 11 && d.startsWith("1")) return d;
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function parseLines(raw: unknown): CartLine[] | null {
  if (!Array.isArray(raw)) return null;
  // Misma línea = mismo producto y misma mezcla ("arma tu six" con otra mezcla es otra línea).
  const merged = new Map<string, CartLine>();
  for (const l of raw.slice(0, MAX_LINES)) {
    if (typeof l !== "object" || l === null) continue;
    const { productId, quantity, mix: rawMix } = l as Record<string, unknown>;
    if (typeof productId !== "string" || productId.length > 64) continue;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity <= 0) continue;
    let mix: CartLine["mix"];
    if (rawMix !== undefined && rawMix !== null) {
      const m = normalizeMix(rawMix);
      if (!m) continue;
      mix = m;
    }
    const line: CartLine = { productId, quantity, ...(mix && { mix }) };
    const key = lineKey(line);
    const prev = merged.get(key);
    merged.set(key, { ...line, quantity: Math.min(MAX_LINE_QTY, (prev?.quantity ?? 0) + quantity) });
  }
  return [...merged.values()];
}

export function parseCheckoutBody(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null) return { kind: "invalid", message: "Solicitud inválida." };
  const b = body as Partial<Record<keyof CheckoutRequest, unknown>>;

  const lines = parseLines(b.lines);
  if (!lines || lines.length === 0) {
    return { kind: "invalid", message: "Tu carrito está vacío.", fieldErrors: { lines: "Agrega al menos un producto." } };
  }
  if (lines.reduce((s, l) => s + l.quantity, 0) > MAX_ORDER_UNITS) {
    return {
      kind: "invalid",
      message: `Para más de ${MAX_ORDER_UNITS} piezas en un pedido escríbenos por WhatsApp: te armamos precio de mayoreo.`,
      fieldErrors: { lines: "Demasiadas piezas para un pedido en línea." },
    };
  }
  const locale = b.locale === "en" ? "en" : "es";

  // Sin datos del cliente: solo se valida el carrito (modal de la preview).
  if (b.customer === undefined && b.delivery === undefined) return { kind: "cart-only", lines, locale };

  const c = (typeof b.customer === "object" && b.customer !== null ? b.customer : {}) as Record<string, unknown>;
  const d = (typeof b.delivery === "object" && b.delivery !== null ? b.delivery : {}) as Record<string, unknown>;
  const errors: CheckoutFieldErrors = {};

  const name = cleanText(c.name, LIMITS.name);
  if (!name || name.length < 2) errors["customer.name"] = "Escribe tu nombre.";

  const phone = normalizePhone(c.phone);
  if (!phone) errors["customer.phone"] = "Escribe un teléfono de 10 dígitos.";

  let email: string | null = null;
  if (c.email !== undefined && c.email !== null && c.email !== "") {
    email = cleanText(c.email, LIMITS.email)?.toLowerCase() ?? null;
    if (!email || !EMAIL_RE.test(email)) errors["customer.email"] = "Revisa tu correo.";
  }

  const method = d.method === "pickup" ? "pickup" : "delivery";
  const zoneId = cleanText(d.zoneId, 40);
  if (!zoneId) errors["delivery.zoneId"] = "Elige tu zona de entrega.";
  let street: string | null = "";
  let neighborhood: string | null = "";
  let postalCode = "";
  if (method === "delivery") {
    street = cleanText(d.street, LIMITS.street);
    if (!street || street.length < 4) errors["delivery.street"] = "Escribe calle y número.";
    neighborhood = cleanText(d.neighborhood, LIMITS.neighborhood);
    if (!neighborhood) errors["delivery.neighborhood"] = "Escribe tu colonia.";
    postalCode = typeof d.postalCode === "string" ? d.postalCode.replace(/\D/g, "") : "";
    if (!/^\d{5}$/.test(postalCode)) errors["delivery.postalCode"] = "El código postal lleva 5 dígitos.";
  }
  const references = cleanText(d.references, LIMITS.references);

  let couponCode: string | null = null;
  if (typeof b.couponCode === "string" && b.couponCode.trim() !== "") {
    couponCode = normalizeCouponCode(b.couponCode);
    if (!couponCode) errors.couponCode = "Ese código no parece válido.";
  }

  if (b.ageConfirmed !== true) errors.ageConfirmed = "Confirma que eres mayor de 18 años.";
  if (b.termsAccepted !== true) errors.termsAccepted = "Acepta los términos y el aviso de privacidad.";

  if (Object.keys(errors).length > 0) {
    return { kind: "invalid", message: "Revisa los datos marcados.", fieldErrors: errors };
  }

  const idem = cleanText(b.idempotencyKey, LIMITS.idempotencyKey);
  return {
    kind: "order",
    input: {
      lines,
      locale,
      customer: { name: name!, phone: phone!, email },
      delivery: { method, zoneId: zoneId!, street: street!, neighborhood: neighborhood!, postalCode, references },
      notes: cleanText(b.notes, LIMITS.notes),
      couponCode,
      idempotencyKey: idem && /^[\w-]{8,}$/.test(idem) ? idem : null,
    },
  };
}
