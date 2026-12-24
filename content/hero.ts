/**
 * Configuración del hero "destape y servido" (<PourSequence/>).
 *
 * Fuente activa: secuencia de frames de pour.mp4 + overflow.mp4 en <canvas>.
 * Para regenerar los frames y el audio: bash scripts/extract-frames.sh
 * (si cambias la cantidad de frames, ajusta frameCount abajo).
 * Fallback sin video: `source = keyframesSource` (4 fotos con crossfade).
 */

/* ------------------------------------------------------------------ tipos */

export interface HeroKeyframe {
  src: string;
  alt: string;
  /**
   * Encuadre en móvil: la foto es 16:9 y el celular es vertical, así que en vez de
   * recortarla con "cover" se muestra completa en una caja centrada.
   * w = ancho de la caja en vw (>100 recorta el negro sobrante de los lados);
   * cx = punto horizontal (0–1) de la foto que queda en el centro de la pantalla.
   */
  mobile: { w: number; cx: number };
}

export interface KeyframesSource {
  kind: "keyframes";
  width: number;
  height: number;
  keyframes: HeroKeyframe[];
}

/**
 * Cámara virtual sobre el video: en cada punto `p` (progreso 0–1 del recorrido
 * pinned) la imagen se escala `z` veces y el punto (cx, cy) del cuadro (0–1)
 * queda en el ancla de la pantalla. Entre puntos se interpola con suavizado.
 * Escritorio parte de "cover"; móvil parte de "ancho completo" (se ve el cuadro
 * entero y z > 1 recorta el negro de los lados).
 */
export interface CameraKey {
  p: number;
  z: number;
  cx: number;
  cy: number;
}

export interface FrameSequence {
  frameCount: number;
  /** Ruta del frame i (1-based) para cada variante. */
  desktop: (i: number) => string;
  mobile: (i: number) => string;
  width: number;
  height: number;
  alt: string;
  /** Tramo del recorrido (0–1) en el que corre la secuencia. */
  range: [number, number];
  /** "camera": encuadre animado (abajo). "cover": llena la pantalla. */
  fit: "camera" | "cover";
  camera?: { desktop: CameraKey[]; mobile: CameraKey[]; mobileAnchorY: number };
  /** Mezcla con lo de abajo (la espuma usa "screen": su negro se vuelve transparente). */
  blend?: "screen";
}

export interface FramesSource {
  kind: "frames";
  main: FrameSequence;
  /** Segunda secuencia encima (la espuma que cubre la pantalla). */
  overlay?: FrameSequence;
  /** Imagen fija para prefers-reduced-motion (la copa servida). */
  reducedPoster: { desktop: string; mobile: string };
}

export type HeroSource = KeyframesSource | FramesSource;

/* ---------------------------------------------------------------- tiempos */

/** El video del chorro ocupa este tramo del recorrido; el resto es la espuma. */
const POUR_END = 0.78;
/** Segundo del video → progreso del recorrido. */
const at = (seconds: number) => +((seconds / 10) * POUR_END).toFixed(3);

/**
 * Momentos clave (progreso 0–1). Textos, sonido, cámara y capítulos leen de aquí.
 * Tiempos medidos en pour.mp4: corcholata 1.1 s, se inclina 2.0 s, chorro 3.0 s,
 * la botella sale 6.5 s, desborde 7.5 s.
 */
export const beats = {
  /** "Destápala." visible desde el inicio; explota justo antes del pop */
  destapaOut: at(0.9),
  pop: at(1.1),
  /** el chorro empieza (sonido) */
  pour: at(3.0),
  mezquiteIn: at(3.3),
  mezquiteOut: at(6.2),
  overflow: at(7.5),
  fronteraIn: at(7.6),
  fronteraOut: 0.84,
  /** la espuma empieza a bajar */
  foamStart: 0.7,
} as const;

/** Capítulos del indicador lateral. */
export const chapters = [
  { label: "Destápala", from: 0 },
  { label: "Sírvela", from: at(2.0) },
  { label: "Disfrútala", from: at(7.5) },
] as const;

/* ---------------------------------------------------------------- fuentes */

const pad = (i: number) => String(i).padStart(4, "0");

export const framesSource: FramesSource = {
  kind: "frames",
  main: {
    frameCount: 159,
    desktop: (i) => `/frames/pour/desktop/${pad(i)}.webp`,
    mobile: (i) => `/frames/pour/mobile/${pad(i)}.webp`,
    width: 1280,
    height: 720,
    alt: "Se destapa una botella de Mezquite Stout y se sirve en copa hasta que la espuma se desborda",
    range: [0, POUR_END],
    fit: "camera",
    camera: {
      desktop: [
        { p: 0, z: 1, cx: 0.5, cy: 0.5 },
        { p: at(0.9), z: 1.16, cx: 0.33, cy: 0.36 }, // acercamiento al cuello antes del pop
        { p: at(1.8), z: 1.12, cx: 0.34, cy: 0.38 }, // humo
        { p: at(3.2), z: 1, cx: 0.5, cy: 0.5 }, // se abre para el chorro
        { p: at(6.0), z: 1.06, cx: 0.56, cy: 0.56 },
        { p: at(7.6), z: 1.18, cx: 0.6, cy: 0.56 }, // la copa desbordándose
        { p: POUR_END, z: 1.24, cx: 0.6, cy: 0.55 },
      ],
      mobile: [
        { p: 0, z: 1.9, cx: 0.465, cy: 0.5 },
        { p: at(0.9), z: 2.5, cx: 0.33, cy: 0.42 },
        { p: at(1.8), z: 2.3, cx: 0.34, cy: 0.45 },
        { p: at(3.2), z: 1.3, cx: 0.45, cy: 0.5 }, // botella horizontal: se ve el cuadro casi completo
        { p: at(6.0), z: 1.5, cx: 0.52, cy: 0.55 },
        { p: at(7.6), z: 2.2, cx: 0.58, cy: 0.56 },
        { p: POUR_END, z: 2.4, cx: 0.58, cy: 0.55 },
      ],
      mobileAnchorY: 0.42,
    },
  },
  overlay: {
    frameCount: 64,
    desktop: (i) => `/frames/overflow/desktop/${pad(i)}.webp`,
    mobile: (i) => `/frames/overflow/mobile/${pad(i)}.webp`,
    width: 1280,
    height: 720,
    alt: "",
    range: [beats.foamStart, 1],
    fit: "cover",
    blend: "screen",
  },
  reducedPoster: {
    desktop: "/frames/pour/desktop/0140.webp",
    mobile: "/frames/pour/mobile/0140.webp",
  },
};

/** Fallback con 4 fotos (sin video). */
export const keyframesSource: KeyframesSource = {
  kind: "keyframes",
  width: 2752,
  height: 1536,
  keyframes: [
    {
      src: "/media/kf-01-closed.jpg",
      alt: "Botella cerrada de Mezquite Stout junto a una copa vacía con el logo de la cabra",
      mobile: { w: 190, cx: 0.54 },
    },
    {
      src: "/media/kf-02-pop.jpg",
      alt: "La corcholata salta de la botella de Mezquite Stout",
      mobile: { w: 190, cx: 0.54 },
    },
    {
      src: "/media/kf-03-pour.jpg",
      alt: "La botella se inclina y sirve la stout en la copa",
      mobile: { w: 125, cx: 0.465 },
    },
    {
      src: "/media/kf-04-overflow.jpg",
      alt: "La copa llena de Mezquite Stout con la espuma desbordándose",
      mobile: { w: 190, cx: 0.54 },
    },
  ],
};

/** Fuente activa del modo "scroll". */
export const source: HeroSource = framesSource;

/* ------------------------------------------------------- video en cámara lenta */

/**
 * Modo del hero:
 * - "video": pour.mp4 se reproduce solo, en cámara lenta, al abrir la página
 *   (<PourVideo/>). Más fluido en celular: el navegador decodifica el video.
 * - "scroll": la secuencia de frames ligada al scroll (<PourSequence/> original).
 */
export const heroMode: "video" | "scroll" = "video";

/**
 * Qué tan lento, por tramos del video original (segundos): el destape y el final
 * van a ×2 y el servido a ×2.6 (el cliente lo pidió más despacio, 2026-12-23).
 * No se usa playbackRate (a 24 fps se vería a saltos): scripts/slowmo-hero.sh
 * genera cuadros intermedios con interpolación de movimiento y exporta a 30 fps.
 * Si cambias SLOWMO_SEGMENTS, pon los mismos valores en el script y vuelve a correrlo.
 */
export const SLOWMO_SEGMENTS = [
  { until: 2.6, rate: 2 },
  { until: 7.5, rate: 2.6 },
  { until: 10, rate: 2 },
] as const;
/** Segundo del video original → segundo del video lento. */
export const slow = (seconds: number) => {
  let out = 0;
  let from = 0;
  for (const seg of SLOWMO_SEGMENTS) {
    const span = Math.min(seconds, seg.until) - from;
    if (span <= 0) break;
    out += span * seg.rate;
    from = seg.until;
  }
  return +out.toFixed(2);
};

/**
 * Cámara sobre el video lento: en el segundo `t` (del video original) la imagen se
 * escala `z` veces y el punto (cx, cy) del cuadro (0–1) queda centrado. Entre puntos
 * se interpola suave. En celular el cuadro es el recorte 4:3 del script.
 */
export interface VideoCameraKey {
  t: number;
  z: number;
  cx: number;
  cy: number;
}

export const heroVideo = {
  desktop: { src: "/media/hero/pour-slow-desktop.mp4", poster: "/media/hero/poster-desktop.webp" },
  /** Recorte 4:3 centrado en botella y copa (el celular es vertical). */
  mobile: { src: "/media/hero/pour-slow-mobile.mp4", poster: "/media/hero/poster-mobile.webp" },
  /** Imagen fija para prefers-reduced-motion (la copa servida). */
  reducedPoster: framesSource.reducedPoster,
  camera: {
    desktop: [
      { t: 0, z: 1, cx: 0.5, cy: 0.5 },
      { t: 0.9, z: 1.14, cx: 0.4, cy: 0.42 }, // se acerca al cuello antes del pop
      { t: 2.0, z: 1.1, cx: 0.42, cy: 0.42 },
      { t: 3.2, z: 1, cx: 0.5, cy: 0.5 }, // se abre para el chorro
      { t: 6.0, z: 1.08, cx: 0.55, cy: 0.56 },
      { t: 7.6, z: 1.18, cx: 0.57, cy: 0.58 }, // la copa desbordándose
      { t: 10, z: 1.24, cx: 0.57, cy: 0.57 },
    ],
    mobile: [
      { t: 0, z: 1, cx: 0.5, cy: 0.5 },
      { t: 0.9, z: 1.55, cx: 0.33, cy: 0.3 }, // el cuello y la corcholata
      { t: 2.0, z: 1.4, cx: 0.34, cy: 0.32 }, // el humo
      { t: 3.2, z: 1, cx: 0.5, cy: 0.5 }, // botella acostada: cuadro completo
      { t: 6.0, z: 1.25, cx: 0.6, cy: 0.6 },
      { t: 7.6, z: 1.5, cx: 0.62, cy: 0.62 }, // la copa y su espuma
      { t: 10, z: 1.6, cx: 0.62, cy: 0.6 },
    ],
  } satisfies Record<"desktop" | "mobile", VideoCameraKey[]>,
  /** Momentos clave en segundos del video lento (mismos tiempos que `beats`). */
  beats: {
    destapaOut: slow(0.75),
    pop: slow(1.1),
    pour: slow(3.0),
    mezquiteIn: slow(3.3),
    mezquiteOut: slow(6.2),
    fronteraIn: slow(7.6),
  },
  chapters: [
    { label: "Destápala", from: 0 },
    { label: "Sírvela", from: slow(2.0) },
    { label: "Disfrútala", from: slow(7.5) },
  ],
} as const;

/** Efectos de sonido (extraídos de pour.mp4). Si falta un archivo, el pop se sintetiza. */
export const sfx = {
  pop: "/sfx/pop.mp3",
  pour: "/sfx/pour.mp3",
} as const;
