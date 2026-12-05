import "server-only";
import { syncStockAlerts } from "./alerts.ts";
import { notifyStockAlerts } from "../notify/index.ts";
import { reportError } from "../observability/report.ts";

/**
 * Revisa niveles y avisa lo que empeoró. Para llamar con `after()` después de cualquier cosa que mueva
 * inventario (pedido nuevo, pago, cancelación, ajuste en el panel) y en el cron. Nunca lanza.
 */
export async function checkStockAlerts(): Promise<number> {
  try {
    const alerts = await syncStockAlerts();
    await notifyStockAlerts(alerts);
    return alerts.length;
  } catch (err) {
    await reportError({ source: "job", scope: "stock-alerts", error: err });
    return 0;
  }
}
