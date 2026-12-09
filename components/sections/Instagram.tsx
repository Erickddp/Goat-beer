"use client";

import { useRef } from "react";
import Image from "next/image";
import { gsap } from "@/lib/gsap";
import { useSectionMotion } from "@/lib/useSectionMotion";
import SectionHeader from "@/components/ui/SectionHeader";
import { InstagramIcon } from "@/components/ui/Icons";
import { instagram, type InstagramPost } from "@/content/instagram";
import { useT } from "@/lib/i18n/client";

interface Tile {
  key: string;
  href: string;
  src: string;
  alt: string;
  caption?: string;
  badge?: string;
}

/** Cinco fotos: la primera ocupa 2×2: rompe la cuadrícula y se siente más revista que feed. */
const tileCls = (i: number) => (i === 0 ? "col-span-2 row-span-2" : "");

/**
 * "En Instagram": galería de posts (reales, de la API o elegidos a mano) o, mientras no haya,
 * un mosaico con fotos propias de la marca que lleva al perfil. Nunca inventa posts ni captions.
 */
export default function Instagram({ posts }: { posts: InstagramPost[] }) {
  const t = useT();
  const root = useRef<HTMLElement>(null);
  const real = posts.length > 0;

  const tiles: Tile[] = real
    ? posts.slice(0, 5).map((p) => ({
        key: p.id,
        href: p.permalink,
        src: p.image,
        alt: p.alt,
        caption: p.caption,
        badge: p.mediaType === "VIDEO" ? t.instagram.video : p.mediaType === "CAROUSEL_ALBUM" ? t.instagram.carousel : undefined,
      }))
    : instagram.moodboard.slice(0, 5).map((m) => ({
        key: m.src,
        href: instagram.profileUrl,
        src: m.src,
        alt: t.instagram.moodboardAlts[m.altKey] ?? "",
      }));

  useSectionMotion(root, (q) => {
    gsap.from(q("[data-title], [data-lede], [data-handle]"), {
      opacity: 0,
      y: 30,
      stagger: 0.1,
      scrollTrigger: { trigger: root.current, start: "top 75%" },
    });
    gsap.from(q("[data-tile]"), {
      opacity: 0,
      y: 70,
      scale: 0.94,
      duration: 1.2,
      ease: "expo.out",
      stagger: { each: 0.07, from: "start" },
      scrollTrigger: { trigger: q("[data-grid]")[0], start: "top 85%" },
    });
    // Leve parallax por columna: la cuadrícula "respira" al pasar.
    q("[data-tile-img]").forEach((el) => {
      gsap.fromTo(
        el,
        { yPercent: -6 },
        {
          yPercent: 6,
          ease: "none",
          scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true },
        },
      );
    });
  });

  return (
    <section ref={root} id="instagram" aria-labelledby="instagram-title" className="cv-auto relative overflow-hidden py-section">
      <div className="mx-auto max-w-site px-gutter">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <SectionHeader title={t.instagram.title} id="instagram-title" />
            <p data-lede className="mt-6 max-w-[38ch] text-lg text-foam-muted">
              {real ? t.instagram.lede : t.instagram.moodboardNote}
            </p>
          </div>
          <a
            data-handle
            href={instagram.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex min-h-14 items-center gap-4 self-start rounded-pill border border-gold/50 py-2 pl-2 pr-7 transition-colors duration-200 hover:border-gold lg:self-auto"
          >
            <span className="grid size-11 place-items-center rounded-full bg-ink text-gold transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-105">
              <InstagramIcon className="size-5" />
            </span>
            <span className="flex flex-col leading-tight">
              <span className="font-display text-xl text-foam">@{instagram.handle}</span>
              <span className="text-sm text-foam-muted">{t.instagram.follow}</span>
            </span>
          </a>
        </div>

        <ul
          data-grid
          className="mt-10 grid grid-cols-2 gap-3 md:mt-14 md:grid-cols-4 md:gap-4 lg:mt-20"
        >
          {tiles.map((tile, i) => (
            <li key={tile.key} data-tile className={`${tileCls(i)}`}>
              <a
                href={tile.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${t.instagram.viewPost}: ${tile.alt}`}
                className="group relative block aspect-square overflow-hidden rounded-lg bg-ink shadow-gold-sm"
              >
                <div data-tile-img className="absolute -inset-[8%]">
                  <Image
                    src={tile.src}
                    alt={tile.alt}
                    fill
                    sizes={i === 0 ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 768px) 25vw, 50vw"}
                    quality={75}
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none"
                  />
                </div>
                <div
                  aria-hidden
                  className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-ink/85 via-ink/10 to-transparent p-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 md:p-5"
                >
                  {tile.caption && <p className="line-clamp-3 text-sm text-[#e9d6b0]">{tile.caption}</p>}
                  <span className="mt-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#d4a537]">
                    <InstagramIcon className="size-4" />
                    {t.instagram.viewPost}
                  </span>
                </div>
                {tile.badge && (
                  <span className="absolute right-3 top-3 rounded-pill bg-ink/70 px-2.5 py-1 text-xs font-semibold text-[#e9d6b0] backdrop-blur">
                    {tile.badge}
                  </span>
                )}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
