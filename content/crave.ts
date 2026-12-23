/**
 * "Antojo": las tres fotos que pasan con el scroll en la portada, cada una con su frase
 * (`crave.steps` de cada idioma, en el mismo orden). Fotos reales del cliente, editadas solo
 * en luz, recorte y fondo. Para cambiarlas basta sustituir el archivo o esta lista.
 */
export interface CraveSlide {
  src: string;
  /** Qué parte de la foto se conserva al recortarla al marco vertical. */
  focus: string;
}

export const craveSlides: readonly CraveSlide[] = [
  { src: "/media/fotos/torre-vertical.jpg", focus: "50% 72%" },
  { src: "/media/beers/goat-ipa.jpg", focus: "50% 20%" },
  { src: "/media/fotos/tarro-en-barra.jpg", focus: "45% 50%" },
];
