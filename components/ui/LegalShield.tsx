"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CloseIcon, ShieldCheckIcon } from "@/components/ui/Icons";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor } from "@/lib/i18n/config";
import { useScrollAway } from "@/lib/use-scroll-away";

const SEEN_KEY = "goat-age-notice";
/** Tiempo visible: lo justo para leer dos líneas con calma (~200 palabras por minuto, con holgura). */
const VISIBLE_MS = 8000;
/** Espera inicial: deja que termine el preloader de la primera visita antes de avisar. */
const DELAY_MS = 2600;

/**
 * Venta responsable sin estorbar: un escudo verde fijo (abajo a la izquierda) que lleva a las reglas de
 * venta y permisos, y un aviso pequeño de "prohibida la venta a menores" que sale del escudo una vez por
 * sesión y se va solo. No es modal, no bloquea el scroll ni roba el foco; se pausa mientras el cursor o
 * el foco están encima. La confirmación de edad que cuenta legalmente está en el pago.
 */
export default function LegalShield() {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const [notice, setNotice] = useState<"hidden" | "shown" | "leaving">("hidden");
  const [paused, setPaused] = useState(false);
  const remaining = useRef(VISIBLE_MS);
  const startedAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setNotice("leaving");
    window.setTimeout(() => setNotice("hidden"), 350);
  }, []);

  // Mostrar una vez por sesión del navegador.
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* sin storage: avisar igual */
    }
    if (seen) return;
    const id = window.setTimeout(() => setNotice("shown"), DELAY_MS);
    return () => window.clearTimeout(id);
  }, []);

  // Cuenta regresiva con pausa (hover o foco dentro del aviso).
  useEffect(() => {
    if (notice !== "shown") return;
    if (paused) {
      window.clearTimeout(timer.current);
      remaining.current -= performance.now() - startedAt.current;
      return;
    }
    startedAt.current = performance.now();
    timer.current = window.setTimeout(hide, Math.max(remaining.current, 1500));
    return () => window.clearTimeout(timer.current);
  }, [notice, paused, hide]);

  const away = useScrollAway();

  if (pathname.startsWith("/admin")) return null;
  const rulesHref = pathFor(locale, "rules");

  return (
    <>
      {notice !== "hidden" && (
        <div
          role="status"
          aria-live="polite"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          className={`legal-notice theme-dark fixed left-3 right-20 z-(--z-drawer) overflow-hidden rounded-lg border border-shield/30 bg-night/92 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.6)] backdrop-blur-md transition-[opacity,transform] duration-300 ease-brew sm:right-auto sm:left-5 sm:w-[23rem] ${
            notice === "leaving" ? "translate-y-2 opacity-0" : "opacity-100 motion-safe:animate-[fade-up_0.45s_var(--ease-brew)]"
          }`}
        >
          <div className="flex items-start gap-3 py-3 pl-4 pr-2">
            <ShieldCheckIcon className="mt-0.5 size-5 shrink-0 text-shield" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foam">{t.ageNotice.title}</p>
              <p className="mt-0.5 text-sm text-foam-muted">{t.ageNotice.body}</p>
              <Link
                href={rulesHref}
                onClick={hide}
                className="mt-1 inline-flex min-h-8 items-center text-sm text-shield underline-offset-4 hover:underline"
              >
                {t.ageNotice.more}
              </Link>
            </div>
            <button
              type="button"
              onClick={hide}
              aria-label={t.ageNotice.close}
              className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-md text-foam-faint transition-colors hover:text-foam"
            >
              <CloseIcon className="size-4" />
            </button>
          </div>
          {/* Cuánto le queda al aviso; se detiene junto con la cuenta regresiva. */}
          <div
            aria-hidden
            className="legal-notice-timer h-0.5 origin-left bg-shield/70"
            style={{ animationDuration: `${VISIBLE_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
          />
        </div>
      )}

      <Link
        href={rulesHref}
        aria-label={t.ageNotice.shield}
        title={t.ageNotice.shield}
        className={`legal-shield fixed bottom-5 left-5 z-40 grid size-11 place-items-center rounded-full border border-shield/45 bg-night/80 text-shield shadow-[0_8px_24px_-10px_rgb(0_0_0/0.5)] backdrop-blur-md transition-[border-color,transform,opacity] duration-300 hover:scale-105 hover:border-shield focus-visible:translate-y-0 focus-visible:opacity-100 ${
          away && notice === "hidden" ? "pointer-events-none translate-y-4 opacity-0" : ""
        }`}
      >
        <ShieldCheckIcon className="size-5" />
      </Link>
    </>
  );
}
