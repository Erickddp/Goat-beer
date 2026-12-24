"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { gsap } from "@/lib/gsap";
import { useSectionMotion } from "@/lib/useSectionMotion";
import Bubbles from "@/components/ui/Bubbles";
import { ArrowIcon } from "@/components/ui/Icons";
import { craveSlides } from "@/content/crave";
import { useLocale, useT } from "@/lib/i18n/client";
import { sectionHref } from "@/lib/i18n/config";

/**
 * Antojo: la sección se fija y el scroll pasa un clip de la stout y tres fotos reales (de barril, la espuma, bien fría),
 * cada una con su frase. Al fondo suben burbujas, como si se viera desde dentro del vaso.
 * Sin movimiento: no se fija; queda la primera foto con las tres frases a la vista.
 */
export interface CraveStep {
  src: string;
  /** Qué parte de la foto se conserva al recortarla al marco. */
  focus?: string;
  word: string;
  line: string;
  alt: string;
  unoptimized?: boolean;
  /** Clip en bucle sobre la foto; corre solo mientras la sección está a la vista. */
  video?: string;
}

export default function Crave({ custom = [] }: { custom?: CraveStep[] }) {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  // Las del panel mandan; mientras no suba ninguna, las que vienen con el sitio.
  const steps: CraveStep[] = custom.length
    ? custom
    : craveSlides.flatMap((s, i) => (t.crave.steps[i] ? [{ ...s, ...t.crave.steps[i] }] : []));

  // Los clips solo corren con la sección a la vista y si la persona no pidió menos movimiento.
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const clips = Array.from(el.querySelectorAll("video"));
    if (!clips.length) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        for (const v of clips) {
          if (entry.isIntersecting) void v.play().catch(() => {});
          else v.pause();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useSectionMotion(
    root,
    (q) => {
      const pin = q("[data-pin]")[0];
      const slides = q("[data-slide]");
      const words = q("[data-word]");
      const n = slides.length;

      gsap.set(words.slice(1), { opacity: 0.22 });
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: pin, start: "top top", end: () => `+=${Math.round(window.innerHeight * 1.8)}`, pin: true, scrub: 0.6, invalidateOnRefresh: true },
      });
      slides.forEach((slide, i) => {
        // Cada foto se acerca despacio mientras le toca.
        tl.fromTo(slide.querySelector("[data-zoom]"), { scale: 1.16 }, { scale: 1, duration: 1.15 }, Math.max(0, i - 0.15));
        if (i === 0) return;
        tl.to(slide, { opacity: 1, duration: 0.3 }, i - 0.15);
        tl.to(words[i - 1], { opacity: 0.22, duration: 0.3 }, i - 0.15);
        tl.to(words[i], { opacity: 1, duration: 0.3 }, i - 0.15);
      });
      tl.fromTo(q("[data-bar]"), { scaleX: 1 / n }, { scaleX: 1, duration: n }, 0);
      tl.from(q("[data-cta]"), { opacity: 0, y: 16, duration: 0.3 }, n - 0.6);
    },
    { margin: "200% 0px" },
  );

  return (
    <section ref={root} id="antojo" aria-labelledby="crave-title" className="theme-dark relative bg-ink">
      <div data-pin className="relative flex min-h-svh flex-col justify-center overflow-hidden pb-8 pt-20 md:pb-14 md:pt-28">
        {/* Luz ámbar al fondo y burbujas que suben */}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_60%,rgb(201_106_30/0.22),transparent_60%)]" />
        <Bubbles />

        <div className="relative mx-auto grid w-full max-w-site items-center gap-5 px-gutter md:grid-cols-2 md:gap-14">
          <div className="relative mx-auto h-[32svh] w-full overflow-hidden rounded-xl shadow-gold-md md:order-2 md:aspect-[4/5] md:h-auto md:max-h-[72svh]">
            {steps.map((s, i) => (
              <div key={s.src} data-slide className={`absolute inset-0 ${i > 0 ? "opacity-0" : ""}`}>
                <div data-zoom className="absolute inset-0">
                  <Image
                    src={s.src}
                    alt={s.alt}
                    unoptimized={s.unoptimized}
                    fill
                    sizes="(min-width: 768px) 45vw, 80vw"
                    quality={75}
                    style={{ objectPosition: s.focus ?? "50% 50%" }}
                    className="object-cover"
                  />
                  {s.video && (
                    <video
                      src={s.video}
                      muted
                      loop
                      playsInline
                      preload="none"
                      disablePictureInPicture
                      aria-hidden
                      style={{ objectPosition: s.focus ?? "50% 50%" }}
                      className="absolute inset-0 size-full object-cover motion-reduce:hidden"
                    />
                  )}
                </div>
              </div>
            ))}
            <div aria-hidden className="absolute inset-x-4 bottom-4 h-0.5 overflow-hidden rounded-pill bg-foam/20">
              <div data-bar className="h-full origin-left bg-gold" />
            </div>
          </div>

          <div className="md:order-1">
            <h2 id="crave-title" className="text-eyebrow text-gold">
              {t.crave.title}
            </h2>
            <ol className="mt-3 space-y-3 md:mt-6 md:space-y-5">
              {steps.map((s) => (
                <li key={s.word} data-word>
                  <p className="font-display text-[clamp(1.75rem,min(6vw,7svh),5rem)] font-light leading-none text-foam">{s.word}</p>
                  <p className="mt-1 max-w-[34ch] text-sm text-foam-muted md:mt-2 md:text-lg">{s.line}</p>
                </li>
              ))}
            </ol>
            <a
              data-cta
              href={sectionHref(locale, "tienda")}
              className="group mt-7 inline-flex min-h-12 items-center gap-3 rounded-md bg-gold px-7 font-semibold text-ink transition-colors duration-200 hover:bg-gold-soft max-md:mt-5 max-md:w-full max-md:justify-center md:mt-10"
            >
              {t.crave.cta}
              <ArrowIcon className="size-4 transition-transform duration-300 ease-brew group-hover:translate-x-1" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
