/**
 * Mensajes que la API devuelve a quien compra (checkout, cotización, reseñas), en su idioma.
 * El panel y los avisos al negocio siguen en español. Puro: se prueba con `node --test`.
 */
import { formatMoney, type Locale } from "./config.ts";

const es = {
  badRequest: "Solicitud inválida.",
  tooLarge: "Solicitud demasiado grande.",
  tooMany: "Demasiados intentos. Espera unos minutos y vuelve a intentar.",
  tooManyShort: "Demasiados intentos.",
  quoteFailed: "No pudimos calcular el total.",
  orderFailed: "No pudimos crear tu pedido. Intenta de nuevo en un momento.",
  paymentsDown: "El pago en línea no está disponible en este momento. Pide por WhatsApp.",
  attemptExpired: "Ese intento de compra ya venció. Vuelve a intentarlo.",
  mpFailed: "No pudimos conectar con Mercado Pago. Intenta de nuevo o pide por WhatsApp.",
  stockCheckFailed: "No pudimos revisar el inventario. Intenta de nuevo en un momento.",
  cartNothingAvailable: "No hay productos disponibles en tu carrito.",
  cartChanged: "Tu carrito cambió: algunos productos se agotaron o ya no están disponibles. Revísalo de nuevo.",
  paymentsSoon: "Los pagos en línea llegan muy pronto.",
  // Validación del checkout
  cartEmpty: "Tu carrito está vacío.",
  cartEmptyField: "Agrega al menos un producto.",
  tooManyUnits: (max: number) => `Para más de ${max} piezas en un pedido escríbenos por WhatsApp: te armamos precio de mayoreo.`,
  tooManyUnitsField: "Demasiadas piezas para un pedido en línea.",
  name: "Escribe tu nombre.",
  phone: "Escribe un teléfono de 10 dígitos.",
  email: "Revisa tu correo.",
  zone: "Elige tu zona de entrega.",
  street: "Escribe calle y número.",
  neighborhood: "Escribe tu colonia.",
  postalCode: "El código postal lleva 5 dígitos.",
  couponFormat: "Ese código no parece válido.",
  age: "Confirma que eres mayor de 18 años.",
  terms: "Acepta los términos y el aviso de privacidad.",
  checkFields: "Revisa los datos marcados.",
  // Cotización
  quoteGeneric: "No pudimos armar tu pedido.",
  unavailable: (name: string | null) => `${name ?? "Un producto"} ya no está disponible. Revisa tu carrito.`,
  fewLeft: (name: string, n: number) => `De ${name} solo quedan ${n}. Ajusta la cantidad.`,
  soldOut: (name: string) => `${name} se nos acabó. La cabra ya está fermentando más.`,
  pricePending: (name: string) => `${name} todavía no tiene precio confirmado. Pídela por WhatsApp.`,
  mixSize: (name: string, size: number | null) => `Tu ${name} debe llevar ${size ?? "las"} botellas. Revisa tu selección.`,
  mixOption: (name: string) => `Una de las cervezas de tu ${name} ya no está disponible. Arma tu paquete de nuevo.`,
  mixInvalid: (name: string) => `${name} no se puede armar. Revisa tu carrito.`,
  zoneUnavailable: "Por ahora no entregamos en esa zona.",
  shippingPending: (zone: string) => `Aún estamos definiendo el costo de envío en ${zone}. Pide por WhatsApp.`,
  belowMinimum: (min: string, current: string) => `El pedido mínimo es de ${min}. Llevas ${current}.`,
  tooManyOpen: "Ya tienes pedidos esperando pago. Termina de pagarlos o espera a que venzan para hacer otro.",
  storePaused: "La tienda está en pausa por hoy. Escríbenos por WhatsApp y te avisamos cuando volvamos.",
  // Cupones (mismo mensaje para "no existe", "pausado", "vencido" y "aún no empieza": no ayuda a adivinar códigos)
  couponInvalid: "Ese código no es válido o ya no está vigente. Revisa que esté bien escrito.",
  couponExhausted: "Ese código ya se agotó. Llegaste tarde a la fiesta.",
  couponUsed: "Ya usaste ese código en otro pedido.",
  couponMin: (amount: string) => `Ese código aplica en compras desde ${amount}.`,
  // Reseñas
  reviewUnavailable: "No disponible.",
  reviewTooMany: "Demasiados intentos. Prueba más tarde.",
  reviewCheck: "Revisa tu reseña.",
  reviewNoOrder: "Pedido no encontrado.",
  reviewNotDelivered: "Podrás dejar tu reseña cuando recibas tu pedido.",
  reviewDuplicate: "Ya nos dejaste tu reseña de este pedido. ¡Gracias!",
  reviewRating: "Elige de 1 a 5 estrellas.",
  reviewShort: "Cuéntanos un poco más (mínimo 10 letras).",
  reviewLinks: "Sin enlaces, por favor.",
  reviewName: "¿Con qué nombre la publicamos? (p. ej. Ana R.)",
  reviewNameOnly: "Solo tu nombre, sin correos ni enlaces.",
  reviewConsent: "Necesitamos tu permiso para publicarla.",
};

export type ApiMessages = typeof es;

const en: ApiMessages = {
  badRequest: "Invalid request.",
  tooLarge: "Request too large.",
  tooMany: "Too many attempts. Wait a few minutes and try again.",
  tooManyShort: "Too many attempts.",
  quoteFailed: "We couldn't calculate the total.",
  orderFailed: "We couldn't create your order. Try again in a moment.",
  paymentsDown: "Online payment isn't available right now. Order on WhatsApp.",
  attemptExpired: "That checkout attempt expired. Please try again.",
  mpFailed: "We couldn't connect to Mercado Pago. Try again or order on WhatsApp.",
  stockCheckFailed: "We couldn't check stock. Try again in a moment.",
  cartNothingAvailable: "None of the products in your cart are available.",
  cartChanged: "Your cart changed: some products sold out or are no longer available. Please check it again.",
  paymentsSoon: "Online payments are coming very soon.",
  cartEmpty: "Your cart is empty.",
  cartEmptyField: "Add at least one product.",
  tooManyUnits: (max: number) => `For more than ${max} items in one order, message us on WhatsApp: we'll give you a bulk price.`,
  tooManyUnitsField: "Too many items for an online order.",
  name: "Enter your name.",
  phone: "Enter a 10-digit Mexican phone number.",
  email: "Check your email.",
  zone: "Choose your delivery area.",
  street: "Enter street and number.",
  neighborhood: "Enter your neighborhood (colonia).",
  postalCode: "The postal code has 5 digits.",
  couponFormat: "That code doesn't look valid.",
  age: "Confirm that you are 18 or older.",
  terms: "Accept the terms and the privacy notice.",
  checkFields: "Check the highlighted fields.",
  quoteGeneric: "We couldn't put your order together.",
  unavailable: (name: string | null) => `${name ?? "A product"} is no longer available. Check your cart.`,
  fewLeft: (name: string, n: number) => `Only ${n} of ${name} left. Adjust the quantity.`,
  soldOut: (name: string) => `${name} is sold out. The goat is already brewing more.`,
  pricePending: (name: string) => `${name} doesn't have a confirmed price yet. Order it on WhatsApp.`,
  mixSize: (name: string, size: number | null) => `Your ${name} needs ${size ?? "all its"} bottles. Check your selection.`,
  mixOption: (name: string) => `One of the beers in your ${name} is no longer available. Build your pack again.`,
  mixInvalid: (name: string) => `${name} can't be built. Check your cart.`,
  zoneUnavailable: "We don't deliver to that area yet.",
  shippingPending: (zone: string) => `We're still setting the delivery cost for ${zone}. Order on WhatsApp.`,
  belowMinimum: (min: string, current: string) => `The minimum order is ${min}. You have ${current}.`,
  tooManyOpen: "You already have orders awaiting payment. Finish paying them or wait for them to expire to place another one.",
  storePaused: "The shop is paused for today. Message us on WhatsApp and we'll let you know when we're back.",
  couponInvalid: "That code isn't valid or has expired. Check the spelling.",
  couponExhausted: "That code has run out. You were late to the party.",
  couponUsed: "You already used that code on another order.",
  couponMin: (amount: string) => `That code applies to orders of ${amount} or more.`,
  reviewUnavailable: "Not available.",
  reviewTooMany: "Too many attempts. Try again later.",
  reviewCheck: "Check your review.",
  reviewNoOrder: "Order not found.",
  reviewNotDelivered: "You can leave a review once you receive your order.",
  reviewDuplicate: "You already reviewed this order. Thanks!",
  reviewRating: "Choose 1 to 5 stars.",
  reviewShort: "Tell us a bit more (at least 10 characters).",
  reviewLinks: "No links, please.",
  reviewName: "What name should we publish it under? (e.g. Ana R.)",
  reviewNameOnly: "Just your name, no emails or links.",
  reviewConsent: "We need your permission to publish it.",
};

const MESSAGES: Record<Locale, ApiMessages> = { es, en };

export const apiMessages = (locale: Locale = "es"): ApiMessages => MESSAGES[locale] ?? es;

/** Dinero en los mensajes, en el formato del idioma (siempre pesos). */
export const apiMoney = (cents: number, locale: Locale = "es") => formatMoney(cents, locale);

/** Idioma que pide el cuerpo de una solicitud (`{ locale: "en" }`); español si no viene o no se reconoce. */
export const localeOfBody = (body: unknown): Locale =>
  typeof body === "object" && body !== null && (body as { locale?: unknown }).locale === "en" ? "en" : "es";
