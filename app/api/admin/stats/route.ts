import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { getStats } from "@/lib/analytics/stats";

/** GET /api/admin/stats?days=7|30|90 — visitas, fuentes, embudo y ventas del periodo contra el anterior. */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const raw = Number(new URL(request.url).searchParams.get("days"));
  const days = [7, 30, 90, 365].includes(raw) ? raw : 30;
  return NextResponse.json(await getStats(days), { headers: { "Cache-Control": "no-store" } });
}
