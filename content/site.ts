import { instagram } from "./instagram.ts";

/**
 * Datos generales del sitio. Campos `null` = pendientes de confirmar con el cliente.
 */

export interface SocialLink {
  /** Instagram es la red principal del cliente; Facebook se quitó a petición (2026-12-09). */
  network: "instagram" | "tiktok";
  label: string;
  url: string | null;
}

export interface SiteConfig {
  brand: string;
  shortName: string;
  tagline: string;
  description: string;
  locales: readonly ["es", "en"];
  defaultLocale: "es";
  contact: {
    /** Formato internacional sin "+" ni espacios, p. ej. "526561234567". */
    whatsappNumber: string | null;
    whatsappDefaultMessage: string;
    email: string | null;
  };
  delivery: {
    zones: string[];
    /** Botellas mínimas a domicilio. Semilla y respaldo sin base de datos; el valor vigente se edita en el panel. */
    minUnits: number | null;
    notes: string;
  };
  social: SocialLink[];
  /** Lugares donde se sirve la cerveza (barril o botella). Salen en "Dónde comprar". */
  onTap: { name: string; instagram: string | null; locality: string }[];
  /**
   * Ficha pública del negocio para Google (datos estructurados y Perfil de Negocio).
   * Debe coincidir letra por letra con lo que se ponga en Google Business Profile.
   * `streetAddress: null` = solo reparto a domicilio: se publica como Organización, sin dirección.
   */
  local: {
    /** Calle y número del punto de venta o recogida (no el fiscal si es distinto). */
    streetAddress: string | null;
    locality: string;
    region: string;
    postalCode: string | null;
    country: "MX";
    geo: { lat: number; lng: number } | null;
    /** Horario de atención/entregas. Días en formato schema.org: Mo Tu We Th Fr Sa Su. */
    openingHours: { days: ("Mo" | "Tu" | "We" | "Th" | "Fr" | "Sa" | "Su")[]; opens: string; closes: string }[];
    /** "$", "$$"… según el ticket típico. */
    priceRange: string | null;
    /** Enlace "Cómo llegar" de Google Maps, cuando exista el perfil. */
    mapsUrl: string | null;
    /** Zonas donde se reparte (además de la ciudad). */
    areaServed: string[];
  };
  legal: {
    minimumAge: number;
    responsibleDrinking: string;
    underageNotice: string;
    privacyPath: string;
    termsPath: string;
    copyrightYear: number;
    /** Datos del responsable para el aviso de privacidad y los términos. `null` = por confirmar. */
    business: {
      legalName: string | null;
      rfc: string | null;
      address: string | null;
      /** Correo para derechos ARCO y aclaraciones. Si es null se usa contact.email. */
      privacyEmail: string | null;
    };
    /** Fecha de la última actualización de los textos legales (AAAA-MM-DD). */
    legalUpdated: string;
  };
}

export const site: SiteConfig = {
  brand: "Drunk G.O.A.T. Brewery",
  shortName: "GOAT Beer",
  tagline: "Mezquite Stout",
  description:
    "Cerveza artesanal de la frontera Ciudad Juárez · El Paso. Mezquite Stout: stout con pechitas de mezquite y avena.",
  locales: ["es", "en"],
  defaultLocale: "es",
  contact: {
    // En variable de entorno: el repositorio es público. Sin ella, WhatsApp no aparece en el sitio.
    whatsappNumber: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/\D/g, "") || null,
    whatsappDefaultMessage: "¡Hola! Quiero pedir Mezquite Stout 🐐",
    email: null,
  },
  delivery: {
    zones: ["Ciudad Juárez"],
    minUnits: 12, // cliente, 2026-12-22
    notes: "Entregas a domicilio en Ciudad Juárez. Pronto más zonas.",
  },
  social: [
    { network: "instagram", label: "Instagram", url: instagram.profileUrl },
  ],
  // Del Instagram de la marca (2026-12-13): ahí sirven la "Lager de la Casa" de barril y en botella.
  onTap: [{ name: "Clamatos Los Suggars", instagram: "https://www.instagram.com/clamatoslossuggars/", locality: "Ciudad Juárez" }],
  local: {
    streetAddress: null, // TODO: dirección pública (cervecería o punto de recogida), si la hay
    locality: "Ciudad Juárez",
    region: "Chihuahua",
    postalCode: null, // TODO
    country: "MX",
    geo: null, // TODO: { lat: 31.69, lng: -106.42 } exactos del punto de venta
    openingHours: [], // TODO: horario real, p. ej. [{ days: ["Th", "Fr", "Sa"], opens: "14:00", closes: "21:00" }]
    priceRange: "$$",
    mapsUrl: null, // TODO: al crear el Perfil de Negocio de Google
    areaServed: ["Ciudad Juárez"],
  },
  legal: {
    minimumAge: 18,
    responsibleDrinking: "Evita el exceso.",
    underageNotice: "Prohibida la venta a menores de edad.",
    privacyPath: "/aviso-de-privacidad",
    termsPath: "/terminos",
    copyrightYear: 2026,
    business: {
      legalName: null, // TODO: razón social del cliente
      rfc: null, // TODO
      address: null, // TODO: domicilio fiscal
      privacyEmail: null, // TODO
    },
    legalUpdated: "2026-12-07",
  },
};

export const whatsappUrl = (message = site.contact.whatsappDefaultMessage) =>
  site.contact.whatsappNumber
    ? `https://wa.me/${site.contact.whatsappNumber}?text=${encodeURIComponent(message)}`
    : null;
