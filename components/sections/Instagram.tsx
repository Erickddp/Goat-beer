"use client";

import { useRef } from "react";
import Image from "next/image";
import { gsap } from "@/lib/gsap";
import { useSectionMotion } from "@/lib/useSectionMotion";
import SectionHeader from "@/components/ui/SectionHeader";
import { InstagramGlyph, InstagramIcon } from "@/components/ui/Icons";
import InstagramLink from "@/components/ui/InstagramLink";
import PhotoGallery from "@/components/gallery/PhotoGallery";
import type { GalleryPhoto } from "@/components/gallery/Lightbox";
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

/** Posts reales: cinco fotos, la primera ocupa 2×2: rompe la cuadrícula y se siente más revista que feed. */
const tileCls = (i: number) => (i === 0 ? "col-span-2 row-span-2" : "");

/**
 * "En Instagram": galería de posts (reales, de la API o elegidos a mano) o, mientras no haya,
 * un mosaico con fotos propias de la marca que lleva al perfil. Nunca inventa posts ni captions.
 */
export default function Instagram({ posts, gallery = [] }: { posts: InstagramPost[]; gallery?: GalleryPhoto[] }) {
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
    : [];
  // Sin posts todavía: galería de fotos propias que se abren en grande.
  // Las del panel mandan; mientras no suba ninguna, las que vienen con el sitio.
  const photos: GalleryPhoto[] = gallery.length
    ? gallery
    : instagram.moodboard.map((m) => ({
        src: m.src,
        width: m.width,
        height: m.height,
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
        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <SectionHeader title={t.instagram.title} id="instagram-title" />
            <p data-lede className="mt-6 max-w-[38ch] text-lg text-foam-muted">
              {real ? t.instagram.lede : t.instagram.moodboardNote}
            </p>
          </div>

          {/* Tarjeta de perfil: avatar con anillo de historia, usuario y dos llamados (seguir / DM). */}
          <div data-handle className="flex flex-col gap-5 rounded-xl border border-foam/10 bg-stout/40 p-5 sm:p-6 lg:min-w-[26rem]">
            <a
              href={instagram.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-4"
            >
              <span className="relative shrink-0 rounded-full bg-[conic-gradient(from_200deg,#FEDA75,#FA7E1E,#D62976,#962FBF,#4F5BD5,#FEDA75)] p-[3px] transition-transform duration-500 group-hover:rotate-[20deg]">
                <span className="block rounded-full bg-paper p-[3px]">
                  <Image
                    src="/media/_derived/goat-mark-176.png"
                    alt=""
                    width={64}
                    height={64}
                    className="size-14 rounded-full bg-ink object-contain p-1.5 sm:size-16"
                  />
                </span>
                <InstagramGlyph className="absolute -bottom-1 -right-1 size-6 rounded-md ring-2 ring-paper" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-display text-lg text-foam group-hover:underline min-[400px]:text-2xl sm:text-3xl">@{instagram.handle}</span>
                <span className="block text-sm text-foam-muted">{t.instagram.dmHint}</span>
              </span>
            </a>
            <div className="grid gap-3 sm:grid-cols-2">
              <InstagramLink variant="pill" label={t.instagram.followShort} className="!min-h-12 !px-4 !text-base" />
              <InstagramLink variant="outline" to="dm" label={t.instagram.dm} className="!min-h-12 !px-4 !text-base" />
            </div>
          </div>
        </div>

        {!real && <PhotoGallery photos={photos} moreHref={instagram.profileUrl} />}
        {real && (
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
        )}

        {/* Reseñas en video de la cuenta aliada: el puente entre la ficha de la cerveza y los reels. */}
        <div data-lede className="mt-10 flex flex-col gap-4 border-t border-foam/10 pt-8 md:mt-14 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-display text-2xl text-foam">{t.instagram.reelsTitle}</p>
            <p className="mt-1 text-sm text-foam-muted">{t.instagram.reelsNote}</p>
          </div>
          <ul className="flex flex-wrap gap-3">
            {instagram.featuredReels.map((r) => (
              <li key={r.url}>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-gold/40 px-4 text-sm font-semibold text-foam transition-colors duration-200 hover:border-gold focus-visible:border-gold"
                >
                  <InstagramIcon className="size-4 text-gold" />
                  {r.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
