"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./config";
import { getDictionary } from "./dictionaries";

/**
 * Idioma para los componentes de cliente. Lo fija el layout raíz de cada idioma (`app/(es)`, `app/(en)`),
 * así que un componente no necesita saber en qué ruta está: `const t = useT()`.
 */
const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = (): Locale => useContext(LocaleContext);
export const useT = () => getDictionary(useLocale());
