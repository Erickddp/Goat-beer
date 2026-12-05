import "server-only";
/**
 * Telegram: aviso instantáneo al negocio con botones para operar el pedido desde el chat.
 *
 * Configuración:
 *   TELEGRAM_BOT_TOKEN       token de @BotFather
 *   TELEGRAM_CHAT_ID         chat o grupo del negocio (solo ese chat puede tocar los botones)
 *   TELEGRAM_WEBHOOK_SECRET  secreto que Telegram manda en cada clic (X-Telegram-Bot-Api-Secret-Token)
 * Luego, una vez: POST /api/telegram/setup con `Authorization: Bearer <ADMIN_TOKEN>`.
 */
import { config } from "../config.ts";
import type { OrderStatus } from "../orders/status.ts";
import { businessActions, businessTelegramText, type MessageOrder } from "./messages.ts";

const api = (method: string) => `${process.env.TELEGRAM_API_URL ?? "https://api.telegram.org"}/bot${config.telegramBotToken()}/${method}`;

async function call<T = unknown>(method: string, body: unknown): Promise<T> {
  const res = await fetch(api(method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!res.ok || !json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result as T;
}

/** callback_data: "st:<orderId>:<estado>" (máx. 64 bytes en Telegram). */
export const encodeAction = (orderId: string, to: OrderStatus) => `st:${orderId}:${to}`;
export function decodeAction(data: string): { orderId: string; to: string } | null {
  const m = /^st:([0-9a-f-]{36}):([a-z]+)$/.exec(data);
  return m ? { orderId: m[1], to: m[2] } : null;
}

export function telegramKeyboard(orderId: string, o: Pick<MessageOrder, "status" | "paymentProvider" | "phone" | "trackingUrl"> & Partial<Pick<MessageOrder, "fulfillment">>) {
  const actions = businessActions(o.status, o.paymentProvider, o.fulfillment).map((a) => ({
    text: a.label,
    callback_data: encodeAction(orderId, a.to),
  }));
  return {
    inline_keyboard: [
      ...(actions.length ? [actions] : []),
      [
        { text: "💬 WhatsApp al cliente", url: `https://wa.me/${o.phone}` },
        { text: "🔎 Ver pedido", url: o.trackingUrl },
      ],
    ],
  };
}

/** Mensaje de texto suelto al chat del negocio (resúmenes y alertas). `null` si Telegram no está configurado. */
export async function sendBusinessText(html: string): Promise<boolean | null> {
  const chatId = config.telegramChatId();
  if (!config.telegramBotToken() || !chatId) return null;
  await call("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  return true;
}

export async function sendBusinessTelegram(orderId: string, o: MessageOrder, headline: string): Promise<boolean | null> {
  const chatId = config.telegramChatId();
  if (!config.telegramBotToken() || !chatId) return null;
  await call("sendMessage", {
    chat_id: chatId,
    text: businessTelegramText(o, headline),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: telegramKeyboard(orderId, o),
  });
  return true;
}

export async function editBusinessMessage(chatId: number | string, messageId: number, orderId: string, o: MessageOrder, headline: string) {
  await call("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: businessTelegramText(o, headline),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: telegramKeyboard(orderId, o),
  });
}

export const answerCallback = (id: string, text: string, alert = false) =>
  call("answerCallbackQuery", { callback_query_id: id, text, show_alert: alert });

export const setTelegramWebhook = (url: string) =>
  call("setWebhook", {
    url,
    secret_token: config.telegramWebhookSecret(),
    allowed_updates: ["callback_query"],
    drop_pending_updates: true,
  });
