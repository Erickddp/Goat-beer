import Link from "next/link";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { pathFor, type Locale } from "@/lib/i18n/config";

/** 404 con la marca (cuando una página llama a notFound(): cerveza o pedido que no existe). */
export default function NotFoundView({ locale }: { locale: Locale }) {
  const t = getDictionary(locale).notFound;
  return (
    <main id="contenido" className="flex flex-1 items-center">
      <section className="mx-auto max-w-xl px-gutter py-section text-center">
        <p className="font-display text-display-xl font-light text-gold/80">404</p>
        <h1 className="mt-4 font-display text-display-md font-light">{t.heading}</h1>
        <p className="mt-6 text-lg text-foam-muted">{t.body}</p>
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link
            href={pathFor(locale, "shop")}
            className="inline-flex min-h-12 items-center rounded-md bg-gold px-6 font-semibold text-ink transition-colors hover:bg-gold-soft"
          >
            {t.shop}
          </Link>
          <Link
            href={pathFor(locale, "home")}
            className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-gold/60"
          >
            {t.home}
          </Link>
        </div>
      </section>
    </main>
  );
}
