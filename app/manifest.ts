import type { MetadataRoute } from "next";
import { site } from "@/content/site";

/** Para "Agregar a pantalla de inicio" y buscadores: nombre, colores e ícono de la marca. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: site.brand,
    short_name: "Drunk G.O.A.T.",
    description: "Cerveza artesanal de la frontera Ciudad Juárez · El Paso.",
    start_url: "/",
    display: "standalone",
    background_color: "#FBF9F5",
    theme_color: "#FBF9F5",
    lang: "es-MX",
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
