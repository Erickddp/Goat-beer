"use client";

import { useEffect } from "react";

/**
 * "Telón" de las fotos: cada elemento con `data-curtain` se descubre (recorte que se abre y
 * acercamiento que se asienta) la primera vez que entra a pantalla. Solo CSS + un observador.
 * Sin JavaScript o con movimiento reducido las fotos se ven completas desde el inicio:
 * el estado oculto solo existe mientras <html> lleva la clase `curtains`.
 */
export default function Curtains() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const html = document.documentElement;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.curtain = "open";
          io.unobserve(e.target);
        }
      },
      { threshold: 0.05 },
    );
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-curtain]"));
    for (const el of els) {
      // Lo que ya está en pantalla no se esconde: nada parpadea al cargar.
      if (el.getBoundingClientRect().top < window.innerHeight) el.dataset.curtain = "open";
      else io.observe(el);
    }
    html.classList.add("curtains");
    return () => {
      io.disconnect();
      html.classList.remove("curtains");
    };
  }, []);
  return null;
}
