/**
 * Diccionario por idioma. Los dos pesan poco (texto plano), así que se cargan juntos y el cambio es síncrono
 * en servidor y en cliente. Si un día crecen mucho, cambiar a import() dinámico aquí.
 */
import es, { type Dictionary } from "../../content/i18n/es.ts";
import en from "../../content/i18n/en.ts";
import type { Locale } from "./config.ts";

export type { Dictionary };

const DICTIONARIES: Record<Locale, Dictionary> = { es, en };

export const getDictionary = (locale: Locale): Dictionary => DICTIONARIES[locale] ?? es;
