import { NextResponse, connection } from "next/server";
import { db, hasDatabase } from "@/lib/db";
import { checkoutMode, config } from "@/lib/config";
import { hasBearer } from "@/lib/security";

/**
 * GET /api/health — para monitoreo (UptimeRobot, n8n).
 * Público: solo `ok` y el estado de la base. Con `Authorization: Bearer <CRON_SECRET>` también dice qué
 * integraciones están configuradas (nunca los valores): así nadie de fuera sabe si falta la firma del webhook.
 */
export async function GET(request: Request) {
  await connection(); // siempre en tiempo real, nunca prerenderizado en el build
  let database: "off" | "ok" | "error" = "off";
  if (hasDatabase()) {
    try {
      await db()`select 1`;
      database = "ok";
    } catch {
      database = "error";
    }
  }
  const ok = database !== "error";
  const headers = { "Cache-Control": "no-store" };
  if (!hasBearer(request, config.cronSecret())) {
    return NextResponse.json({ ok, database }, { status: ok ? 200 : 503, headers });
  }
  const body = {
    ok,
    checkoutMode: checkoutMode(),
    database,
    payments: Boolean(config.mpAccessToken()),
    webhookSignature: Boolean(config.mpWebhookSecret()),
    notifications: {
      telegram: Boolean(config.telegramBotToken() && config.telegramChatId()),
      whatsapp: Boolean(config.whatsappToken() && config.whatsappPhoneNumberId()),
      n8n: Boolean(config.n8nOrdersWebhookUrl()),
      email: Boolean(config.resendApiKey()),
    },
    admin: Boolean(config.adminToken()),
    cron: Boolean(config.cronSecret()),
  };
  return NextResponse.json(body, { status: ok ? 200 : 503, headers });
}
