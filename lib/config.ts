/**
 * Configuración del backend leída de variables de entorno (ver .env.example).
 * Sin "server-only" para poder usarse desde scripts y pruebas; nunca importarlo en componentes de cliente.
 */

export type CheckoutMode = "preview" | "manual" | "mercadopago";

const int = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

export function checkoutMode(): CheckoutMode {
  const m = process.env.CHECKOUT_MODE;
  return m === "manual" || m === "mercadopago" ? m : "preview";
}

/** URL pública del sitio, sin "/" final. Necesaria para las URLs de regreso y el webhook de la pasarela. */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel) return `https://${vercel}`;
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/** "1" cuando el sitio ya es público: robots permite indexar y se quita el noindex. */
export const indexable = () => process.env.SITE_INDEXABLE === "1";

export const config = {
  /** Minutos que se aparta el inventario mientras se paga en línea. */
  reservationMinutes: () => int(process.env.RESERVATION_MINUTES, 30),
  /** Horas que se aparta un pedido manual (pago por transferencia / contra entrega vía WhatsApp). */
  manualReservationHours: () => int(process.env.MANUAL_RESERVATION_HOURS, 24),
  /** Intentos de checkout por IP en la ventana. */
  checkoutRateLimit: () => int(process.env.CHECKOUT_RATE_LIMIT, 20),
  /** Pedidos esperando pago que puede tener a la vez un mismo cliente (IP) o teléfono. */
  openOrdersPerClient: () => int(process.env.OPEN_ORDERS_PER_CLIENT, 3),
  checkoutRateWindowSeconds: () => int(process.env.CHECKOUT_RATE_WINDOW_SECONDS, 600),

  mpAccessToken: () => process.env.MP_ACCESS_TOKEN ?? null,
  mpWebhookSecret: () => process.env.MP_WEBHOOK_SECRET ?? null,
  mpApiUrl: () => (process.env.MP_API_URL ?? "https://api.mercadopago.com").replace(/\/+$/, ""),
  /** Texto que aparece en el estado de cuenta de la tarjeta (máx. 22 caracteres). */
  mpStatementDescriptor: () => (process.env.MP_STATEMENT_DESCRIPTOR ?? "DRUNK GOAT").slice(0, 22),

  adminToken: () => process.env.ADMIN_TOKEN ?? null,
  cronSecret: () => process.env.CRON_SECRET ?? null,

  n8nOrdersWebhookUrl: () => process.env.N8N_ORDERS_WEBHOOK_URL ?? null,
  n8nWebhookSecret: () => process.env.N8N_WEBHOOK_SECRET ?? null,

  telegramBotToken: () => process.env.TELEGRAM_BOT_TOKEN ?? null,
  telegramChatId: () => process.env.TELEGRAM_CHAT_ID ?? null,
  telegramWebhookSecret: () => process.env.TELEGRAM_WEBHOOK_SECRET ?? null,

  whatsappToken: () => process.env.WHATSAPP_TOKEN ?? null,
  whatsappPhoneNumberId: () => process.env.WHATSAPP_PHONE_NUMBER_ID ?? null,
  whatsappApiVersion: () => process.env.WHATSAPP_API_VERSION ?? "v21.0",
  whatsappTemplateLang: () => process.env.WHATSAPP_TEMPLATE_LANG ?? "es_MX",
  whatsappTemplateLangEn: () => process.env.WHATSAPP_TEMPLATE_LANG_EN ?? "en_US",
  /** WhatsApp del negocio que recibe el aviso de pedido nuevo/pagado (52 + 10 dígitos). Varios: separados por coma. */
  whatsappBusinessTo: () =>
    (process.env.WHATSAPP_BUSINESS_TO ?? "")
      .split(",")
      .map((n) => n.replace(/\D/g, ""))
      .filter((n) => n.length >= 10),

  /** Webhook de WhatsApp: palabra que se pone en Meta al registrar la URL, y "Clave secreta de la app" para validar la firma. */
  whatsappVerifyToken: () => process.env.WHATSAPP_VERIFY_TOKEN?.trim() || null,
  whatsappAppSecret: () => process.env.WHATSAPP_APP_SECRET?.trim() || null,

  /** Umbral general de "quedan pocos" por pieza (cada pieza puede tener el suyo en el panel). */
  lowStockDefault: () => int(process.env.LOW_STOCK_DEFAULT, 12),
  /** Reseñas publicadas necesarias para quitar las tarjetas "Ejemplo" del home. */
  reviewsMinToShow: () => int(process.env.REVIEWS_MIN_TO_SHOW, 3),
  /** Zona horaria del negocio, para "ventas de hoy". */
  timeZone: () => process.env.BUSINESS_TIME_ZONE?.trim() || "America/Ciudad_Juarez",
  /** Vercel Blob para fotos del catálogo (Vercel lo pone solo al conectar el store). */
  blobToken: () => process.env.BLOB_READ_WRITE_TOKEN?.trim() || null,
  /** Minutos sin repetir el aviso de un mismo error (si sigue pasando, llega un recordatorio). */
  errorAlertQuietMinutes: () => int(process.env.ERROR_ALERT_QUIET_MINUTES, 60),
  /** Veces que debe repetirse un error del navegador antes de avisar (extensiones y redes malas hacen ruido). */
  errorAlertClientThreshold: () => int(process.env.ERROR_ALERT_CLIENT_THRESHOLD, 3),
  /** "0" apaga los avisos de error por Telegram/n8n (se siguen registrando). */
  errorAlertsEnabled: () => process.env.ERROR_ALERTS !== "0",
  /** Frase para cifrar los respaldos (mín. 24 caracteres). Sin ella no se respalda. */
  backupKey: () => process.env.BACKUP_ENCRYPTION_KEY?.trim() || null,
  /** Días que se guardan los respaldos diarios. */
  backupKeepDays: () => int(process.env.BACKUP_KEEP_DAYS, 30),
  /** Carpeta local para respaldos cuando no hay Vercel Blob (desarrollo, servidor propio). */
  backupDir: () => process.env.BACKUP_DIR?.trim() || null,
  resendApiKey: () => process.env.RESEND_API_KEY ?? null,
  emailFrom: () => process.env.EMAIL_FROM ?? null,
  /** Correo(s) del negocio que reciben el aviso de pedido, separados por coma. */
  ordersEmailTo: () =>
    (process.env.ORDERS_EMAIL_TO ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
};
