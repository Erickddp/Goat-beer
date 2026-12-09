import InstagramFloat from "@/components/ui/InstagramFloat";
import { Suspense, type ReactNode } from "react";
import SmoothScroll from "@/components/providers/SmoothScroll";
import Header from "@/components/Header";
import Footer from "@/components/sections/Footer";
import CartRoot from "@/components/cart/CartRoot";
import Preloader from "@/components/ui/Preloader";
import DeferredCursor from "@/components/ui/DeferredCursor";
import AgeGate from "@/components/hero/AgeGate";
import SoundToggle from "@/components/hero/SoundToggle";
import MobileCartBar from "@/components/cart/MobileCartBar";
import CatalogSync from "@/components/providers/CatalogSync";
import ErrorReporter from "@/components/providers/ErrorReporter";
import Analytics from "@/components/providers/Analytics";
import { getStorefront } from "@/lib/catalog/server";
import { LocaleProvider } from "@/lib/i18n/client";
import { LOCALE_META, type Locale } from "@/lib/i18n/config";
import { fontClasses } from "@/lib/fonts";

/** Antes del primer pintado: ocultar preloader (ya visto en la sesión) y age gate (edad ya confirmada). */
const preloadScript = `try{if(sessionStorage.getItem("goat-preloaded")==="1")document.documentElement.classList.add("preloaded");if(localStorage.getItem("goat-age-ok")==="1")document.documentElement.classList.add("age-ok")}catch(e){}`;

/**
 * Documento completo del sitio público. Lo usan los dos layouts raíz (`app/(es)` y `app/(en)`):
 * cada idioma tiene su propio `<html lang>` y su catálogo traducido; el resto es idéntico.
 */
export default async function SiteShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const { products: catalog, beers, store } = await getStorefront(locale);
  return (
    <html lang={LOCALE_META[locale].htmlLang} className={`${fontClasses} h-full antialiased`} suppressHydrationWarning>
      {/* El <head> del layout raíz (este componente es el documento completo de los dos layouts). */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: preloadScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <LocaleProvider locale={locale}>
          <Preloader />
          <AgeGate />
          <SmoothScroll>
            <Header />
            {children}
            <Footer locale={locale} beers={beers} />
          </SmoothScroll>
          <CatalogSync products={catalog} beers={beers} store={store} />
          <CartRoot />
          <ErrorReporter />
          {/* usePathname lee la URL: dentro de Suspense para no frenar el prerender. */}
          <Suspense fallback={null}>
            <Analytics />
          </Suspense>
          {/* Leen la ruta (usePathname): dentro de Suspense, igual que Analytics. */}
          <Suspense fallback={null}>
            <SoundToggle />
            <InstagramFloat />
            <MobileCartBar />
          </Suspense>
          <DeferredCursor />
        </LocaleProvider>
        <div aria-hidden className="film-grain" />
      </body>
    </html>
  );
}
