import type { Viewport } from "next";
import SiteShell from "@/components/SiteShell";
import { rootMetadata } from "@/lib/seo/metadata";
import "../globals.css";

/** Layout raíz del sitio en español (sin prefijo). */
export const metadata = rootMetadata("es");

export const viewport: Viewport = { themeColor: "#FBF9F5", colorScheme: "light", viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <SiteShell locale="es">{children}</SiteShell>;
}
