"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Dialog from "@/components/ui/Dialog";
import { ArrowIcon, CloseIcon, InstagramIcon } from "@/components/ui/Icons";
import { useT } from "@/lib/i18n/client";

export interface GalleryPhoto {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Fotos subidas desde el panel: ya vienen reducidas y se sirven tal cual. */
  unoptimized?: boolean;
}

const roundBtn =
  "grid size-12 cursor-pointer place-items-center rounded-full border border-foam/20 bg-ink/70 text-foam transition-colors duration-200 hover:border-gold hover:text-gold";

/**
 * Visor de fotos en grande: flechas (botones y teclado), deslizar con el dedo, Esc o toque afuera para cerrar.
 * `index` se conserva al cerrar para que la foto no desaparezca a media transición.
 */
export default function Lightbox({
  photos,
  index,
  open,
  onIndex,
  onClose,
  moreHref,
}: {
  photos: GalleryPhoto[];
  index: number;
  open: boolean;
  onIndex: (i: number) => void;
  onClose: () => void;
  /** Enlace al perfil, para quien quiera ver más. */
  moreHref?: string;
}) {
  const t = useT();
  const g = t.instagram;
  const n = photos.length;
  const photo = photos[index];
  const touchX = useRef<number | null>(null);
  const go = (d: number) => onIndex((index + d + n) % n);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onIndex((index + 1) % n);
      else if (e.key === "ArrowLeft") onIndex((index - 1 + n) % n);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, index, n, onIndex]);

  if (!photo) return null;
  return (
    <Dialog open={open} onClose={onClose} labelledBy="lightbox-title" variant="modal" className="ui-lightbox">
      <div className="theme-dark flex flex-col items-center gap-4">
        <h2 id="lightbox-title" className="sr-only">
          {g.viewerTitle}
        </h2>
        <div
          className="relative"
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
          }}
        >
          <Image
            key={photo.src}
            src={photo.src}
            alt={photo.alt}
            width={photo.width}
            height={photo.height}
            sizes="(min-width: 1024px) 60rem, 100vw"
            quality={80}
            unoptimized={photo.unoptimized}
            className="h-auto max-h-[68dvh] w-auto max-w-full rounded-lg object-contain shadow-gold-md motion-safe:animate-[lightbox-in_0.35s_var(--ease-brew)]"
          />
          <button type="button" onClick={onClose} aria-label={t.checkout.close} className={`${roundBtn} absolute right-2 top-2`}>
            <CloseIcon className="size-5" />
          </button>
        </div>

        <p className="max-w-[60ch] text-center text-sm text-foam">{photo.alt}</p>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
          <button type="button" onClick={() => go(-1)} aria-label={g.prevPhoto} className={roundBtn}>
            <ArrowIcon className="size-5 rotate-180" />
          </button>
          <span aria-live="polite" className="min-w-16 text-center text-sm tabular-nums text-foam-muted">
            {g.photoCount(index + 1, n)}
          </span>
          <button type="button" onClick={() => go(1)} aria-label={g.nextPhoto} className={roundBtn}>
            <ArrowIcon className="size-5" />
          </button>
          {moreHref && (
            <a
              href={moreHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-2 whitespace-nowrap rounded-pill border border-gold/50 px-4 text-sm font-semibold text-foam transition-colors duration-200 hover:border-gold"
            >
              <InstagramIcon className="size-4 text-gold" />
              {g.moreOnInstagram}
            </a>
          )}
        </div>
      </div>
    </Dialog>
  );
}
