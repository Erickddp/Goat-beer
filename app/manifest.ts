import type { MetadataRoute } from "next";
import { site } from "@/content/site";

/**
 * Manifest de la app instalable (PWA): "Agregar a pantalla de inicio" en Android/iOS e "Instalar" en escritorio.
 * Íconos en public/icons/ (derivados de app/icon.png; los "maskable" llevan fondo a sangre para Android).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: site.brand,
    short_name: "Drunk G.O.A.T.",
    description: "Cerveza artesanal de la frontera Ciudad Juárez · El Paso.",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0A0806",
    theme_color: "#FBF9F5",
    lang: "es-MX",
    dir: "ltr",
    categories: ["food", "shopping"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Mantener presionado el ícono de la app: accesos directos.
    shortcuts: [
      {
        name: "Tienda",
        short_name: "Tienda",
        url: "/tienda?source=app",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Panel del negocio",
        short_name: "Panel",
        url: "/admin",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
