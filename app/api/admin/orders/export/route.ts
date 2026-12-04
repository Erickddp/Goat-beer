import { adminGuard } from "@/lib/admin";
import { config } from "@/lib/config";
import { ordersForExport } from "@/lib/orders/repo";
import { ordersCsv, shiftDay, startOfDay } from "@/lib/orders/csv";

/**
 * GET /api/admin/orders/export?from=2026-12-01&to=2026-12-31&all=1 — CSV de pedidos (una fila por artículo).
 * Fechas en la zona horaria del negocio, `to` incluido. Por defecto: últimos 30 días y solo cobrados; `all=1` incluye
 * esperando pago, vencidos y cancelados. Máximo 366 días por descarga.
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const q = new URL(request.url).searchParams;
  const tz = config.timeZone();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const toDay = DAY.test(q.get("to") ?? "") ? q.get("to")! : today;
  const fromDay = DAY.test(q.get("from") ?? "") ? q.get("from")! : shiftDay(toDay, -29);
  const from = startOfDay(fromDay, tz);
  const to = startOfDay(shiftDay(toDay, 1), tz);
  if (!(from < to) || to.getTime() - from.getTime() > 367 * 86_400_000) {
    return Response.json({ error: "Rango de fechas inválido (máximo un año)." }, { status: 400 });
  }
  const rows = await ordersForExport(from, to, q.get("all") !== "1");
  return new Response(ordersCsv(rows, tz), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pedidos-${fromDay}-a-${toDay}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
