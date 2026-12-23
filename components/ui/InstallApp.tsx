"use client";

import { useState } from "react";
import { promptInstall, useInstallState } from "@/lib/pwa";

export interface InstallAppCopy {
  title: string;
  body: string;
  button: string;
  iosHint: string;
}

/**
 * Botón "Instalar app". En Chrome/Android abre el diálogo nativo; en iPhone explica Compartir → Agregar a inicio.
 * No se muestra si ya está instalada o si el navegador no permite instalar.
 */
export default function InstallApp({ copy, className = "" }: { copy: InstallAppCopy; className?: string }) {
  const state = useInstallState();
  const [showIos, setShowIos] = useState(false);
  if (state === "installed" || state === "unavailable") return null;

  return (
    <div className={className}>
      <p className="text-eyebrow text-foam-faint">{copy.title}</p>
      <p className="mt-3 max-w-xs text-sm text-foam-muted">{copy.body}</p>
      <button
        type="button"
        onClick={() => (state === "prompt" ? void promptInstall() : setShowIos((v) => !v))}
        aria-expanded={state === "ios" ? showIos : undefined}
        className="mt-4 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-gold/60 px-5 text-foam transition-colors duration-200 hover:border-gold hover:text-gold-soft"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-5">
          <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          <path d="M12 7.5v7M9 11.5l3 3 3-3" />
        </svg>
        {copy.button}
      </button>
      {state === "ios" && showIos && (
        <p role="status" className="mt-3 max-w-xs text-sm text-foam-muted">
          {copy.iosHint}
        </p>
      )}
    </div>
  );
}
