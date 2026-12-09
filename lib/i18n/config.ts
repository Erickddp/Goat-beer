/**
 * Idiomas del sitio y mapa de rutas. Español va sin prefijo (/tienda); inglés vive bajo /en con rutas en inglés (/en/shop).
 * Puro: lo usan servidor, cliente, sitemap y pruebas. Agregar un idioma = un código aquí + sus rutas + su diccionario.
 */

export const LOCALES = ["es", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "es";

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

/** Para <html lang>, Open Graph e Intl. */
export const LOCALE_META: Record<Locale, { htmlLang: string; og: string; intl: string; label: string; short: string }> = {
  es: { htmlLang: "es-MX", og: "es_MX", intl: "es-MX", label: "Español", short: "ES" },
  en: { htmlLang: "en-US", og: "en_US", intl: "en-US", label: "English", short: "EN" },
};

/** Páginas públicas con versión por idioma. */
export type RouteKey = "home" | "shop" | "beer" | "privacy" | "terms" | "rules" | "order";

const ROUTES: Record<RouteKey, Record<Locale, string>> = {
  home: { es: "/", en: "/en" },
  shop: { es: "/tienda", en: "/en/shop" },
  beer: { es: "/tienda/", en: "/en/shop/" },
  privacy: { es: "/aviso-de-privacidad", en: "/en/privacy" },
  terms: { es: "/terminos", en: "/en/terms" },
  rules: { es: "/reglas-de-venta", en: "/en/sales-rules" },
  order: { es: "/pedido/", en: "/en/order/" },
};

/** Ruta de una página en un idioma. `beer` y `order` llevan el slug o token. */
export function pathFor(locale: Locale, route: RouteKey, param?: string): string {
  const base = ROUTES[route][locale];
  if (route === "beer" || route === "order") return `${base}${encodeURIComponent(param ?? "")}`;
  return base;
}

/** Ancla de una sección del home ("/#historia", "/en#historia"). Los ids de sección no cambian por idioma. */
export function sectionHref(locale: Locale, id: string): string {
  return locale === "es" ? `/#${id}` : `/en#${id}`;
}

/** Idioma de una ruta: todo lo que empieza con /en es inglés. */
export function localeOfPath(pathname: string): Locale {
  return pathname === "/en" || pathname.startsWith("/en/") ? "en" : "es";
}

/** Qué página es y con qué parámetro, en cualquiera de los dos idiomas. null = sin equivalente (admin, API…). */
export function matchRoute(pathname: string): { route: RouteKey; param?: string } | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  for (const route of Object.keys(ROUTES) as RouteKey[]) {
    for (const locale of LOCALES) {
      const base = ROUTES[route][locale];
      if (route === "beer" || route === "order") {
        if (path.startsWith(base) && path.length > base.length && !path.slice(base.length).includes("/")) {
          return { route, param: decodeURIComponent(path.slice(base.length)) };
        }
      } else if (path === base) {
        return { route };
      }
    }
  }
  return null;
}

/**
 * La misma página en otro idioma (selector ES/EN y hreflang). Si la ruta no tiene equivalente, manda al inicio de ese idioma.
 * El hash (#historia) se conserva: los ids de sección son iguales en los dos idiomas.
 */
export function switchLocalePath(pathname: string, to: Locale, hash = ""): string {
  const m = matchRoute(pathname);
  const target = m ? pathFor(to, m.route, m.param) : pathFor(to, "home");
  if (!hash || (m && m.route !== "home")) return target;
  return `${target}${hash.startsWith("#") ? hash : `#${hash}`}`;
}

/** hreflang de una página: { "es-MX": "/tienda", "en-US": "/en/shop", "x-default": "/tienda" }. */
export function languageAlternates(route: RouteKey, param?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of LOCALES) out[LOCALE_META[l].htmlLang] = pathFor(l, route, param);
  out["x-default"] = pathFor(DEFAULT_LOCALE, route, param);
  return out;
}

/** Formato de dinero por idioma. Los precios siempre están en pesos: en inglés sale "MX$120.00" para que nadie lo lea como dólares. */
export function formatMoney(cents: number, locale: Locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(LOCALE_META[locale].intl, { style: "currency", currency: "MXN" }).format(cents / 100);
}
