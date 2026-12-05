"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/observability/client";

/**
 * Último recurso: falló el layout raíz. Sin fuentes ni estilos del sitio (no cargaron), con estilos en línea.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportClientError(error, "boundary");
  }, [error]);

  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#0A0806", color: "#E9D6B0", fontFamily: "Georgia, serif" }}>
        <main style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <p style={{ color: "#D4A537", letterSpacing: "0.2em", textTransform: "uppercase", fontSize: 13 }}>Drunk G.O.A.T. Brewery</p>
          <h1 style={{ fontWeight: 300, fontSize: 36, margin: "12px 0" }}>Se nos derramó algo</h1>
          <p style={{ fontFamily: "system-ui, sans-serif", opacity: 0.8, lineHeight: 1.5 }}>
            Algo falló de nuestro lado y ya nos llegó el aviso. Intenta de nuevo en un momento.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ marginTop: 24, minHeight: 48, padding: "0 24px", border: 0, borderRadius: 6, background: "#D4A537", color: "#0A0806", fontWeight: 600, fontSize: 16, cursor: "pointer" }}
          >
            Intentar de nuevo
          </button>
        </main>
      </body>
    </html>
  );
}
