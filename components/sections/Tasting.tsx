"use client";

import { useSectionMotion } from "@/lib/useSectionMotion";
import { useRef } from "react";
import Image from "next/image";
import { gsap, ScrollTrigger, SplitText } from "@/lib/gsap";
import SectionHeader from "@/components/ui/SectionHeader";
import { NOTE_ICONS } from "@/components/ui/NoteIcons";
import { useT } from "@/lib/i18n/client";

/**
 * 05 · Notas de cata
 * Entrada: "reparto de cartas" — cada tarjeta cae girada desde abajo, se
 * endereza y su icono se dibuja trazo por trazo. El titular entra por palabras
 * con un leve giro 3D.
 */
export default function Tasting() {
  const t = useT();
  const root = useRef<HTMLElement>(null);

  useSectionMotion(root, (q) => {

        SplitText.create(q("[data-title]"), {
          type: "words",
          mask: "words",
          autoSplit: true,
          onSplit: (self) =>
            gsap.from(self.words, {
              yPercent: 120,
              rotationX: -70,
              transformOrigin: "50% 100%",
              stagger: 0.08,
              duration: 1.2,
              scrollTrigger: { trigger: self.elements[0], start: "top 85%" },
            }),
        });

        gsap.from(q("[data-warmth]"), {
          opacity: 0,
          y: 20,
          stagger: 0.15,
          scrollTrigger: { trigger: root.current, start: "top 75%" },
        });

        // Fondo de espuma: deriva lenta
        gsap.fromTo(
          q("[data-foam]"),
          { yPercent: -8 },
          {
            yPercent: 8,
            ease: "none",
            scrollTrigger: { trigger: root.current, start: "top bottom", end: "bottom top", scrub: true },
          },
        );

        const cards = q<HTMLElement>("[data-card]");
        cards.forEach((card) => {
          gsap.set(card, {
            y: 40,
            rotation: 0,
            opacity: 0,
            transformOrigin: "50% 100%",
          });
          gsap.set(card.querySelectorAll("path"), { strokeDasharray: 1, strokeDashoffset: 1 });
        });

        ScrollTrigger.batch(cards, {
          start: "top 88%",
          once: true,
          onEnter: (batch) => {
            const tl = gsap.timeline();
            tl.to(batch, {
              y: 0,
              rotation: 0,
              opacity: 1,
              duration: 1.3,
              ease: "expo.out",
              stagger: 0.12,
            });
            batch.forEach((card, i) => {
              tl.to(
                (card as HTMLElement).querySelectorAll("path"),
                { strokeDashoffset: 0, duration: 1.4, ease: "power2.inOut", stagger: 0.12 },
                0.35 + i * 0.12,
              );
            });
          },
        });
  });

  return (
    <section
      id="cata"
      ref={root}
      aria-labelledby="tasting-title"
      className="cv-auto relative overflow-hidden py-section"
    >
      {/* Textura de espuma muy tenue */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[70%] overflow-hidden">
        <div data-foam className="relative size-full opacity-[0.12] will-change-transform">
          <Image src="/media/texture-foam.jpg" alt="" fill sizes="100vw" quality={60} className="object-cover" />
        </div>
        {/* Desvanecido con degradado en vez de mask-image (más barato al hacer scroll) */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-ink/60 to-ink" />
      </div>

      {/* Titular fijo a la izquierda; las notas pasan a la derecha, sin cajas: se leen como una cata, de la nariz al final. */}
      <div className="relative mx-auto grid max-w-site gap-14 px-gutter lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-32">
            <SectionHeader title={t.tasting.title} id="tasting-title" className="[perspective:800px]" />
            <p data-warmth className="mt-8 max-w-sm text-lg text-foam-muted">
              {t.tasting.warmth}
            </p>
          </div>
        </div>

        <ul className="space-y-14 lg:col-span-6 lg:col-start-7 lg:space-y-20 lg:pt-4">
          {t.tasting.notes.map((note) => (
            <li key={note.id} data-card className="grid grid-cols-[3.5rem_1fr] gap-x-6 sm:grid-cols-[4.5rem_1fr]">
              <svg
                aria-hidden
                viewBox="0 0 48 48"
                className="row-span-2 mt-1 size-14 fill-none stroke-gold sm:size-[4.5rem]"
                strokeWidth={1.25}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {NOTE_ICONS[note.id]}
              </svg>
              <h3 className="font-display text-[clamp(2rem,4vw,3.25rem)] font-light leading-none text-foam">{note.title}</h3>
              <p className="mt-4 max-w-[46ch] text-lg text-foam-muted">{note.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
