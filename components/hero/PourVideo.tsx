"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { gsap, SplitText, MOTION_OK } from "@/lib/gsap";
import { useSound } from "@/lib/sound";
import { heroVideo, slow } from "@/content/hero";
import { InstagramGlyph } from "@/components/ui/Icons";
import { instagram } from "@/content/instagram";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor } from "@/lib/i18n/config";

const MOBILE = "(max-width: 767px)";

/**
 * 02 · Hero "destape y servido" en modo video.
 * pour.mp4 corre solo, en cámara lenta (cuadros interpolados, 30 fps), sin pin:
 * el scroll queda libre. Titulares, capítulos y el pop van sincronizados al
 * tiempo del video (una timeline de GSAP en pausa que sigue a currentTime).
 * Solo suena el destape (el chorro no: decisión del cliente).
 * Al terminar se queda en la copa servida con botón para servir otra. "Comprar" y el DM están desde el inicio.
 * prefers-reduced-motion: imagen fija de la copa servida y el titular.
 */
export default function PourVideo() {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    const el = root.current;
    const v = video.current;
    if (!el || !v || !window.matchMedia(MOTION_OK).matches) return;

    const isMobile = window.matchMedia(MOBILE).matches;
    const variant = isMobile ? heroVideo.mobile : heroVideo.desktop;
    v.src = variant.src;
    v.load();

    let cancelled = false;
    let raf = 0;
    let started = false;
    let visible = true;
    let tl: gsap.core.Timeline | undefined;
    let ctx: gsap.Context | undefined;
    let lastT = 0;
    const sound = useSound.getState();
    const b = heroVideo.beats;
    const q = gsap.utils.selector(el);

    // --- Titulares y capítulos: timeline en pausa, en segundos del video ---
    const build = () => {
      ctx = gsap.context(() => {
        tl = gsap.timeline({ paused: true, defaults: { ease: "none" } });
        const [beat1, beat2, beat3] = q("[data-beat]");

        const s1 = SplitText.create(beat1.querySelector("[data-split]")!, { type: "chars", aria: "none" });
        const span1 = b.pop - b.destapaOut + 0.3;
        tl.to(
          s1.chars,
          {
            yPercent: () => gsap.utils.random(-260, -120),
            xPercent: () => gsap.utils.random(-80, 80),
            rotation: () => gsap.utils.random(-50, 50),
            opacity: 0,
            duration: span1,
            stagger: { each: span1 / 20, from: "center" },
            ease: "power2.in",
          },
          b.destapaOut,
        ).to(beat1.querySelectorAll("[data-beat-extra]"), { opacity: 0, y: -10, duration: 0.4 }, b.destapaOut);

        const s2 = SplitText.create(beat2.querySelectorAll("[data-split]"), { type: "chars", mask: "chars", aria: "none" });
        gsap.set(beat2, { autoAlpha: 1 });
        gsap.set(s2.chars, { yPercent: 115 });
        const life2 = b.mezquiteOut - b.mezquiteIn;
        tl.to(s2.chars, { yPercent: 0, duration: 1.4, stagger: 0.07, ease: "power3.out" }, b.mezquiteIn)
          .fromTo(beat2.querySelector("[data-line='a']"), { xPercent: 0 }, { xPercent: -6, duration: life2 }, b.mezquiteIn)
          .fromTo(beat2.querySelector("[data-line='b']"), { xPercent: 0 }, { xPercent: 6, duration: life2 }, b.mezquiteIn)
          .fromTo(beat2.querySelector("[data-rule]"), { scaleX: 0 }, { scaleX: 1, duration: 1.6, ease: "power2.out" }, b.mezquiteIn + 0.4)
          .to(s2.chars, { yPercent: -120, duration: 1, stagger: 0.05, ease: "power2.in" }, b.mezquiteOut - 1)
          .to(beat2.querySelector("[data-rule]"), { scaleX: 0, transformOrigin: "right center", duration: 0.8 }, b.mezquiteOut - 1);

        // "Hecha en la frontera." se queda al final, sobre la copa servida
        const s3 = SplitText.create(beat3.querySelector("[data-split]")!, { type: "words,chars", mask: "chars", aria: "none" });
        const extras3 = beat3.querySelectorAll("[data-beat-extra]");
        gsap.set(beat3, { autoAlpha: 1 });
        gsap.set(s3.chars, { yPercent: 115 });
        gsap.set(extras3, { opacity: 0, y: 16 });
        tl.to(s3.chars, { yPercent: 0, duration: 1.2, stagger: 0.05, ease: "power3.out" }, b.fronteraIn)
          .to(extras3, { opacity: 1, y: 0, duration: 1, stagger: 0.25 }, b.fronteraIn + 0.6);

        // Cámara: acercamientos suaves sobre el video (cuello, chorro, copa servida)
        const cam = q("[data-cam]")[0];
        const W = el.clientWidth;
        const H = el.clientHeight;
        // Tamaño del cuadro en pantalla: celular = caja 4:3 de 120vw; escritorio = "cover" de 16:9
        const cover = Math.max(W / 16, H / 9);
        const fw = isMobile ? W * 1.2 : cover * 16;
        const fh = isMobile ? W * 0.9 : cover * 9;
        const pose = (k: { z: number; cx: number; cy: number }) => {
          let x = -k.z * (k.cx - 0.5) * fw;
          let y = -k.z * (k.cy - 0.5) * fh;
          if (!isMobile) {
            // sin enseñar los bordes del video
            const mx = (k.z * fw - W) / 2;
            const my = (k.z * fh - H) / 2;
            x = gsap.utils.clamp(-mx, mx, x);
            y = gsap.utils.clamp(-my, my, y);
          }
          return { scale: k.z, x, y };
        };
        const keys = isMobile ? heroVideo.camera.mobile : heroVideo.camera.desktop;
        gsap.set(cam, { transformOrigin: isMobile ? "50% 40%" : "50% 50%", ...pose(keys[0]) });
        keys.slice(1).forEach((k, i) => {
          const from = slow(keys[i].t);
          tl!.to(cam, { ...pose(k), duration: slow(k.t) - from, ease: "sine.inOut" }, from);
        });

        const dur = v.duration || 25;
        tl.fromTo(q("[data-hud-fill]"), { scaleY: 0 }, { scaleY: 1, duration: dur }, 0).fromTo(
          q("[data-hud-fill-x]"),
          { scaleX: 0 },
          { scaleX: 1, duration: dur },
          0,
        );
        tl.set({}, {}, dur);
      }, el);
    };

    const chapterEls = q("[data-chapter]");
    const setChapter = (time: number) => {
      let active = 0;
      heroVideo.chapters.forEach((c, i) => {
        if (time >= c.from) active = i;
      });
      chapterEls.forEach((c, i) => {
        const on = i === active ? "1" : "0";
        if (c.dataset.active !== on) c.dataset.active = on;
      });
    };

    // --- Pop: destello + sacudida ---
    const popFx = () => {
      const flash = q("[data-flash]")[0];
      const stage = q("[data-stage]")[0];
      gsap.fromTo(flash, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1.4, duration: 0.25, ease: "power2.out" });
      gsap.to(flash, { opacity: 0, scale: 1.9, duration: 1.1, delay: 0.25, ease: "power2.out" });
      gsap.fromTo(
        stage,
        { x: 0, y: 0 },
        { keyframes: { x: [0, -6, 5, -3, 2, -1, 0], y: [0, 4, -5, 2, -2, 1, 0] }, duration: 0.5, ease: "none" },
      );
    };

    // --- Sincronía con el video ---
    const tick = () => {
      const now = v.currentTime;
      tl?.time(Math.min(now, tl.duration()));
      setChapter(now);
      if (now > lastT) {
        if (lastT < b.pop && now >= b.pop) {
          sound.play("pop");
          popFx();
        }
      }
      lastT = now;
      if (!v.paused && !v.ended) raf = requestAnimationFrame(tick);
    };

    const onPlay = () => {
      setPlaying(true);
      setEnded(false);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const onEnded = () => {
      tick();
      setEnded(true);
    };
    const onSeeked = () => {
      lastT = v.currentTime;
      tick();
    };
    v.addEventListener("play", onPlay);
    v.addEventListener("ended", onEnded);
    v.addEventListener("seeked", onSeeked);

    const tryPlay = () => {
      if (cancelled || !visible || v.ended) return;
      v.play().catch(() => {
        // Ahorro de batería en iPhone bloquea el autoplay: arranca con el primer toque
        const go = () => void v.play().catch(() => {});
        window.addEventListener("pointerdown", go, { once: true, passive: true });
      });
    };

    const start = () => {
      if (started || cancelled) return;
      started = true;
      tryPlay();
    };

    const fonts = document.fonts?.ready ?? Promise.resolve();
    const meta = new Promise<void>((r) => (v.readyState >= 1 ? r() : v.addEventListener("loadedmetadata", () => r(), { once: true })));

    Promise.all([fonts, meta]).then(() => {
      if (cancelled) return;
      build();
      start();
    });

    // Fuera de pantalla se pausa (batería); al volver sigue donde iba
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (!started) return;
        if (visible) tryPlay();
        else v.pause();
      },
      { threshold: 0.2 },
    );
    io.observe(el);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      v.removeEventListener("play", onPlay);
      v.removeEventListener("ended", onEnded);
      v.removeEventListener("seeked", onSeeked);
      ctx?.revert();
    };
  }, []);

  const replay = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = 0;
    void v.play().catch(() => {});
  };

  return (
    <section
      id="inicio"
      ref={root}
      aria-label={`${t.hero.beats[1]}. ${t.hero.tagline}`}
      className="theme-dark relative h-svh overflow-hidden bg-ink"
    >
      <div data-stage className="absolute inset-0 will-change-transform">
        <div data-cam className="absolute inset-0 will-change-transform">
        {/* Póster: primer cuadro desde el HTML (LCP); con movimiento reducido, la copa servida */}
        <picture>
          <source media={`(prefers-reduced-motion: reduce) and ${MOBILE}`} srcSet={heroVideo.reducedPoster.mobile} />
          <source media="(prefers-reduced-motion: reduce)" srcSet={heroVideo.reducedPoster.desktop} />
          <source media={MOBILE} srcSet={heroVideo.mobile.poster} />
          <img
            src={heroVideo.desktop.poster}
            alt=""
            fetchPriority="high"
            className={`hero-video-frame transition-opacity duration-500 ${playing ? "motion-safe:opacity-0" : ""}`}
          />
        </picture>
        <video
          ref={video}
          muted
          playsInline
          preload="none"
          disablePictureInPicture
          aria-label={t.hero.sequenceAlt}
          className="hero-video-frame motion-reduce:hidden"
        />

        </div>

        {/* Destello del pop */}
        <div
          data-flash
          aria-hidden
          className="pointer-events-none absolute left-[33%] top-[22%] size-[60vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(255_236_190/0.55),rgb(212_165_55/0.25)_35%,transparent_70%)] opacity-0 mix-blend-screen max-md:left-[38%] max-md:top-[28%]"
        />
      </div>

      {/* Viñeta para leer los textos */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgb(10_8_6/0.7)_100%)]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink/85 to-transparent" />

      {/* Titulares */}
      <div className="pointer-events-none absolute inset-0">
        <div
          data-beat
          className="absolute inset-x-0 bottom-[max(13svh,6rem)] px-gutter text-center motion-reduce:hidden md:bottom-[14svh] md:left-[7vw] md:right-auto md:text-left"
        >
          <p data-beat-extra className="text-eyebrow text-gold">
            {t.hero.eyebrow}
          </p>
          {/* Los titulares se parten letra por letra: el lector de pantalla lee esta copia entera. */}
          <p className="sr-only">{t.hero.beats[0]}</p>
          <p data-split aria-hidden className="mt-3 font-display text-[clamp(3.75rem,13vw,12rem)] font-light italic leading-[0.9] tracking-[-0.03em] text-foam">
            {t.hero.beats[0]}
          </p>
        </div>

        <div
          data-beat
          className="absolute inset-x-0 bottom-[max(12svh,6rem)] px-gutter opacity-0 motion-reduce:opacity-100 md:bottom-[max(9svh,6rem)] md:left-[5vw] md:right-auto"
        >
          <h1 className="flex flex-col font-display font-light leading-[0.86] tracking-[-0.035em] text-foam max-md:items-center">
            <span className="sr-only">Mezquite Stout</span>
            <span data-line="a" aria-hidden className="block text-[clamp(3.5rem,12.5vw,13rem)]">
              <span data-split>Mezquite</span>
            </span>
            <span data-line="b" aria-hidden className="flex items-center gap-[2vw] text-[clamp(3.5rem,12.5vw,13rem)] md:pl-[16vw]">
              <span data-rule aria-hidden className="hidden h-px w-[12vw] origin-left bg-gold/70 md:block" />
              <span data-split>Stout</span>
            </span>
          </h1>
        </div>

        <div
          data-beat
          className="absolute inset-x-0 bottom-[max(13svh,6rem)] px-gutter text-center opacity-0 motion-reduce:hidden md:bottom-[16svh] md:left-[7vw] md:right-auto md:max-w-[40vw] md:text-left"
        >
          <p data-beat-extra className="text-eyebrow tabular-nums text-gold">
            31.69° N, 106.42° O
          </p>
          <p className="sr-only">{t.hero.beats[2]}</p>
          <p data-split aria-hidden className="mt-3 font-display text-display-lg font-light italic text-foam">
            {t.hero.beats[2]}
          </p>
          <p data-beat-extra className="mt-4 text-foam-muted md:max-w-sm">
            {t.hero.tagline}
          </p>
        </div>
      </div>

      {/* Capítulos: lateral en escritorio, barra superior en móvil */}
      <div aria-hidden className={`pointer-events-none absolute inset-0 transition-opacity duration-700 motion-reduce:hidden ${ended ? "opacity-0" : ""}`}>
        <div className="absolute right-[4vw] top-1/2 hidden -translate-y-1/2 items-stretch gap-5 md:flex">
          <ol className="flex flex-col justify-between gap-10 text-right">
            {heroVideo.chapters.map((c, i) => (
              <li
                key={c.label}
                data-chapter
                data-active={i === 0 ? "1" : "0"}
                className="text-eyebrow text-foam-faint transition-colors duration-500 data-[active=1]:text-gold"
              >
                <span className="mr-2 font-display tabular-nums">0{i + 1}</span>
                {t.hero.chapters[i] ?? c.label}
              </li>
            ))}
          </ol>
          <span className="relative w-px bg-foam/15">
            <span data-hud-fill className="absolute inset-0 origin-top scale-y-0 bg-gold" />
          </span>
        </div>
        <div className="absolute inset-x-0 top-16 px-gutter md:hidden">
          <span className="relative block h-px bg-foam/15">
            <span data-hud-fill-x className="absolute inset-0 origin-left scale-x-0 bg-gold" />
          </span>
          <ol className="mt-2 flex justify-between">
            {heroVideo.chapters.map((c, i) => (
              <li
                key={c.label}
                data-chapter
                data-active={i === 0 ? "1" : "0"}
                className="text-[0.65rem] text-foam-faint transition-colors duration-500 data-[active=1]:text-gold"
              >
                {t.hero.chapters[i] ?? c.label}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Servir otra (al terminar) */}
      <button
        type="button"
        onClick={replay}
        tabIndex={ended ? 0 : -1}
        aria-hidden={!ended}
        className={`absolute right-gutter top-24 z-10 inline-flex min-h-11 items-center gap-2 rounded-full border border-gold/50 px-4 text-eyebrow text-gold transition-opacity duration-700 hover:bg-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold md:right-[4vw] md:top-1/2 md:-translate-y-1/2 ${
          ended ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {t.hero.replay}
      </button>

      {/* Comprar, siempre a la mano: la tienda queda muchas pantallas abajo */}
      <div className="hero-cta absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom))] left-1/2 z-10 flex -translate-x-1/2 items-center gap-3">
        <Link
          href={pathFor(locale, "shop")}
          className="inline-flex min-h-12 items-center whitespace-nowrap rounded-md bg-gold px-7 font-semibold text-ink transition-[background-color,box-shadow] duration-200 hover:bg-gold-soft hover:shadow-gold-glow"
        >
          {t.hero.buy}
        </Link>
        <a
          href={instagram.dmUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t.hero.dm}
          className="inline-flex min-h-12 min-w-12 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-foam/30 bg-ink/50 font-semibold text-foam backdrop-blur-md transition-colors duration-200 hover:border-[#E1306C] md:px-5"
        >
          <InstagramGlyph className="size-6" />
          <span className="hidden md:inline">{t.hero.dm}</span>
        </a>
      </div>
    </section>
  );
}
