import { NextResponse, after } from "next/server";
import { jsonOrNull, rateLimit } from "@/lib/security";
import { reportError } from "@/lib/observability/report";

/**
 * POST /api/errors — errores del navegador (los manda components/providers/ErrorReporter con sendBeacon).
 * { "message": "…", "path": "/tienda", "kind": "boundary" | "window" | "promise", "digest"?: "…" }
 * Público, así que: tope de tamaño, límite por IP, solo desde este mismo sitio y sin datos personales (scrub).
 * Si trae `digest`, el error nació en el servidor y ya lo registró instrumentation.ts: no se cuenta dos veces.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return new NextResponse(null, { status: 403 });
  const limit = await rateLimit(request, "client-error", 30, 600);
  if (!limit.ok) return new NextResponse(null, { status: 429 });

  const body = await jsonOrNull(request, 4_096);
  if (!body || typeof body !== "object") return new NextResponse(null, { status: 400 });
  const b = body as Record<string, unknown>;
  const message = typeof b.message === "string" ? b.message.trim().slice(0, 500) : "";
  if (!message) return new NextResponse(null, { status: 400 });
  if (typeof b.digest === "string" && b.digest) return new NextResponse(null, { status: 204 });

  const kind = b.kind === "boundary" || b.kind === "window" || b.kind === "promise" ? b.kind : "window";
  const path = typeof b.path === "string" && b.path.startsWith("/") ? b.path : null;
  after(() => reportError({ source: "client", scope: kind, error: message, path }));
  return new NextResponse(null, { status: 204 });
}
