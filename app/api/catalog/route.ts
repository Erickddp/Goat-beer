import { NextResponse } from "next/server";
import { getStorefront } from "@/lib/catalog/server";
import { buildListing } from "@/lib/catalog/listing";

/**
 * GET /api/catalog — vitrina pública (sin datos sensibles): cervezas, presentaciones con precio y
 * disponibilidad, y el listado ya agrupado por cerveza. Para un front nuevo, una app o el agente de WhatsApp.
 * Misma caché que la tienda (se renueva al editar en el panel). Para cobrar manda el servidor, no esto.
 */
export async function GET() {
  const { beers, products, store } = await getStorefront();
  return NextResponse.json(
    { store, beers, products, listing: buildListing(beers, products) },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
  );
}
