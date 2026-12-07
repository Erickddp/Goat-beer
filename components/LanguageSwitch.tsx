"use client";

import { useEffect, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import { LOCALE_META, pathFor, switchLocalePath, type Locale } from "@/lib/i18n/config";

/**
 * ES ↔ EN: lleva a la misma página en el otro idioma (/tienda ↔ /en/shop). Es un <a> normal porque cada idioma
 * tiene su propio layout raíz (Next recarga la página de todos modos). La ruta exacta se calcula ya en el
 * navegador para no leer la URL durante el prerender; antes de eso apunta al inicio del otro idioma.
 */
export default function LanguageSwitch({ className = "" }: { className?: string }) {
  const locale = useLocale();
  const t = useT();
  const other: Locale = locale === "es" ? "en" : "es";
  const [href, setHref] = useState(() => pathFor(other, "home"));

  useEffect(() => {
    const update = () => setHref(switchLocalePath(window.location.pathname, other, window.location.hash));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [other]);

  return (
    <a
      href={href}
      hrefLang={LOCALE_META[other].htmlLang}
      lang={LOCALE_META[other].htmlLang}
      aria-label={t.language.switchAria}
      title={t.language.switchName}
      onClick={() => setHref(switchLocalePath(window.location.pathname, other, window.location.hash))}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-foam/15 px-2 text-xs font-semibold tracking-[0.14em] text-foam-muted transition-colors hover:border-gold/60 hover:text-foam ${className}`}
    >
      {t.language.switchLabel}
    </a>
  );
}
