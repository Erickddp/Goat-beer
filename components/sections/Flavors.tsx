"use client";

import { useRef, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { gsap } from "@/lib/gsap";
import { useSectionMotion } from "@/lib/useSectionMotion";
import SectionHeader from "@/components/ui/SectionHeader";
import { ArrowIcon } from "@/components/ui/Icons";
import type { Beer } from "@/content/beers";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor } from "@/lib/i18n/config";

/** Igual a `comingSoonImage` de content/beers.ts (sin importar ese archivo al cliente). */
const SILHOUETTE = "/media/_derived/bottle-cutout.png";

/**
 * Tono de cada cerveza servida (para el brillo de su tarjeta y la muestra de color cuando aún no hay foto).
 * Una cerveza nueva sin tono propio usa el de su SRM, o el oro de la etiqueta.
 */
const TONES: Record<string, string> = {
  "mezquite-stout": "#6b3a1c",
  "goat-ipa": "#c96a1e",
  "tex-mex-lager": "#e2ab2f",
  "blonde-melon": "#edd272",
};
const toneOf = (beer: Beer) =>
  beer.tone ??
  TONES[beer.id] ?? (beer.specs.srm >= 20 ? "#6b3a1c" : beer.specs.srm >= 9 ? "#c96a1e" : "#d4a537");

/**
 * Sabores de una cerveza: en español mandan los del panel; en inglés, la traducción del sitio si la hay.
 * Sin ninguno, los títulos de sus notas de cata.
 */
function tastesOf(beer: Beer, locale: string, chips: Record<string, readonly string[]>): readonly string[] {
  const own = beer.tastes?.length ? beer.tastes : undefined;
  const picked = locale === "es" ? (own ?? chips[beer.id]) : (chips[beer.id] ?? own);
  return picked ?? beer.notes.map((n) => n.title);
}

/** La stout se vende en botella recortada (fondo transparente); aquí luce mejor servida. */
const SERVED: Record<string, string> = { "mezquite-stout": "/media/glass-foam.png" };

/** Hasta dónde llena la barrita de amargor: 70 IBU ya es una cerveza muy amarga. */
const IBU_FULL = 70;

const COLUMNS: Record<number, string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

function FlavorCard({ beer }: { beer: Beer }) {
  const t = useT();
  const locale = useLocale();
  const f = t.flavors;
  const tone = toneOf(beer);
  const photo = SERVED[beer.id] ?? (beer.image.src !== SILHOUETTE ? beer.image.src : null);
  const chips = tastesOf(beer, locale, f.chips as Record<string, readonly string[]>);
  const { abv, ibu } = beer.specs;
  const available = beer.status === "available";

  return (
    <Link
      href={pathFor(locale, "beer", beer.slug)}
      aria-label={f.moreAria(beer.name)}
      style={{ "--tone": tone } as CSSProperties}
      className="group flex h-full flex-col overflow-hidden rounded-xl bg-stout shadow-gold-sm transition-[box-shadow,translate] duration-300 ease-brew hover:-translate-y-1.5 hover:shadow-gold-md active:translate-y-0 motion-reduce:transition-none"
    >
      <div data-curtain className="relative aspect-[4/5] overflow-hidden bg-ink">
        {photo ? (
          <Image
            src={photo}
            alt={beer.image.src === photo ? beer.image.alt : ""}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 46vw, 80vw"
            quality={70}
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none"
          />
        ) : (
          // Sin foto todavía: una muestra de su color, con su espuma. No es una foto de la cerveza.
          <div role="img" aria-label={f.swatchAlt(beer.name)} className="absolute inset-0">
            <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--tone),#fff_25%),var(--tone)_45%,color-mix(in_srgb,var(--tone),#3a1d05_45%))]" />
            <div className="absolute inset-0 opacity-70 [background-image:radial-gradient(circle,rgb(255_255_255/0.55)_0_1.5px,transparent_2.5px),radial-gradient(circle,rgb(255_255_255/0.4)_0_1px,transparent_2px)] [background-position:0_0,17px_29px] [background-size:46px_62px,58px_44px]" />
            <div className="absolute inset-x-0 top-0 h-[24%] bg-[linear-gradient(180deg,#fbf3df,#f1e2bd)] shadow-[0_10px_18px_-6px_rgb(0_0_0/0.25)]" />
          </div>
        )}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-stout to-transparent" />
        <span
          className={`absolute left-3 top-3 rounded-pill px-3 py-1 text-xs font-semibold ${
            available ? "bg-[#d4a537] text-[#0a0806]" : "bg-[#0a0806]/75 text-[#e9d6b0] backdrop-blur"
          }`}
        >
          {available ? f.available : t.header.soon}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <p className="text-sm text-foam-faint">{beer.style}</p>
        <h3 className="mt-1 font-display text-3xl font-light text-foam transition-colors group-hover:text-gold-soft">{beer.name}</h3>
        <p className="mt-3 text-foam-muted">{beer.tagline}</p>

        {(abv > 0 || ibu > 0) && (
          <dl className="mt-5 flex items-end gap-6 border-t border-foam/10 pt-4">
            {abv > 0 && (
              <div>
                <dt className="text-xs text-foam-faint">{f.abv}</dt>
                <dd className="font-display text-2xl text-gold">{abv}%</dd>
              </div>
            )}
            {ibu > 0 && (
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-foam-faint">{f.ibu}</dt>
                <dd className="flex items-center gap-3">
                  <span className="font-display text-2xl text-gold">
                    {ibu} <span className="font-sans text-xs text-foam-faint">{f.ibuUnit}</span>
                  </span>
                  <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-pill bg-foam/10">
                    <span
                      data-meter
                      className="block h-full origin-left rounded-pill bg-[var(--tone)]"
                      style={{ width: `${Math.min(100, Math.round((ibu / IBU_FULL) * 100))}%` }}
                    />
                  </span>
                </dd>
              </div>
            )}
          </dl>
        )}

        {chips.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2">
            {chips.map((c) => (
              <li key={c} className="rounded-pill border border-foam/15 px-3 py-1 text-sm text-foam">
                {c}
              </li>
            ))}
          </ul>
        )}

        <span className="mt-auto inline-flex items-center gap-2 pt-6 text-sm font-semibold text-gold">
          {f.more}
          <ArrowIcon className="size-4 transition-transform duration-300 ease-brew group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}

/**
 * Sabores: todas las cervezas de la casa lado a lado, cada una con su foto (o su color), sus números y a qué sabe.
 * Celular: carrusel que se desliza con el dedo. Escritorio: una fila.
 */
export default function Flavors({ beers }: { beers: Beer[] }) {
  const t = useT();
  const root = useRef<HTMLElement>(null);

  useSectionMotion(root, (q) => {
    gsap.from(q("[data-title], [data-lede]"), {
      opacity: 0,
      y: 30,
      stagger: 0.1,
      scrollTrigger: { trigger: root.current, start: "top 75%" },
    });
    gsap.from(q("[data-flavor]"), {
      opacity: 0,
      y: 60,
      duration: 1.1,
      ease: "expo.out",
      stagger: 0.1,
      scrollTrigger: { trigger: q("[data-flavor-list]")[0], start: "top 85%" },
    });
    gsap.from(q("[data-meter]"), {
      scaleX: 0,
      duration: 1.2,
      ease: "power3.out",
      stagger: 0.1,
      scrollTrigger: { trigger: q("[data-flavor-list]")[0], start: "top 70%" },
    });
  });

  // Cinta con todos los sabores de la casa, sin repetir.
  const locale = useLocale();
  const ticker = [...new Set(beers.flatMap((b) => tastesOf(b, locale, t.flavors.chips as Record<string, readonly string[]>)))];

  return (
    <section ref={root} id="sabores" aria-labelledby="flavors-title" className="theme-dark cv-auto relative overflow-hidden bg-ink pb-section pt-10 md:pt-14">
      {ticker.length > 3 && (
        <div aria-hidden className="ticker mb-12 border-y border-foam/10 py-4 md:mb-16">
          <div className="ticker-track font-display text-2xl font-light italic text-foam-faint md:text-3xl">
            {[0, 1].map((copy) => (
              <span key={copy} className="flex shrink-0 items-center">
                {ticker.map((w) => (
                  <span key={w} className="flex items-center">
                    <span className="px-5">{w}</span>
                    <span className="text-gold">·</span>
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="mx-auto max-w-site px-gutter">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader title={t.flavors.title} id="flavors-title" />
          <p data-lede className="max-w-sm text-lg text-foam-muted">
            {t.flavors.lede}
          </p>
        </div>

        <ul
          data-flavor-list
          aria-label={t.flavors.title}
          className={`-mx-gutter mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain scroll-px-gutter px-gutter pb-3 [scrollbar-width:none] md:mt-14 lg:mx-0 lg:grid lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-0 [&::-webkit-scrollbar]:hidden ${
            COLUMNS[Math.min(beers.length, 4)] ?? COLUMNS[4]
          }`}
        >
          {beers.map((beer) => (
            <li key={beer.id} data-flavor className="w-[80%] shrink-0 snap-start sm:w-[46%] lg:w-auto">
              <FlavorCard beer={beer} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
