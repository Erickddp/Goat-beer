"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { gsap } from "@/lib/gsap";
import { useSectionMotion } from "@/lib/useSectionMotion";
import { ArrowIcon } from "@/components/ui/Icons";
import { NOTE_ICONS } from "@/components/ui/NoteIcons";
import { products } from "@/content/products";
import { beers } from "@/content/beers";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor } from "@/lib/i18n/config";

const specs = products.find((p) => p.featured)?.specs ?? { abv: 6, ibu: 25, srm: 30, volumeMl: 355 };

/**
 * La cerveza en una sola sección: de dónde viene, sus tres números, a qué sabe y de qué está hecha.
 * Sustituye en la portada a Story, Specs, Tasting e Ingredients (decisión del 2026-12-23: portada
 * más corta). Esos componentes siguen en el repositorio por si se quieren de vuelta. La espuma cae desde arriba al llegar; los números cuentan; las notas se deslizan.
 * Conserva los ids #historia y #ficha para los enlaces del menú.
 */
export default function Essence() {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  const stats = [
    { key: "abv", label: t.specs.abv, value: specs.abv, suffix: "%", unit: "ABV" },
    { key: "ibu", label: t.specs.ibu, value: specs.ibu, suffix: "", unit: "IBU" },
    { key: "srm", label: t.specs.srm, value: specs.srm, suffix: "", unit: "SRM" },
  ];
  const [lead, ...rest] = t.story.paragraphs;

  // La espuma corre una vez, cuando la sección entra a pantalla.
  useEffect(() => {
    const el = root.current;
    const v = el?.querySelector("video");
    if (!el || !v || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        void v.play().catch(() => {});
      },
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useSectionMotion(root, (q) => {
    gsap.from(q("[data-rise]"), {
      opacity: 0,
      y: 36,
      duration: 0.9,
      stagger: 0.1,
      ease: "power3.out",
      scrollTrigger: { trigger: root.current, start: "top 70%" },
    });
    // La foto del desierto se mueve más lento que la página.
    gsap.fromTo(
      q("[data-drift]"),
      { yPercent: -8 },
      { yPercent: 8, ease: "none", scrollTrigger: { trigger: q("[data-photo]")[0], start: "top bottom", end: "bottom top", scrub: true } },
    );
    const tl = gsap.timeline({ scrollTrigger: { trigger: q("[data-stats]")[0], start: "top 82%" } });
    q("[data-stat]").forEach((stat, i) => {
      const num = stat.querySelector<HTMLElement>("[data-count]")!;
      const end = Number(num.dataset.count);
      const state = { v: 0 };
      tl.from(stat, { opacity: 0, y: 28, duration: 0.6, ease: "power3.out" }, i * 0.12).to(
        state,
        {
          v: end,
          duration: 1.4,
          ease: "power2.out",
          onUpdate: () => {
            num.textContent = Number.isInteger(end) ? String(Math.round(state.v)) : state.v.toFixed(1);
          },
        },
        i * 0.12,
      );
    });
    tl.from(q("[data-rule]"), { scaleX: 0, duration: 1.2, ease: "power2.inOut" }, 0.2);
    const notes = gsap.timeline({ scrollTrigger: { trigger: q("[data-notes]")[0], start: "top 85%" } });
    notes
      .from(q("[data-note]"), { opacity: 0, y: 40, rotate: 2, duration: 0.8, stagger: 0.1, ease: "power3.out" })
      .from(q("[data-note] path"), { strokeDashoffset: 1, duration: 1.2, stagger: 0.03, ease: "power2.inOut" }, 0.2);
    gsap.from(q("[data-chip]"), {
      opacity: 0,
      y: 14,
      duration: 0.5,
      stagger: 0.07,
      scrollTrigger: { trigger: q("[data-made]")[0], start: "top 88%" },
    });
  });

  return (
    <section ref={root} id="historia" aria-labelledby="essence-title" className="theme-dark relative overflow-hidden bg-ink pb-section">
      {/* Espuma que cae desde arriba (su negro se vuelve transparente) */}
      <video
        src="/media/video/espuma.mp4"
        muted
        playsInline
        preload="none"
        disablePictureInPicture
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[38svh] w-full object-cover object-top opacity-90 mix-blend-screen [mask-image:linear-gradient(#000_55%,transparent)] motion-reduce:hidden md:h-[52svh]"
      />

      <div className="relative mx-auto max-w-site px-gutter pt-[34svh] md:pt-[44svh]">
        <div className="grid items-end gap-8 md:grid-cols-12 md:gap-12">
          <div className="md:col-span-6">
            <p data-rise className="text-eyebrow text-gold">
              {t.story.eyebrow}
            </p>
            <h2 id="essence-title" data-rise className="mt-3 font-display text-display-lg font-light italic text-foam">
              {t.story.title}
            </h2>
            <p data-rise className="mt-5 max-w-prose text-lg text-foam-muted">
              {lead}
            </p>
            <details data-rise className="group mt-5 max-w-prose">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-gold underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                {t.essence.readMore}
                <ArrowIcon className="size-4 rotate-90 transition-transform duration-300 group-open:-rotate-90" />
              </summary>
              <div className="mt-3 space-y-3 text-foam-muted">
                {rest.map((p) => (
                  <p key={p}>{p}</p>
                ))}
                <p className="font-display text-xl italic text-foam">{t.story.closing}</p>
              </div>
            </details>
          </div>

          <figure data-photo data-curtain className="relative aspect-[16/11] overflow-hidden rounded-xl shadow-gold-sm md:col-span-6 md:aspect-[4/3]">
            <div data-drift className="absolute inset-x-0 -inset-y-[10%]">
              <Image src="/media/desert-border.png" alt={t.story.imageAlt} fill sizes="(min-width: 768px) 50vw, 100vw" quality={70} className="object-cover" />
            </div>
            <figcaption className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-ink/85 to-transparent px-4 pb-3 pt-10 text-xs text-foam">
              <span>{t.story.place}</span>
              <span className="tabular-nums text-foam-muted">{t.story.coords}</span>
            </figcaption>
          </figure>
        </div>

        {/* Los tres números */}
        <div id="ficha" data-stats className="mt-14 scroll-mt-24 md:mt-24">
          <div data-rule aria-hidden className="h-px origin-left bg-gold/40" />
          <dl className="grid grid-cols-3 divide-x divide-foam/10">
            {stats.map((s) => (
              <div key={s.key} data-stat className="px-2 py-6 text-center md:py-10">
                <dt className="text-eyebrow text-foam-muted">{s.label}</dt>
                <dd className="mt-2 font-display text-[clamp(2.75rem,11vw,7rem)] font-light leading-none text-gold tabular-nums">
                  <span data-count={s.value}>{s.value}</span>
                  {s.suffix}
                  <span className="ml-1 align-top font-sans text-xs tracking-widest text-foam-muted md:text-sm">{s.unit}</span>
                </dd>
              </div>
            ))}
          </dl>
          <div data-rule aria-hidden className="h-px origin-right bg-gold/40" />
        </div>

        {/* A qué sabe: se desliza con el dedo en celular */}
        <h3 className="mt-14 font-display text-display-md font-light text-foam md:mt-20">{t.tasting.title}</h3>
        <ul
          data-notes
          className="-mx-gutter mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-gutter pb-3 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden"
        >
          {t.tasting.notes.map((n) => (
            <li
              key={n.id}
              data-note
              className="w-[72vw] max-w-xs shrink-0 snap-center rounded-xl border border-foam/10 bg-stout p-5 transition-[border-color,translate] duration-300 hover:-translate-y-1 hover:border-gold/50 md:w-auto md:max-w-none"
            >
              <svg aria-hidden viewBox="0 0 48 48" className="size-10 text-gold" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1">
                {NOTE_ICONS[n.id]}
              </svg>
              <p className="mt-4 font-display text-2xl text-foam">{n.title}</p>
              <p className="mt-2 text-sm text-foam-muted">{n.body}</p>
            </li>
          ))}
        </ul>

        {/* De qué está hecha */}
        <div data-made className="mt-10 flex flex-col gap-5 md:mt-14 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-eyebrow text-foam-muted">{t.ingredients.title}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {t.ingredients.items
                .filter((i) => !i.title.includes("?"))
                .map((i) => (
                  <li key={i.id} data-chip className="rounded-pill border border-gold/40 px-4 py-2 text-sm text-foam">
                    {i.title}
                  </li>
                ))}
            </ul>
          </div>
          <Link
            href={pathFor(locale, "beer", beers[0].slug)}
            className="group inline-flex min-h-12 items-center justify-center gap-3 rounded-md border border-gold/60 px-6 font-semibold text-gold transition-colors duration-200 hover:bg-gold hover:text-ink"
          >
            {t.essence.fullSheet}
            <ArrowIcon className="size-4 transition-transform duration-300 ease-brew group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </section>
  );
}
