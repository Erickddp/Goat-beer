"use client";

import { useSectionMotion } from "@/lib/useSectionMotion";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "@/lib/gsap";
import SectionHeader from "@/components/ui/SectionHeader";
import { CameraIcon, CheckIcon, StarIcon } from "@/components/ui/Icons";
import type { ReviewOption } from "@/components/reviews/ReviewForm";
import type { Review } from "@/content/reviews";
import { useT } from "@/lib/i18n/client";

// El formulario se descarga hasta que alguien lo abre.
const ReviewDialog = dynamic(() => import("@/components/reviews/ReviewDialog"), { ssr: false });

/** Enlace para pedir la reseña por DM o en un QR: abre el formulario directo. */
const OPEN_HASH = "#opinar";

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

/** Foto de perfil, o la inicial si no puso. */
function Avatar({ review }: { review: Review }) {
  if (review.avatarSrc)
    return <Image src={review.avatarSrc} alt="" width={48} height={48} unoptimized className="size-12 shrink-0 rounded-full object-cover shadow-gold-sm" />;
  return (
    <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-gold/15 font-display text-xl text-gold">
      {review.authorName.charAt(0).toUpperCase()}
    </span>
  );
}

/** Reseña real (de la base, ya aprobada en el panel). */
function ReviewCard({ review, beer }: { review: Review; beer?: string }) {
  const t = useT();
  const details = [review.city, beer].filter(Boolean).join(" · ");
  return (
    <figure className="flex h-full flex-col overflow-hidden rounded-lg bg-stout shadow-gold-sm">
      {review.photo && (
        <div className="relative aspect-[4/3]">
          {/* Sin optimizar: ya viene reducida, y así deja de verse pronto si el negocio la oculta. */}
          <Image src={review.photo.src} alt={t.reviews.photoAlt(review.authorName)} fill unoptimized className="object-cover" />
        </div>
      )}
      <div className="flex flex-1 flex-col p-6 md:p-7">
        <Stars rating={review.rating} />
        <blockquote className="mt-4 flex-1 whitespace-pre-line break-words font-display text-xl font-light text-foam">“{review.body}”</blockquote>
        <figcaption className="mt-6 flex items-center gap-3 text-sm">
          <Avatar review={review} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-foam">{review.authorName}</span>
            {details && <span className="block text-foam-muted">{details}</span>}
            {review.instagram && (
              <a
                href={`https://www.instagram.com/${review.instagram}/`}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className="-my-1 block truncate py-1 text-foam-muted underline-offset-4 hover:text-gold hover:underline"
              >
                @{review.instagram}
              </a>
            )}
            {review.verifiedPurchase && (
              <span className="flex items-center gap-1 text-gold">
                <CheckIcon className="size-4" />
                {t.reviews.verified}
              </span>
            )}
          </span>
        </figcaption>
      </div>
    </figure>
  );
}

const ctaClass =
  "inline-flex min-h-12 cursor-pointer items-center justify-center gap-3 rounded-md bg-gold px-7 font-semibold text-ink transition-colors duration-200 hover:bg-gold-soft";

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
export default function Reviews({ items, beers }: { items: Review[]; beers: ReviewOption[] }) {
  const t = useT();
  const root = useRef<HTMLElement>(null);
  const shown = items.slice(0, 6);
  // La invitación completa la última fila de tres en escritorio.
  const invite = shown.length % 3 !== 0;
  const count = shown.length + (invite ? 1 : 0);
  const [formOpen, setFormOpen] = useState(false);
  const [formLoaded, setFormLoaded] = useState(false);
  // Estrellas tocadas en la invitación: el formulario abre con ellas puestas.
  const [preset, setPreset] = useState(0);
  const [hover, setHover] = useState(0);
  const openForm = useCallback(() => {
    setFormLoaded(true);
    setFormOpen(true);
  }, []);
  const rate = (n: number) => {
    setPreset(n);
    openForm();
  };
  const average = shown.length ? items.reduce((sum, r) => sum + r.rating, 0) / items.length : 0;
  const closeForm = useCallback(() => setFormOpen(false), []);

  useEffect(() => {
    const check = () => {
      if (window.location.hash !== OPEN_HASH) return;
      // Se quita para que el mismo enlace vuelva a abrirlo y para que recargar no lo abra solo.
      history.replaceState(history.state, "", window.location.pathname + window.location.search);
      openForm();
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, [openForm]);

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
        if (cards.length === 0) return;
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
          <div>
            <SectionHeader title={t.reviews.title} id="reviews-title" />
            {shown.length > 0 && (
              <p data-note className="mt-5 flex items-center gap-3 text-lg text-foam-muted">
                <Stars rating={Math.round(average)} />
                {t.reviews.summary(average.toFixed(1), items.length)}
              </p>
            )}
          </div>
          {count > 0 && (
            <button type="button" data-note onClick={openForm} className={`${ctaClass} self-start lg:self-auto`}>
              <CameraIcon className="size-5" />
              {t.reviews.cta}
            </button>
          )}
        </div>

        {count === 0 ? (
          <div data-note className="mt-10 grid overflow-hidden rounded-xl bg-stout shadow-gold-sm md:mt-14 md:grid-cols-[5fr_7fr]">
            {/* Foto real de la casa: aquí va a ir la del primer cliente. */}
            <div data-curtain className="relative min-h-60 md:min-h-full">
              <Image
                src="/media/fotos/tarro-en-barra.jpg"
                alt={t.reviews.emptyPhotoAlt}
                fill
                sizes="(min-width: 768px) 40vw, 100vw"
                quality={70}
                className="object-cover"
              />
            </div>
            <div className="p-7 md:p-12">
              <h3 className="max-w-[22ch] font-display text-display-md font-light text-balance text-foam">{t.reviews.emptyTitle}</h3>
              <p className="mt-4 max-w-[52ch] text-lg text-foam-muted">{t.reviews.emptyBody}</p>

              {/* Las estrellas ya son el primer paso: tocarlas abre el formulario con esa calificación. */}
              <div className="mt-7">
                <div className="-ml-2 flex" onMouseLeave={() => setHover(0)}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => rate(n)}
                      onMouseEnter={() => setHover(n)}
                      onFocus={() => setHover(n)}
                      onBlur={() => setHover(0)}
                      aria-label={t.reviews.starAria(n)}
                      className="grid size-12 cursor-pointer place-items-center text-gold transition-transform duration-200 hover:scale-110 active:scale-95"
                    >
                      <StarIcon filled={n <= (hover || preset)} className="size-8" />
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-sm text-foam-faint">{t.reviews.emptyStars}</p>
              </div>

              <ol className="mt-7 grid gap-3 border-t border-foam/10 pt-6 sm:grid-cols-3 sm:gap-5">
                {t.reviews.steps.map((step, i) => (
                  <li key={step} className="flex gap-3 sm:flex-col sm:gap-2">
                    <span aria-hidden className="font-display text-2xl leading-none text-gold">
                      {i + 1}
                    </span>
                    <span className="text-foam-muted">{step}</span>
                  </li>
                ))}
              </ol>

              <button type="button" onClick={openForm} className={`${ctaClass} mt-8 w-full sm:w-auto`}>
                <CameraIcon className="size-5" />
                {t.reviews.cta}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Celular: carrusel con snap a sangre (se asoma la siguiente tarjeta); desde md, tres columnas. */}
            <ul
              ref={list}
              data-review-list
              aria-label={t.reviews.title}
              className="-mx-gutter mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain scroll-px-gutter px-gutter pb-2 [scrollbar-width:none] md:mx-0 md:mt-14 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0 lg:mt-20 [&::-webkit-scrollbar]:hidden"
            >
              {shown.map((r) => (
                <li key={r.id} data-review className="w-[84%] shrink-0 snap-start md:w-auto">
                  <ReviewCard review={r} beer={beers.find((b) => b.id === r.beerId)?.name} />
                </li>
              ))}
              {invite && (
                <li data-review className="w-[84%] shrink-0 snap-start md:w-auto">
                  <button
                    type="button"
                    onClick={openForm}
                    className="flex h-full min-h-64 w-full cursor-pointer flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-gold/50 p-7 text-center transition-colors hover:border-gold hover:bg-stout"
                  >
                    <CameraIcon className="size-9 text-gold" />
                    <span className="font-display text-2xl font-light text-foam">{t.reviews.inviteTitle}</span>
                    <span className="font-semibold text-gold">{t.reviews.cta}</span>
                  </button>
                </li>
              )}
            </ul>
            <Dots count={count} active={active} />
          </>
        )}
      </div>
      {formLoaded && <ReviewDialog open={formOpen} onClose={closeForm} beers={beers} initialRating={preset} />}
    </section>
  );
}
