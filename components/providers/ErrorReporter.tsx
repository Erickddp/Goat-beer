"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/observability/client";

/**
 * Escucha errores de JavaScript que no atrapó nadie y los reporta.
 * Solo los de nuestro propio código (mismo origen): las extensiones del navegador generan mucho ruido.
 */
export default function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      if (!e.filename || !e.filename.startsWith(location.origin)) return;
      reportClientError(e.error ?? e.message, "window");
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const stack = e.reason instanceof Error ? (e.reason.stack ?? "") : "";
      // Solo si el stack pasa por nuestros archivos (/_next/); si no hay stack no sabemos de dónde vino.
      if (!stack.includes(`${location.origin}/_next/`)) return;
      reportClientError(e.reason, "promise");
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
