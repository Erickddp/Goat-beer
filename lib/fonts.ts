import { Fraunces, Manrope } from "next/font/google";

// Sin precarga: el preloader cubre el primer segundo, así el cambio de fuente no
// se ve y las fuentes salen de la ruta crítica del LCP (Lighthouse móvil).
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["SOFT", "WONK", "opsz"],
  display: "swap",
  preload: false,
  adjustFontFallback: true,
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

/** Variables CSS de las dos familias, para el `<html>` de cualquier documento (layouts y 404 global). */
export const fontClasses = `${fraunces.variable} ${manrope.variable}`;
