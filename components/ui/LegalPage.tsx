import Link from "next/link";
import type { LegalDoc } from "@/content/legal";
import { site } from "@/content/site";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { LOCALE_META, pathFor, type Locale } from "@/lib/i18n/config";

/** Página de texto legal (términos y aviso de privacidad), con índice y fecha de actualización. */
export default function LegalPage({ doc, locale }: { doc: LegalDoc; locale: Locale }) {
  const t = getDictionary(locale);
  const date = new Date(`${site.legal.legalUpdated}T12:00:00`).toLocaleDateString(LOCALE_META[locale].intl, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return (
    <main id="contenido" className="flex-1">
      <article className="mx-auto max-w-3xl px-gutter pb-section pt-36 md:pt-44">
        <p className="text-eyebrow uppercase text-gold">{site.brand}</p>
        <h1 className="mt-3 font-display text-display-md font-light">{doc.title}</h1>
        <p className="mt-4 text-sm text-foam-faint">{t.legal.updated(date)}</p>
        <p className="mt-4 rounded-md border border-dashed border-gold/40 px-4 py-3 text-sm text-foam-muted">
          {t.legal.draft}
        </p>
        <p className="mt-8 text-lg text-foam-muted">{doc.intro}</p>

        <nav aria-labelledby="legal-toc" className="mt-10 border-y border-gold/10 py-6">
          <h2 id="legal-toc" className="text-eyebrow uppercase text-foam-faint">
            {t.legal.toc}
          </h2>
          <ol className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
            {doc.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="inline-flex min-h-9 items-center text-foam-muted underline-offset-4 hover:text-gold hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {doc.sections.map((s) => (
          <section key={s.id} id={s.id} className="mt-12 scroll-mt-28">
            <h2 className="font-display text-2xl font-light text-foam">{s.title}</h2>
            <div className="mt-4 space-y-4 text-foam-muted">
              {s.blocks.map((block, i) =>
                typeof block === "string" ? (
                  <p key={i}>{block}</p>
                ) : (
                  <ul key={i} className="list-disc space-y-1 pl-5 marker:text-gold">
                    {block.list.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ),
              )}
            </div>
          </section>
        ))}

        <Link
          href={pathFor(locale, "home")}
          className="mt-16 inline-flex min-h-12 items-center rounded-md border border-gold/60 px-6 text-foam transition-colors hover:border-gold hover:text-gold-soft"
        >
          {t.legal.back}
        </Link>
      </article>
    </main>
  );
}
