/**
 * "Antojo": el clip y las fotos que pasan con el scroll en la portada, cada una con su frase
 * (`crave.steps` de cada idioma, en el mismo orden). Fotos reales del cliente, editadas solo
 * en luz, recorte y fondo. El primero es un clip generado (sin botella ni etiqueta), aprobado por
 * Erick el 2026-12-23; `src` es su imagen fija. Para cambiarlas basta sustituir el archivo o esta lista.
 */
export interface CraveSlide {
  src: string;
  /** Qué parte de la foto se conserva al recortarla al marco vertical. */
  focus: string;
  /** Clip corto en bucle, sin sonido. `src` queda como imagen fija y de respaldo. */
  video?: string;
}

export const craveSlides: readonly CraveSlide[] = [
  { src: "/media/video/servido-stout.jpg", video: "/media/video/servido-stout.mp4", focus: "50% 45%" },
  { src: "/media/fotos/torre-vertical.jpg", focus: "50% 72%" },
  { src: "/media/beers/goat-ipa.jpg", focus: "50% 20%" },
  { src: "/media/fotos/tarro-en-barra.jpg", focus: "45% 50%" },
];
