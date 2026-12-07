"use client";

import { useCatalog } from "@/lib/catalog/store";
import { useLocale, useT } from "@/lib/i18n/client";

/** Aviso cuando el dueño pausó las ventas desde el panel. No aparece si la tienda está abierta. */
export default function StorePausedNotice({ className = "" }: { className?: string }) {
  const store = useCatalog((s) => s.store);
  const t = useT();
  // El mensaje del dueño se escribe en español: en inglés se muestra el aviso genérico.
  const english = useLocale() !== "es";
  if (!store.paused) return null;
  return (
    <p role="status" className={`rounded-md border border-gold/25 bg-ruby/25 px-4 py-3 text-sm text-foam ${className}`}>
      {english ? t.shop.pausedDefault : store.message || t.shop.pausedDefault}
    </p>
  );
}
