import type { Metadata } from "next";
import Link from "next/link";
import { fontClasses } from "@/lib/fonts";
import { getDictionary } from "@/lib/i18n/dictionaries";
import "./globals.css";

const es = getDictionary("es").notFound;
const en = getDictionary("en").notFound;

export const metadata: Metadata = { title: "404 · Drunk G.O.A.T. Brewery", robots: { index: false } };

/**
 * 404 de rutas que no existen en ningún idioma (/lo-que-sea, /en/whatever). Con dos layouts raíz no hay uno
 * común donde componerla, así que es un documento propio y bilingüe: no sabemos en qué idioma venía la persona.
 */
export default function GlobalNotFound() {
  return (
    <html lang="es-MX" className={`${fontClasses} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <main id="contenido" className="flex flex-1 items-center">
          <section className="mx-auto max-w-xl px-gutter py-section text-center">
            <p className="font-display text-display-xl font-light text-gold/80">404</p>
            <h1 className="mt-4 font-display text-display-md font-light">{es.heading}</h1>
            <p className="mt-6 text-lg text-foam-muted">{es.body}</p>
            <p lang="en-US" className="mt-6 text-foam-faint">
              {en.heading}. {en.body}
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-4">
              <Link href="/tienda" className="inline-flex min-h-12 items-center rounded-md bg-gold px-6 font-semibold text-ink transition-colors hover:bg-gold-soft">
                {es.shop}
              </Link>
              <Link href="/en/shop" lang="en-US" className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-gold/60">
                {en.shop}
              </Link>
            </div>
          </section>
        </main>
        <div aria-hidden className="film-grain" />
      </body>
    </html>
  );
}
