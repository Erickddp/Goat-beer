"use client";

import { useSectionMotion } from "@/lib/useSectionMotion";
import { useEffect, useRef, useState } from "react";
import { gsap } from "@/lib/gsap";
import SectionHeader from "@/components/ui/SectionHeader";
import { StarIcon } from "@/components/ui/Icons";
import { reviews, reviewPlaceholders, type Review } from "@/content/reviews";
import { useT } from "@/lib/i18n/client";

function Stars({ rating }: { rating: number }) {
  const t = useT();
  return (
    <div role="img" aria-label={t.reviews.ratingLabel(rating)} className="flex gap-1 text-gold">
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} filled={n <= rating} className="size-4" />
      ))}
    </div>
  );
}

/** Reseña real (de la base, ya aprobada en el panel). */
function ReviewCard({ review }: { review: Review }) {
  const t = useT();
  return (
    <figure className="flex h-full flex-col rounded-lg bg-stout p-7 shadow-gold-sm">
      <Stars rating={review.rating} />
      <blockquote className="mt-5 flex-1 font-display text-xl font-light text-foam">“{review.body}”</blockquote>
      <figcaption className="mt-6 text-sm text-foam-muted">
        {review.authorName}
        {review.city && <span className="text-foam-faint">, {review.city}</span>}
        {review.verifiedPurchase && <span className="ml-2 text-gold">{t.reviews.verified}</span>}
      </figcaption>
    </figure>
  );
}

const shimmer =
  "bg-[linear-gradient(90deg,rgb(233_214_176/0.06)_0%,rgb(233_214_176/0.14)_50%,rgb(233_214_176/0.06)_100%)] bg-[length:200%_100%] motion-safe:animate-[skeleton-shimmer_2.2s_linear_infinite]";

/** Tarjeta esqueleto, marcada claramente como "Ejemplo". No es un testimonio. */
function ExampleCard({ rating, hint }: { rating: number; hint: string }) {
  const t = useT();
  return (
    <article
      aria-label={`${t.reviews.exampleBadge}: ${hint}`}
      className="relative flex h-full flex-col rounded-lg border border-dashed border-gold/30 bg-stout/60 p-7"
    >
      <span className="absolute right-5 top-5 rounded-pill border border-gold/50 px-3 py-1 text-xs font-bold text-gold">
        {t.reviews.exampleBadge}
      </span>
      <div className="opacity-50">
        <Stars rating={rating} />
      </div>
      <div aria-hidden className="mt-6 space-y-3">
        <div className={`h-3 w-full rounded-pill ${shimmer}`} />
        <div className={`h-3 w-11/12 rounded-pill ${shimmer}`} />
        <div className={`h-3 w-3/4 rounded-pill ${shimmer}`} />
      </div>
      <p className="mt-6 flex-1 text-sm italic text-foam-faint">{hint}</p>
      <div aria-hidden className="mt-6 flex items-center gap-3">
        <div className={`size-10 rounded-full ${shimmer}`} />
        <div className="space-y-2">
          <div className={`h-2.5 w-24 rounded-pill ${shimmer}`} />
          <div className={`h-2.5 w-16 rounded-pill ${shimmer}`} />
        </div>
      </div>
    </article>
  );
}

/** Puntos del carrusel en celular: decorativos (el carrusel ya se recorre con el dedo o el teclado). */
function Dots({ count, active }: { count: number; active: number }) {
  if (count < 2) return null;
  return (
    <div aria-hidden className="mt-5 flex justify-center gap-2 md:hidden">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 rounded-pill transition-all duration-300 ease-brew ${i === active ? "w-6 bg-gold" : "w-1.5 bg-foam/20"}`}
        />
      ))}
    </div>
  );
}

/**
 * 09 · Reseñas
 * Entrada: "abanico" — las tarjetas se despliegan desde el centro, rotando
 * desde un mismo eje, como cartas abiertas en la mano.
 */
export default function Reviews({ items = reviews, minToShow = 1 }: { items?: Review[]; minToShow?: number }) {
  const t = useT();
  const root = useRef<HTMLElement>(null);
  // Con pocas reseñas reales se siguen viendo los "Ejemplo" (no se mezclan con las reales).
  const hasReal = items.length >= Math.max(1, minToShow);
  const count = hasReal ? Math.min(items.length, 6) : reviewPlaceholders.length;
  const list = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  // Qué tarjeta está a la vista en el carrusel (solo importa en celular).
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const onScroll = () => {
      const first = el.firstElementChild as HTMLElement | null;
      if (!first) return;
      const step = first.offsetWidth + 16;
      setActive(Math.min(count - 1, Math.round(el.scrollLeft / step)));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [count]);

  useSectionMotion(root, (q) => {
        gsap.from(q("[data-eyebrow], [data-title], [data-note]"), {
          opacity: 0,
          y: 30,
          stagger: 0.1,
          scrollTrigger: { trigger: root.current, start: "top 75%" },
        });
        const cards = q("[data-review]");
        // Celular: carrusel deslizable, las tarjetas entran en fila desde la derecha (el abanico es de escritorio).
        if (!window.matchMedia("(min-width: 768px)").matches) {
          gsap.from(cards, {
            opacity: 0,
            x: 80,
            duration: 1.1,
            ease: "expo.out",
            stagger: 0.1,
            scrollTrigger: { trigger: q("[data-review-list]")[0], start: "top 85%" },
          });
          return;
        }
        gsap.from(cards, {
          opacity: 0,
          y: 60,
          rotation: (i: number) => (i - (cards.length - 1) / 2) * 6,
          xPercent: (i: number) => -(i - (cards.length - 1) / 2) * 40,
          transformOrigin: "50% 150%",
          duration: 1.4,
          ease: "expo.out",
          stagger: 0.08,
          scrollTrigger: { trigger: q("[data-review-list]")[0], start: "top 85%" },
        });
  });

  return (
    <section ref={root} id="resenas" aria-labelledby="reviews-title" className="cv-auto relative overflow-hidden bg-stout/40 py-section">
      <div className="mx-auto max-w-site px-gutter">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader title={t.reviews.title} id="reviews-title" />
          {!hasReal && (
            <p data-note className="max-w-sm text-foam-muted">
              {t.reviews.exampleNote}
            </p>
          )}
        </div>

        {/* Celular: carrusel con snap a sangre (se asoma la siguiente tarjeta); desde md, tres columnas. */}
        <ul
          ref={list}
          data-review-list
          aria-label={t.reviews.title}
          className="-mx-gutter mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain scroll-px-gutter px-gutter pb-2 [scrollbar-width:none] md:mx-0 md:mt-14 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0 lg:mt-20 [&::-webkit-scrollbar]:hidden"
        >
          {hasReal
            ? items.slice(0, 6).map((r) => (
                <li key={r.id} data-review className="w-[84%] shrink-0 snap-start md:w-auto">
                  <ReviewCard review={r} />
                </li>
              ))
            : reviewPlaceholders.map((p, i) => (
                <li key={p.id} data-review className="w-[84%] shrink-0 snap-start md:w-auto">
                  <ExampleCard rating={p.rating} hint={t.reviews.exampleHints[i] ?? p.hint} />
                </li>
              ))}
        </ul>
        <Dots count={count} active={active} />
      </div>
    </section>
  );
}
