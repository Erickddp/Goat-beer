"use client";
/**
 * Manda un error del navegador a /api/errors. Sin dependencias y sin datos del usuario:
 * solo el mensaje, la ruta y de dónde vino. Máximo 5 por página para no saturar si algo entra en bucle.
 */
let sent = 0;
const seen = new Set<string>();

export function reportClientError(error: unknown, kind: "boundary" | "window" | "promise") {
  try {
    if (typeof window === "undefined" || sent >= 5) return;
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    const digest = typeof error === "object" && error !== null && "digest" in error ? String((error as { digest: unknown }).digest) : undefined;
    if (!message || seen.has(message)) return;
    seen.add(message);
    sent++;
    const body = JSON.stringify({ message: message.slice(0, 500), path: location.pathname, kind, digest });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/errors", blob)) {
      void fetch("/api/errors", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Reportar nunca debe romper la página.
  }
}
