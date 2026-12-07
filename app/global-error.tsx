"use client";

import { useEffect, useState } from "react";
import { reportClientError } from "@/lib/observability/client";
import { localeOfPath, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

/**
 * Último recurso: falló el layout raíz. Sin fuentes ni estilos del sitio (no cargaron), con estilos en línea.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  // El idioma sale de la URL (/en/…): este documento reemplaza al layout raíz, así que no hay contexto de idioma.
  // Solo se dibuja en el navegador tras un error, así que la URL ya está disponible.
  const [locale] = useState<Locale>(() => (typeof window === "undefined" ? "es" : localeOfPath(window.location.pathname)));
  useEffect(() => {
    reportClientError(error, "boundary");
  }, [error]);
  const t = getDictionary(locale).error;

  return (
    <html lang={locale === "en" ? "en-US" : "es-MX"}>
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#0A0806", color: "#E9D6B0", fontFamily: "Georgia, serif" }}>
        <main style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <p style={{ color: "#D4A537", letterSpacing: "0.2em", textTransform: "uppercase", fontSize: 13 }}>Drunk G.O.A.T. Brewery</p>
          <h1 style={{ fontWeight: 300, fontSize: 36, margin: "12px 0" }}>{t.heading}</h1>
          <p style={{ fontFamily: "system-ui, sans-serif", opacity: 0.8, lineHeight: 1.5 }}>
            {t.body}
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ marginTop: 24, minHeight: 48, padding: "0 24px", border: 0, borderRadius: 6, background: "#D4A537", color: "#0A0806", fontWeight: 600, fontSize: 16, cursor: "pointer" }}
          >
            {t.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
