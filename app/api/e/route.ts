import { NextResponse, after } from "next/server";
import { hasDatabase } from "@/lib/db";
import { jsonOrNull, rateLimit } from "@/lib/security";
import { isBot, parseTrack } from "@/lib/analytics/classify";
import { recordEvent } from "@/lib/analytics/server";
import { reportError } from "@/lib/observability/report";

/**
 * POST /api/e — estadísticas propias (pageview, add_to_cart, checkout_start, whatsapp_click, social_click).
 * { "n": "pageview", "p": "/tienda", "w": 390, "r"?: "https://instagram.com/", "u"?: "instagram", "id"?: "…", "q"?: 2 }
 * Responde 204 siempre que pueda: el navegador no espera nada. Descarta bots, otros sitios y
 * quien pide no ser rastreado (Sec-GPC / DNT).
 */
export async function POST(request: Request) {
  const none = new NextResponse(null, { status: 204 });
  if (!hasDatabase()) return none;
  const h = request.headers;
  const own = new URL(request.url);
  const origin = h.get("origin");
  if (origin && origin !== own.origin) return none;
  if (h.get("sec-gpc") === "1" || h.get("dnt") === "1" || isBot(h.get("user-agent"))) return none;

  const event = parseTrack(await jsonOrNull(request, 2_048), own.hostname);
  if (!event) return none;
  const limit = await rateLimit(request, "track", 300, 600);
  if (!limit.ok) return none;
  after(() => recordEvent(request, event).catch((err) => reportError({ source: "server", scope: "analytics", error: err, path: "/api/e" })));
  return none;
}
