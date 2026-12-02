import { NextResponse, connection } from "next/server";
import { db, hasDatabase } from "@/lib/db";
import { checkoutMode, config } from "@/lib/config";

/** GET /api/health — para monitoreo (UptimeRobot, n8n). No expone secretos, solo si están puestos. */
export async function GET() {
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
  const body = {
    ok: database !== "error",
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
  return NextResponse.json(body, { status: body.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
