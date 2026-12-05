"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reportClientError } from "@/lib/observability/client";

/** Error inesperado en una página: mensaje con la voz de la marca y salida para reintentar. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reportClientError(error, "boundary");
  }, [error]);

  return (
    <main id="contenido" className="flex flex-1 items-center">
      <section className="mx-auto max-w-xl px-gutter py-section text-center">
        <p className="text-eyebrow uppercase text-gold">Error</p>
        <h1 className="mt-3 font-display text-display-md font-light">Se nos derramó algo</h1>
        <p className="mt-6 text-lg text-foam-muted">
          Algo falló de nuestro lado. Ya estamos trapeando. Intenta de nuevo en un momento.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex min-h-12 cursor-pointer items-center rounded-md bg-gold px-6 font-semibold text-ink transition-colors hover:bg-gold-soft"
          >
            Intentar de nuevo
          </button>
          <Link
            href="/"
            className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-gold/60"
          >
            Volver al inicio
          </Link>
        </div>
      </section>
    </main>
  );
}
