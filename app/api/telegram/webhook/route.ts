import { jsonOrNull } from "@/lib/security";
import { NextResponse, after } from "next/server";
import { checkStockAlerts } from "@/lib/inventory/check";
import { createHash, timingSafeEqual } from "node:crypto";
import { hasDatabase } from "@/lib/db";
import { config } from "@/lib/config";
import { getOrderById, transitionOrder } from "@/lib/orders/repo";
import { isOrderStatus } from "@/lib/orders/status";
import { notifyOrder, toMessageOrder } from "@/lib/notify";
import { statusName } from "@/lib/notify/messages";
import { answerCallback, decodeAction, editBusinessMessage } from "@/lib/notify/telegram";

/**
 * POST /api/telegram/webhook — clics en los botones del aviso de pedido.
 * Solo acepta: la cabecera secreta que registró /api/telegram/setup y el chat del negocio (TELEGRAM_CHAT_ID).
 * El negocio toca "Preparando" / "En camino" / "Entregado" / "Ya pagó" y el comprador recibe el aviso al momento.
 */
interface CallbackUpdate {
  callback_query?: {
    id: string;
    data?: string;
    from: { first_name?: string; username?: string };
    message?: { message_id: number; chat: { id: number } };
  };
}

const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export async function POST(request: Request) {
  const secret = config.telegramWebhookSecret();
  const got = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !same(got, secret)) return NextResponse.json({ ok: false }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ ok: true });

  const update = ((await jsonOrNull(request, 65_536)) ?? {}) as CallbackUpdate;
  const cb = update.callback_query;
  if (!cb?.data || !cb.message) return NextResponse.json({ ok: true });

  // Solo el chat del negocio puede operar pedidos, aunque alguien reenvíe el mensaje.
  if (String(cb.message.chat.id) !== String(config.telegramChatId())) {
    await answerCallback(cb.id, "Este chat no puede cambiar pedidos.", true).catch(() => {});
    return NextResponse.json({ ok: true });
  }

  const action = decodeAction(cb.data);
  if (!action || !isOrderStatus(action.to)) {
    await answerCallback(cb.id, "Botón inválido.").catch(() => {});
    return NextResponse.json({ ok: true });
  }

  const who = cb.from.username ? `@${cb.from.username}` : (cb.from.first_name ?? "Telegram");
  const result = await transitionOrder(action.orderId, action.to, "admin", `Desde Telegram por ${who}`);
  if (!result.ok) {
    const msg = result.reason === "not_found" ? "No encontré ese pedido." : `Ya no se puede pasar a "${statusName(action.to)}".`;
    await answerCallback(cb.id, msg, true).catch(() => {});
  } else {
    await answerCallback(cb.id, result.changed ? `Listo: ${statusName(action.to, result.order.fulfillment)}` : "Ya estaba así.").catch(() => {});
  }

  // Refresca el mensaje con el estado real y los botones que siguen.
  const order = await getOrderById(action.orderId);
  if (order) {
    await editBusinessMessage(cb.message.chat.id, cb.message.message_id, order.id, toMessageOrder(order),
      `Pedido ${statusName(order.status, order.fulfillment)} (${who})`).catch((e) => console.error("[telegram] edit:", e));
  }

  if (result.ok && result.changed) {
    const event = result.order.status === "paid" ? "order.paid" : "order.status_changed";
    after(() => notifyOrder(action.orderId, event, { skip: ["telegram"] }));
    after(() => checkStockAlerts());
  }
  return NextResponse.json({ ok: true });
}
