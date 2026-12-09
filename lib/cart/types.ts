import type { Currency } from "@/content/products";

export interface CartLine {
  productId: string;
  quantity: number;
  /** Solo en paquetes armables ("arma tu six"): opción → cuántas por paquete. Ver lib/cart/mix.ts. */
  mix?: Readonly<Record<string, number>>;
}

export interface CheckoutCustomer {
  name: string;
  /** Teléfono de 10 dígitos (México) o con lada internacional. */
  phone: string;
  email?: string;
}

export interface CheckoutDelivery {
  /** `delivery` (a domicilio, por defecto) o `pickup` (recoger). Debe coincidir con el tipo de la zona. */
  method?: "delivery" | "pickup";
  /** id de `delivery_zones` (p. ej. "cd-juarez" o "recoger-cerveceria"). */
  zoneId: string;
  /** Obligatorios a domicilio; se ignoran al recoger. */
  street?: string;
  neighborhood?: string;
  postalCode?: string;
  references?: string;
}

export interface CheckoutRequest {
  lines: CartLine[];
  locale: "es" | "en";
  /**
   * Datos del pedido. Sin ellos el servidor solo valida el carrito y responde
   * `coming_soon` (así funciona el modal actual de la preview).
   */
  customer?: CheckoutCustomer;
  delivery?: CheckoutDelivery;
  notes?: string;
  /** Código de descuento. Si no vale, el servidor responde error con `fieldErrors.couponCode`. */
  couponCode?: string;
  /** Casilla explícita "soy mayor de 18" (además del aviso de edad y la identificación al entregar). */
  ageConfirmed?: boolean;
  /** Casilla de términos y aviso de privacidad. */
  termsAccepted?: boolean;
  /**
   * Clave única por intento de compra (p. ej. crypto.randomUUID() al abrir el checkout).
   * Si el navegador reintenta o hay doble clic, el servidor devuelve el mismo pedido.
   */
  idempotencyKey?: string;
}

/** Errores de campo para mostrar junto a cada input. */
export type CheckoutFieldErrors = Partial<Record<CheckoutField, string>>;
export type CheckoutField =
  | "lines"
  | "customer.name"
  | "customer.phone"
  | "customer.email"
  | "delivery.zoneId"
  | "delivery.street"
  | "delivery.neighborhood"
  | "delivery.postalCode"
  | "delivery.references"
  | "notes"
  | "couponCode"
  | "ageConfirmed"
  | "termsAccepted";

export type CheckoutResult =
  /** Pagos en línea aún no activos (modo preview o sin datos del pedido). */
  | { status: "coming_soon"; message: string }
  /**
   * Pedido creado. `url` lleva a la pasarela (Mercado Pago) o, en modo manual,
   * a /pedido/[orderToken] para cerrarlo por WhatsApp.
   */
  | { status: "redirect"; url: string; orderToken?: string }
  | { status: "error"; message: string; fieldErrors?: CheckoutFieldErrors };

export interface CartTotals {
  itemCount: number;
  /** null si algún producto aún no tiene precio confirmado. */
  subtotalCents: number | null;
  currency: Currency;
}

/**
 * Contrato del carrito. La implementación actual es local (Zustand + localStorage);
 * puede sustituirse por un carrito en servidor sin tocar componentes.
 */
export interface CartProvider {
  lines: CartLine[];
  /** `mix` solo para paquetes armables (opción → botellas por paquete). */
  add(productId: string, quantity?: number, mix?: Readonly<Record<string, number>>): void;
  /** `key` = `lineKey(line)` de lib/cart/mix.ts (en líneas normales es el productId). */
  setQuantity(key: string, quantity: number): void;
  remove(key: string): void;
  clear(): void;
  checkout(): Promise<CheckoutResult>;
}
