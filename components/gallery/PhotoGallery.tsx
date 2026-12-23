"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useState } from "react";
import type { GalleryPhoto } from "./Lightbox";
import { useT } from "@/lib/i18n/client";

// El visor se descarga hasta que alguien abre una foto.
const Lightbox = dynamic(() => import("./Lightbox"), { ssr: false });

/**
 * Galería de fotos propias en columnas (cada foto con su proporción real, sin recortarla).
 * Cada una se abre en grande. Dos columnas en celular, hasta cuatro en escritorio.
 */
export default function PhotoGallery({ photos, moreHref }: { photos: GalleryPhoto[]; moreHref?: string }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <ul data-grid className="mt-10 columns-2 gap-3 md:mt-14 md:columns-3 md:gap-4 lg:mt-20 lg:columns-4">
        {photos.map((p, i) => (
          <li key={p.src} data-tile className="mb-3 break-inside-avoid md:mb-4">
            <button
              type="button"
              onClick={() => {
                setIndex(i);
                setLoaded(true);
                setOpen(true);
              }}
              aria-label={`${t.instagram.openPhoto}: ${p.alt}`}
              className="group relative block w-full cursor-zoom-in overflow-hidden rounded-lg bg-stout shadow-gold-sm"
            >
              <Image
                src={p.src}
                alt={p.alt}
                width={p.width}
                height={p.height}
                sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
                quality={70}
                unoptimized={p.unoptimized}
                className="h-auto w-full transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none"
              />
              <span
                aria-hidden
                className="absolute inset-0 flex items-end bg-gradient-to-t from-[#0a0806]/70 to-transparent p-3 text-xs font-semibold text-[#e9d6b0] opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                {t.instagram.openPhoto}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {loaded && <Lightbox photos={photos} index={index} open={open} onIndex={setIndex} onClose={close} moreHref={moreHref} />}
    </>
  );
}
