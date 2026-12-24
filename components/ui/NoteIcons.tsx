import type { ReactNode } from "react";

/** Iconos lineales propios (trazo 1.5). pathLength=1 permite "dibujarlos" con GSAP. */
export const NOTE_ICONS: Record<string, ReactNode> = {
  madera: (
    <>
      <path pathLength={1} d="M24 6c10 0 18 8 18 18s-8 18-18 18S6 34 6 24 14 6 24 6Z" />
      <path pathLength={1} d="M24 13c6 0 11 5 11 11s-5 11-11 11-11-5-11-11 5-11 11-11Z" />
      <path pathLength={1} d="M24 19.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z" />
      <path pathLength={1} d="M30 9l-3 9" />
    </>
  ),
  humo: (
    <>
      <path pathLength={1} d="M14 42c-5-6 5-9 0-15s5-9 0-15" />
      <path pathLength={1} d="M24 42c-5-6 5-9 0-15s5-9 0-15s5-6 0-9" />
      <path pathLength={1} d="M34 42c-5-6 5-9 0-15s5-9 0-15" />
    </>
  ),
  mezquite: (
    <>
      <path pathLength={1} d="M7 41c4-12 13-25 33-34-2 14-14 27-33 34Z" />
      <path pathLength={1} d="M11 37c7-7 15-16 25-26" />
      <path pathLength={1} d="M17 33.5a1.5 1.5 0 1 0 0-.1M23 27.5a1.5 1.5 0 1 0 0-.1M29 21a1.5 1.5 0 1 0 0-.1" />
    </>
  ),
  cuerpo: (
    <>
      <path pathLength={1} d="M5 16c6-5 13 5 19 0s13-5 19 0" />
      <path pathLength={1} d="M5 24c6-5 13 5 19 0s13-5 19 0" />
      <path pathLength={1} d="M5 32c6-5 13 5 19 0s13-5 19 0" />
    </>
  ),
};
