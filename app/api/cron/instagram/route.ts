import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { config } from "@/lib/config";
import { hasBearer } from "@/lib/security";
import { INSTAGRAM_TAG, refreshToken } from "@/lib/instagram/server";

/**
 * GET /api/cron/instagram — cada semana renueva el token de Instagram (vence a los 60 días)
 * y refresca la galería del home. Vercel Cron manda `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(request: Request) {
  if (!hasBearer(request, config.cronSecret())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!process.env.INSTAGRAM_ACCESS_TOKEN) return NextResponse.json({ ok: true, skipped: "sin INSTAGRAM_ACCESS_TOKEN" });
  const result = await refreshToken();
  revalidateTag(INSTAGRAM_TAG, { expire: 0 });
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
