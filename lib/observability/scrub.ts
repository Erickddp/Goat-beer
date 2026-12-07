/**
 * Limpia datos personales y secretos de los mensajes de error antes de guardarlos o mandarlos a Telegram.
 * Puro: se prueba con `node --test`.
 */

const RULES: [RegExp, string][] = [
  // Cadenas de conexión con usuario y contraseña.
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s:/@]+:[^\s@/]+@/gi, "$1***@"],
  // Bearer / tokens de APIs.
  [/\b(bearer|token|secret|key|password|pwd)([=:\s"']+)[^\s"'&,;]{6,}/gi, "$1$2***"],
  [/\b(APP_USR|TEST)-[\w-]{10,}/g, "$1-***"],
  [/\bvercel_blob_rw_[\w]+/gi, "vercel_blob_rw_***"],
  [/\bbot\d{6,}:[\w-]{20,}/g, "bot***"],
  // Correos.
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "***@***"],
  // Teléfonos y otros números largos (tarjetas, CLABE). Deja ver los últimos 2 dígitos.
  [/(?<![\w-])\+?\d[\d\s-]{6,}(\d{2})(?![\w-])/g, "***$1"],
  // Tokens hexadecimales largos (enlaces de pedido, firmas).
  [/\b[a-f0-9]{32,}\b/gi, "***"],
];

export function scrubText(text: string, max = 500): string {
  let out = text;
  for (const [re, to] of RULES) out = out.replace(re, to);
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

/** Ruta sin query string y sin el token de /pedido/<token> o /en/order/<token> (el token da acceso al pedido). */
export function scrubPath(path: string | null | undefined): string | null {
  if (!path) return null;
  const clean = path.split(/[?#]/)[0].slice(0, 200);
  return clean.replace(/^\/(pedido|en\/order|api\/orders)\/[^/]+/, "/$1/[token]");
}

/**
 * Huella del error para agrupar repeticiones: mismo origen + ruta + mensaje sin números ni ids.
 * Así "timeout tras 8001 ms" y "timeout tras 8003 ms" cuentan como el mismo problema.
 */
export function fingerprintOf(source: string, scope: string, path: string | null, message: string): string {
  const norm = message
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .slice(0, 200);
  return `${source}|${scope}|${path ?? ""}|${norm}`;
}

/** ¿Vale la pena avisar ahora? Primera vez, o pasó el periodo de silencio desde el último aviso. */
export function shouldAlert(
  e: { count: number; lastAlertAt: Date | null; source: "server" | "client" | "job" },
  now: Date,
  quietMinutes: number,
  clientThreshold: number,
): boolean {
  // Errores del navegador: extensiones y redes malas generan ruido; avisar solo si se repite.
  if (e.source === "client" && e.count < clientThreshold) return false;
  if (!e.lastAlertAt) return true;
  return now.getTime() - e.lastAlertAt.getTime() >= quietMinutes * 60_000;
}
