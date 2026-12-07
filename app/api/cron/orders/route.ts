import { NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { config, siteUrl } from "@/lib/config";
import { hasBearer, purgeRateLimits } from "@/lib/security";
import { expireStaleOrders, getOrderById, opsDigest, ordersPendingNotification } from "@/lib/orders/repo";
import { notifyOrder, notifyWeeklyReport } from "@/lib/notify";
import { weeklyReport } from "@/lib/reports/weekly";
import { checkStockAlerts } from "@/lib/inventory/check";
import { sendBusinessText } from "@/lib/notify/telegram";
import { dailyDigestText } from "@/lib/notify/messages";
import { openErrorCount, purgeOldErrors, reportError } from "@/lib/observability/report";
import { backupWarning, readBackupStatus } from "@/lib/backup/run";
import { purgeOldEvents } from "@/lib/analytics/server";

/**
 * GET /api/cron/orders — mantenimiento de pedidos.
 * Vercel Cron manda `Authorization: Bearer <CRON_SECRET>` solo (ver vercel.json).
 * En Vercel Hobby el cron corre una vez al día; para vencer reservas cada pocos minutos,
 * programa un nodo Schedule en n8n que llame a esta URL con la misma cabecera.
 *
 * 1. Vence pedidos `pending` con la reserva expirada y suelta su inventario.
 * 2. Reintenta los avisos de pedidos pagados que no se pudieron enviar.
 * 3. Limpia contadores viejos del límite de peticiones.
 * 4. Con `?digest=1` (el cron diario de vercel.json): resumen al Telegram del negocio con ventas,
 *    pendientes por entregar, pagados atorados (> 12 h) y pedidos por revisar.
 *    También: errores sin revisar de las últimas 24 h y si el respaldo diario falló o es viejo.
 * 5. Los lunes (hora del negocio) con `?digest=1`, o con `?weekly=1`: reporte de la semana anterior.
 */
export async function GET(request: Request) {
  if (!hasBearer(request, config.cronSecret())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ ok: true, skipped: "sin base de datos" });

  const expired = await expireStaleOrders(200);
  let notified = 0;
  for (const { id } of await ordersPendingNotification(20)) {
    const o = await getOrderById(id);
    if (!o) continue;
    if (await notifyOrder(id, o.status === "pending" ? "order.created" : "order.paid")) notified++;
  }
  const purged = await purgeRateLimits();
  await purgeOldErrors().catch((err) => reportError({ source: "job", scope: "cron", error: err }));
  await purgeOldEvents().catch((err) => reportError({ source: "job", scope: "cron", error: err }));
  // Vencer pedidos suelta inventario; y si algo se movió fuera de las rutas, aquí se alcanza.
  const stockAlerts = await checkStockAlerts();

  let digest: "sent" | "empty" | "no-channel" | "error" | undefined;
  if (new URL(request.url).searchParams.get("digest") === "1") {
    try {
      const d = await opsDigest(12);
      const [openErrors, backup] = await Promise.all([
        openErrorCount(24).catch(() => 0),
        readBackupStatus().then((s) => backupWarning(s, Boolean(config.backupKey()))).catch(() => null),
      ]);
      const text = dailyDigestText({
        ...d,
        openErrors,
        backupWarning: backup,
        stuck: d.stuck.map((s) => ({
          number: s.id.replace(/-/g, "").slice(0, 6).toUpperCase(),
          name: s.customer_name,
          hours: Math.floor((Date.now() - new Date(s.paid_at).getTime()) / 3_600_000),
        })),
        adminUrl: `${siteUrl()}/admin`,
      });
      if (!text) digest = "empty";
      else digest = (await sendBusinessText(text)) ? "sent" : "no-channel";
    } catch (err) {
      await reportError({ source: "job", scope: "cron-digest", error: err });
      digest = "error";
    }
  }
  let weekly: "sent" | "no-channel" | "error" | undefined;
  const params = new URL(request.url).searchParams;
  const monday = new Intl.DateTimeFormat("en-US", { timeZone: config.timeZone(), weekday: "short" }).format(new Date()) === "Mon";
  if (params.get("weekly") === "1" || (params.get("digest") === "1" && monday)) {
    try {
      weekly = (await notifyWeeklyReport(await weeklyReport())) ? "sent" : "no-channel";
    } catch (err) {
      await reportError({ source: "job", scope: "cron-weekly", error: err });
      weekly = "error";
    }
  }
  return NextResponse.json({ ok: true, expired, notified, purged, stockAlerts, digest, weekly });
}
