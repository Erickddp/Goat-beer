import Link from "next/link";
import Wordmark from "@/components/ui/Wordmark";
import InstallApp from "@/components/ui/InstallApp";
import { InstagramGlyph } from "@/components/ui/Icons";
import { instagram } from "@/content/instagram";
import { site } from "@/content/site";
import type { Beer } from "@/content/beers";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { pathFor, sectionHref, type Locale } from "@/lib/i18n/config";

/** Footer: todas las cervezas (las próximas marcadas), navegación, redes y leyendas legales siempre visibles. */
export default function Footer({ locale, beers }: { locale: Locale; beers: Beer[] }) {
  const sorted = [...beers].sort((a, b) => Number(a.status === "coming-soon") - Number(b.status === "coming-soon"));
  const t = getDictionary(locale);
  const NAV = [
    { href: sectionHref(locale, "historia"), label: t.nav.story },
    { href: sectionHref(locale, "ficha"), label: t.nav.specs },
    { href: sectionHref(locale, "maridaje"), label: t.nav.pairing },
    { href: pathFor(locale, "shop"), label: t.nav.shop },
    { href: sectionHref(locale, "pedidos"), label: t.nav.order },
  ];
  return (
    <footer className="site-footer theme-dark cv-auto relative bg-ink">
      {/* Leyenda principal */}
      <div className="border-b border-gold/10">
        <div className="mx-auto flex max-w-site flex-col items-center gap-3 px-gutter py-12 text-center md:flex-row md:justify-between md:text-left">
          <p className="font-display text-display-md font-light italic text-gold">
            {t.site.responsibleDrinking}
          </p>
          <p className="text-lg font-semibold text-foam">
            {t.site.underageNotice}
          </p>
        </div>
      </div>

      <div className="mx-auto grid max-w-site gap-12 px-gutter py-16 sm:grid-cols-2 lg:grid-cols-12">
        <div className="sm:col-span-2 lg:col-span-4">
          <Link href={pathFor(locale, "home")} aria-label={`${site.brand}, ${t.header.home}`} className="inline-block">
            <Wordmark size="lg" />
          </Link>
          <p className="mt-6 max-w-xs text-foam-muted">{t.footer.tagline}</p>
          <InstallApp copy={t.footer.install} className="mt-8" />
        </div>

        <nav aria-label={t.footer.beersTitle} className="lg:col-span-3">
          <p className="text-eyebrow text-foam-faint">{t.footer.beersTitle}</p>
          <ul className="mt-4">
            {sorted.map((b) => (
              <li key={b.id}>
                <Link
                  href={pathFor(locale, "beer", b.slug)}
                  className="inline-flex min-h-11 items-center gap-3 text-foam transition-colors duration-200 hover:text-gold-soft"
                >
                  {b.name}
                  {b.status === "coming-soon" && <span className="text-xs text-gold">{t.header.soon}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label={t.footer.navTitle} className="lg:col-span-3">
          <p className="text-eyebrow text-foam-faint">{t.footer.navTitle}</p>
          <ul className="mt-4 grid grid-cols-2 gap-x-6">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  className="flex min-h-11 w-full items-center text-foam transition-colors duration-200 hover:text-gold-soft"
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="lg:col-span-2">
          <p className="text-eyebrow text-foam-faint">{t.footer.socialTitle}</p>
          <a
            href={instagram.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group mt-4 flex items-center gap-3"
          >
            <InstagramGlyph className="size-12 shrink-0 transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-105" />
            <span className="min-w-0">
              <span className="block text-foam group-hover:text-gold-soft">Instagram</span>
              <span className="block break-all text-sm text-foam-muted">@{instagram.handle}</span>
            </span>
          </a>
        </div>
      </div>

      <div className="border-t border-gold/10">
        <div className="mx-auto flex max-w-site flex-col gap-3 px-gutter py-6 text-sm text-foam-faint sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {site.legal.copyrightYear} {site.brand}. {t.footer.rights}
          </p>
          <nav aria-label={t.footer.legalNav} className="flex flex-wrap gap-x-6">
            <Link
              href={pathFor(locale, "terms")}
              className="inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-foam hover:underline"
            >
              {t.footer.terms}
            </Link>
            <Link
              href={pathFor(locale, "privacy")}
              className="inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-foam hover:underline"
            >
              {t.footer.privacy}
            </Link>
            <Link
              href={pathFor(locale, "rules")}
              className="inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-foam hover:underline"
            >
              {t.footer.rules}
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
