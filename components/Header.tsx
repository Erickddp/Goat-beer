"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import Wordmark from "@/components/ui/Wordmark";
import CartButton from "@/components/cart/CartButton";
import Dialog from "@/components/ui/Dialog";
import { CloseIcon } from "@/components/ui/Icons";
import { site } from "@/content/site";
import type { Beer } from "@/content/beers";
import LanguageSwitch from "@/components/LanguageSwitch";
import InstagramLink from "@/components/ui/InstagramLink";
import { InstagramGlyph } from "@/components/ui/Icons";
import { instagram } from "@/content/instagram";
import { useCatalog } from "@/lib/catalog/store";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor, sectionHref, type Locale } from "@/lib/i18n/config";

/**
 * Header fijo. Toma el tema de lo que tiene debajo: sobre el hero, el cierre y el footer (zonas `.theme-dark`)
 * va oscuro y transparente; sobre el papel, claro y sólido. En celular, carrito + menú; en escritorio,
 * menú de cervezas (las que hay y las que vienen) y anclas del home.
 */
export default function Header() {
  const t = useT();
  const locale = useLocale();
  const ref = useRef<HTMLElement>(null);
  const [overDark, setOverDark] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const beers = useCatalog((s) => s.beers);

  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const header = ref.current;
      if (!header) return;
      setScrolled(window.scrollY > 24);
      // Lo que queda justo debajo de la barra (sin contar la barra misma).
      const y = header.offsetHeight - 2;
      const below = document.elementsFromPoint(window.innerWidth / 2, y).find((el) => !header.contains(el));
      // Solo zonas oscuras de ancho completo (hero, pedidos, footer): una vitrina oscura no cuenta.
      const dark = below?.closest(".theme-dark");
      setOverDark(Boolean(dark && dark.getBoundingClientRect().width >= window.innerWidth - 24));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    // El hero y el age gate se pintan después del primer render: volver a mirar en cuanto haya layout.
    const late = window.setTimeout(check, 400);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.clearTimeout(late);
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const link = "inline-flex min-h-11 items-center text-sm text-foam-muted transition-colors hover:text-foam";

  return (
    <header
      ref={ref}
      className={`fixed inset-x-0 top-0 z-(--z-header) transition-[background-color,border-color,backdrop-filter] duration-300 ${
        overDark
          ? `theme-dark border-b border-transparent ${scrolled ? "bg-ink/55 backdrop-blur-md" : ""}`
          : "border-b border-foam/10 bg-ink/90 backdrop-blur-md"
      }`}
    >
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded-md focus:bg-gold focus:px-4 focus:py-2 focus:text-ink"
      >
        {t.meta.skipToContent}
      </a>
      <div className="mx-auto flex h-16 max-w-site items-center justify-between gap-4 px-gutter md:h-20">
        <Link href={pathFor(locale, "home")} aria-label={`${site.brand}, ${t.header.home}`} className="flex min-h-11 items-center">
          <Wordmark />
        </Link>

        <nav aria-label={t.header.mainNav} className="hidden items-center gap-7 lg:flex">
          <BeersMenu beers={beers} locale={locale} />
          <Link href={sectionHref(locale, "historia")} className={link}>
            {t.nav.story}
          </Link>
          <Link href={sectionHref(locale, "maridaje")} className={link}>
            {t.nav.pairing}
          </Link>
          <Link href={sectionHref(locale, "pedidos")} className={link}>
            {t.header.order}
          </Link>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href={pathFor(locale, "shop")}
            className="hidden min-h-11 items-center rounded-pill bg-gold px-5 text-sm font-semibold text-ink transition-colors hover:bg-gold-soft sm:inline-flex"
          >
            {t.header.shop}
          </Link>
          <span className="hidden lg:block">
            <LanguageSwitch />
          </span>
          <InstagramLink variant="icon" label={t.instagram.headerLabel} />
          <CartButton />
          <button
            type="button"
            onClick={() => setMenu(true)}
            aria-haspopup="dialog"
            aria-expanded={menu}
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-foam/20 text-foam transition-colors hover:border-gold lg:hidden"
          >
            <span className="sr-only">{t.header.menu}</span>
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M4 8h16M4 16h16" />
            </svg>
          </button>
        </div>
      </div>
      <div aria-hidden className="read-progress pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gold/70" />
      <MobileMenu open={menu} onClose={() => setMenu(false)} beers={beers} locale={locale} />
    </header>
  );
}

/** Lista de cervezas: primero las que se venden, luego las próximas, con su aviso. */
function BeerList({ beers, locale, onPick, large = false }: { beers: Beer[]; locale: Locale; onPick?: () => void; large?: boolean }) {
  const t = useT();
  const sorted = [...beers].sort((a, b) => Number(a.status === "coming-soon") - Number(b.status === "coming-soon"));
  return (
    <ul className={large ? "menu-stagger divide-y divide-foam/10 border-y border-foam/10" : "space-y-1"}>
      {sorted.map((b, i) => (
        <li key={b.id} style={large ? ({ "--i": i + 2 } as CSSProperties) : undefined}>
          <Link
            href={pathFor(locale, "beer", b.slug)}
            onClick={onPick}
            className={`group flex items-baseline justify-between gap-4 transition-colors ${
              large ? "min-h-16 py-3" : "min-h-12 rounded-md px-3 py-2 hover:bg-stout"
            }`}
          >
            <span>
              <span className={`block font-display text-foam group-hover:text-gold ${large ? "text-2xl" : "text-lg"}`}>{b.name}</span>
              <span className="block text-sm text-foam-faint">{b.style}</span>
            </span>
            {b.status === "coming-soon" && (
              <span className="shrink-0 rounded-pill border border-gold/40 px-2.5 py-0.5 text-xs text-gold">{t.header.soon}</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function BeersMenu({ beers, locale }: { beers: Beer[]; locale: Locale }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm text-foam-muted transition-colors hover:text-foam aria-expanded:text-foam"
      >
        {t.header.beers}
        <svg aria-hidden viewBox="0 0 12 12" className={`size-3 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open && (
        // Siempre en papel, aunque la barra vaya oscura sobre el hero.
        <div
          id={id}
          className="theme-paper absolute left-1/2 top-full mt-2 w-80 -translate-x-1/2 rounded-md border border-foam/10 bg-ink p-2 shadow-gold-lg"
        >
          <BeerList beers={beers} locale={locale} onPick={() => setOpen(false)} />
          <Link
            href={pathFor(locale, "shop")}
            onClick={() => setOpen(false)}
            className="mt-1 flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-gold hover:bg-stout"
          >
            {t.header.allBeers}
          </Link>
        </div>
      )}
    </div>
  );
}

function MobileMenu({ open, onClose, beers, locale }: { open: boolean; onClose: () => void; beers: Beer[]; locale: Locale }) {
  const t = useT();
  const close = useCallback(() => onClose(), [onClose]);
  const titleId = useId();
  const sections = [
    { href: sectionHref(locale, "historia"), label: t.nav.story },
    { href: sectionHref(locale, "ficha"), label: t.nav.specs },
    { href: sectionHref(locale, "maridaje"), label: t.nav.pairing },
    { href: sectionHref(locale, "pedidos"), label: t.header.order },
  ];
  return (
    <Dialog open={open} onClose={close} labelledBy={titleId} variant="drawer" className="theme-paper">
      <div className="menu-stagger flex h-full flex-col overflow-y-auto bg-ink px-6 pb-10 pt-4 text-foam">
        <div className="flex items-center justify-between">
          <p id={titleId} className="text-sm text-foam-faint">
            {t.header.menu}
          </p>
          <button
            type="button"
            onClick={close}
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-foam/20 hover:border-gold"
          >
            <CloseIcon className="size-5" />
            <span className="sr-only">{t.header.closeMenu}</span>
          </button>
        </div>

        <Link
          href={pathFor(locale, "shop")}
          onClick={close}
          style={{ "--i": 0 } as CSSProperties}
          className="mt-6 flex min-h-14 items-center justify-center rounded-md bg-gold font-semibold text-ink transition-colors hover:bg-gold-soft"
        >
          {t.header.shop}
        </Link>

        <h2 style={{ "--i": 1 } as CSSProperties} className="mt-10 text-sm text-foam-faint">{t.header.beers}</h2>
        <div className="mt-2">
          <BeerList beers={beers} locale={locale} onPick={close} large />
        </div>

        <a
          href={instagram.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{ "--i": beers.length + 2 } as CSSProperties}
          className="mt-8 flex min-h-16 items-center gap-4 rounded-md border border-foam/15 p-3 transition-colors hover:border-[#E1306C]"
        >
          <InstagramGlyph className="size-10 shrink-0" />
          <span className="min-w-0">
            <span className="block truncate font-display text-xl text-foam">@{instagram.handle}</span>
            <span className="block text-sm text-foam-faint">{t.instagram.menuLine}</span>
          </span>
        </a>

        <ul className="menu-stagger mt-6 grid grid-cols-2 gap-x-6">
          {sections.map((s, i) => (
            <li key={s.href} style={{ "--i": beers.length + 3 + i } as CSSProperties}>
              <Link href={s.href} onClick={close} className="inline-flex min-h-12 items-center text-foam-muted hover:text-foam">
                {s.label}
              </Link>
            </li>
          ))}
        </ul>

        <div style={{ "--i": beers.length + 7 } as CSSProperties} className="mt-auto flex items-center justify-between gap-4 pt-10">
          <LanguageSwitch />
          <p className="text-right text-xs text-foam-faint">{t.site.underageNotice}</p>
        </div>
      </div>
    </Dialog>
  );
}
