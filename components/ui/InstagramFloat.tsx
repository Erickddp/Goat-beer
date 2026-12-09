"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { InstagramGlyph } from "@/components/ui/Icons";
import { instagram } from "@/content/instagram";
import { useT } from "@/lib/i18n/client";

/**
 * Botón flotante de Instagram (logo oficial a color), arriba del botón de sonido.
 * Aparece tras el primer scroll para no tapar el destape del hero; en escritorio se abre con el usuario al pasar el cursor.
 */
export default function InstagramFloat() {
  const t = useT();
  const path = usePathname();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > window.innerHeight * 0.4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (path?.startsWith("/admin")) return null;

  return (
    <a
      href={instagram.profileUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${t.instagram.headerLabel}: @${instagram.handle}`}
      tabIndex={shown ? 0 : -1}
      className={`ig-float group fixed right-5 z-40 flex h-12 items-center gap-0 overflow-hidden rounded-full bg-white/95 pl-1 pr-1 shadow-[0_10px_30px_-8px_rgb(221_42_123/0.55)] ring-1 ring-black/5 backdrop-blur-md transition-[opacity,transform,padding,gap] duration-300 ease-out hover:gap-2 hover:pr-4 focus-visible:gap-2 focus-visible:pr-4 ${
        shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      }`}
    >
      <InstagramGlyph className="size-10 shrink-0 transition-transform duration-300 group-hover:rotate-[-8deg]" />
      <span className="max-w-0 overflow-hidden whitespace-nowrap text-sm font-semibold text-[#1c120c] transition-[max-width] duration-300 group-hover:max-w-56 group-focus-visible:max-w-56">
        @{instagram.handle}
      </span>
    </a>
  );
}
