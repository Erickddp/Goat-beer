/**
 * Estadísticas: lo que se puede decidir sin base de datos. Puro: se prueba con `node --test`
 * y lo usan tanto el navegador (dispositivo) como el servidor (fuente, bots, validación).
 */

export const EVENT_NAMES = ["pageview", "add_to_cart", "checkout_start", "whatsapp_click", "social_click"] as const;
export type EventName = (typeof EVENT_NAMES)[number];
export type Device = "mobile" | "tablet" | "desktop";

export const deviceOf = (width: number): Device => (width < 768 ? "mobile" : width < 1024 ? "tablet" : "desktop");

/** Robots, vistas previas de enlaces y herramientas de medición: no son visitas. */
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python|node-fetch|axios|monitor|uptime|playwright|puppeteer/i;
export const isBot = (ua: string | null) => !ua || ua.length < 20 || BOT.test(ua);

const KNOWN: [RegExp, string][] = [
  [/(^|\.)google\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)(instagram\.com|l\.instagram\.com)$/, "Instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "Facebook"],
  [/(^|\.)(wa\.me|whatsapp\.com)$/, "WhatsApp"],
  [/(^|\.)(tiktok\.com)$/, "TikTok"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "X"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)(maps\.app\.goo\.gl|maps\.google\.)/, "Google Maps"],
];

/**
 * De dónde llegó: `utm_source` si viene en el enlace (p. ej. ?utm_source=instagram en la bio),
 * si no el sitio que lo mandó, y si no "Directo". El mismo sitio cuenta como navegación interna → null.
 */
export function sourceOf(referrer: string | null | undefined, utmSource: string | null | undefined, ownHost: string): string | null {
  const utm = utmSource?.trim().toLowerCase().replace(/[^\w .-]/g, "").slice(0, 40);
  if (utm) {
    const hit = KNOWN.find(([, label]) => label.toLowerCase().replace(/\s/g, "") === utm.replace(/[\s_-]/g, ""));
    return hit ? hit[1] : utm;
  }
  if (!referrer) return "Directo";
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "Directo";
  }
  if (host === ownHost.replace(/^www\./, "")) return null;
  return KNOWN.find(([re]) => re.test(host))?.[1] ?? host.slice(0, 40);
}

/** Ruta para agrupar: sin query, sin token de pedido, sin "/" final. `null` si no se mide (panel, API). */
export function trackPath(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  let p = path.split(/[?#]/)[0].slice(0, 200);
  if (p.length > 1) p = p.replace(/\/+$/, "");
  if (/^\/(admin|api|_next)(\/|$)/.test(p)) return null;
  return p.replace(/^\/pedido\/[^/]+/, "/pedido").replace(/^\/en\/order\/[^/]+/, "/en/order");
}

export interface TrackInput {
  name: EventName;
  path: string;
  source: string | null;
  device: Device | null;
  productId: string | null;
  quantity: number | null;
}

/** Valida lo que manda el navegador. `null` = se descarta en silencio. */
export function parseTrack(body: unknown, ownHost: string): TrackInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const name = EVENT_NAMES.find((n) => n === b.n);
  const path = trackPath(b.p);
  if (!name || !path) return null;
  const device = b.w === undefined ? null : typeof b.w === "number" && b.w > 0 && b.w < 10_000 ? deviceOf(b.w) : null;
  // La fuente solo cuenta en la primera página de la visita (el navegador manda r/u solo ahí).
  const source = name === "pageview" && (b.r !== undefined || b.u !== undefined)
    ? sourceOf(typeof b.r === "string" ? b.r : null, typeof b.u === "string" ? b.u : null, ownHost)
    : null;
  const productId = typeof b.id === "string" && /^[\w-]{1,80}$/.test(b.id) ? b.id : null;
  const quantity = typeof b.q === "number" && Number.isInteger(b.q) && b.q >= 1 && b.q <= 999 ? b.q : null;
  if (name === "add_to_cart" && !productId) return null;
  return { name, path, source, device, productId, quantity };
}
