import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { jsonOrNull } from "@/lib/security";
import { openErrors, resolveErrors } from "@/lib/observability/report";

/** GET /api/admin/errors — errores sin revisar (ya sin datos personales), el más reciente primero. */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  return NextResponse.json({ errors: await openErrors(30) }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * PATCH /api/admin/errors — { "ids": ["12", "15"] } o { "all": true }: marcar como revisados.
 * Si un error revisado vuelve a pasar, reaparece y se avisa otra vez.
 */
export async function PATCH(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const body = ((await jsonOrNull(request)) ?? {}) as { ids?: unknown; all?: unknown };
  if (body.all === true) return NextResponse.json({ resolved: await resolveErrors("all") });
  if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 100) {
    return NextResponse.json({ error: "Manda ids (lista) o all: true." }, { status: 400 });
  }
  return NextResponse.json({ resolved: await resolveErrors(body.ids.map(String)) });
}
