import { NextResponse } from "next/server";
import { getStorefront } from "@/lib/catalog/server";
import { buildListing } from "@/lib/catalog/listing";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/config";

/**
 * GET /api/catalog — vitrina pública (sin datos sensibles): cervezas, presentaciones con precio y
 * disponibilidad, y el listado ya agrupado por cerveza. Para un front nuevo, una app o el agente de WhatsApp.
 * Misma caché que la tienda (se renueva al editar en el panel). Para cobrar manda el servidor, no esto.
 * `?lang=en` devuelve los textos en inglés (lo que no esté traducido sale en español).
 */
export async function GET(request: Request) {
  const lang = new URL(request.url).searchParams.get("lang");
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const { beers, products, store } = await getStorefront(locale);
  return NextResponse.json(
    { locale, store, beers, products, listing: buildListing(beers, products) },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
  );
}
