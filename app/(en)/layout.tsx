import type { Viewport } from "next";
import SiteShell from "@/components/SiteShell";
import { rootMetadata } from "@/lib/seo/metadata";
import "../globals.css";

/** Layout raíz del sitio en inglés (/en). */
export const metadata = rootMetadata("en");

export const viewport: Viewport = { themeColor: "#0A0806", colorScheme: "dark" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <SiteShell locale="en">{children}</SiteShell>;
}
