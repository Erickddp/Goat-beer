"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/analytics/client";

/**
 * Cuenta páginas vistas (también al navegar sin recargar) y clics a WhatsApp y redes, sin tocar cada enlace.
 * La fuente (de dónde llegó) solo se manda en la primera página de la visita.
 */
export default function Analytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    let first = false;
    try {
      first = !sessionStorage.getItem("goat-visit");
      sessionStorage.setItem("goat-visit", "1");
    } catch {
      first = false;
    }
    const utm = new URLSearchParams(location.search).get("utm_source") ?? undefined;
    track("pageview", first ? { r: document.referrer || "", ...(utm && { u: utm }) } : {});
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a || location.pathname.startsWith("/admin")) return;
      const href = a.getAttribute("href") ?? "";
      if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) track("whatsapp_click");
      else if (/^https:\/\/(www\.)?(instagram|tiktok)\.com\/|^https:\/\/ig\.me\//.test(href)) track("social_click");
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
