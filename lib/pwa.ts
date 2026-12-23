"use client";

import { useSyncExternalStore } from "react";

/** Evento de Chrome/Edge/Android para mostrar el diálogo de instalación cuando nosotros queramos. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState =
  /** Ya abierta como app instalada. */
  | "installed"
  /** El navegador ofrece instalar con un botón nuestro (Chrome, Edge, Samsung Internet). */
  | "prompt"
  /** iPhone/iPad en Safari: se instala desde Compartir → Agregar a inicio. */
  | "ios"
  /** Navegador sin instalación o aún sin decidir. */
  | "unavailable";

let deferred: BeforeInstallPromptEvent | null = null;
let state: InstallState = "unavailable";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function detect(): InstallState {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "installed";
  if (deferred) return "prompt";
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "unavailable";
}

let started = false;
/** Registra el service worker y escucha el evento de instalación. Idempotente; solo en producción. */
export function startPwa() {
  if (started || typeof window === "undefined") return;
  started = true;
  state = detect();
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    state = detect();
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    state = "installed";
    emit();
  });
  emit();
  if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
    const register = () => navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }
}

/** Abre el diálogo nativo de instalación. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const ev = deferred;
  deferred = null;
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  state = outcome === "accepted" ? "installed" : detect();
  emit();
  return outcome === "accepted";
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useInstallState = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => "unavailable" as InstallState,
  );
