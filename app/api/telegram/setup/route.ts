import { NextResponse } from "next/server";
import { config, siteUrl } from "@/lib/config";
import { hasBearer } from "@/lib/security";
import { setTelegramWebhook } from "@/lib/notify/telegram";

/**
 * POST /api/telegram/setup — registra en Telegram la URL de los botones. Se corre una vez por dominio.
 *   curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://<dominio>/api/telegram/setup
 */
export async function POST(request: Request) {
  if (!hasBearer(request, config.adminToken())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!config.telegramBotToken() || !config.telegramWebhookSecret()) {
    return NextResponse.json({ error: "Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_WEBHOOK_SECRET." }, { status: 400 });
  }
  const url = `${siteUrl()}/api/telegram/webhook`;
  try {
    await setTelegramWebhook(url);
    return NextResponse.json({ ok: true, url });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error" }, { status: 502 });
  }
}
