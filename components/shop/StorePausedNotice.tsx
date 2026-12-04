"use client";

import { useCatalog } from "@/lib/catalog/store";
import { DEFAULT_PAUSE_MESSAGE_CLIENT } from "@/lib/settings-client";

/** Aviso cuando el dueño pausó las ventas desde el panel. No aparece si la tienda está abierta. */
export default function StorePausedNotice({ className = "" }: { className?: string }) {
  const store = useCatalog((s) => s.store);
  if (!store.paused) return null;
  return (
    <p role="status" className={`rounded-md border border-gold/25 bg-ruby/25 px-4 py-3 text-sm text-foam ${className}`}>
      {store.message || DEFAULT_PAUSE_MESSAGE_CLIENT}
    </p>
  );
}
