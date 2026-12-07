"use client";
/**
 * Manda un evento a /api/e. Sin cookies, sin identificadores guardados en el navegador:
 * el servidor cuenta personas por día con un hash que se renueva a diario (ver lib/analytics/server.ts).
 * Respeta "No rastrear" / Global Privacy Control: si están activos, no se manda nada.
 */
import type { EventName } from "./classify";

const optedOut = () =>
  typeof navigator !== "undefined" &&
  ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true || navigator.doNotTrack === "1");

export function track(name: EventName, extra: { id?: string; q?: number; r?: string; u?: string } = {}) {
  try {
    if (typeof window === "undefined" || optedOut()) return;
    const body = JSON.stringify({ n: name, p: location.pathname, w: window.innerWidth, ...extra });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/e", blob)) {
      void fetch("/api/e", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Medir nunca debe romper la página.
  }
}
