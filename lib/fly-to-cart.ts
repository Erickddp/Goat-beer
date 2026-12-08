"use client";

import { gsap } from "@/lib/gsap";

/** El destino visible: la barra del carrito en celular (si ya está) o el botón del header. */
function cartTarget(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>("[data-cart-target]")];
  const visible = all.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  });
  // La barra de abajo queda más cerca del pulgar: si se ve, gana.
  return visible.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0] ?? null;
}

/**
 * "Agregado": una miniatura de la botella sale de la tarjeta y cae en arco hasta el carrito, y el teléfono
 * da un toque corto. Sin movimiento reducido. Es solo decoración: el carrito ya cambió antes de esto.
 */
export function flyToCart(from: Element | null, imageSrc?: string) {
  try {
    navigator.vibrate?.(12);
  } catch {
    /* algunos navegadores lo bloquean */
  }
  if (!from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const target = cartTarget();
  if (!target) return;

  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const size = 56;
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, {
    position: "fixed",
    left: `${a.left + a.width / 2 - size / 2}px`,
    top: `${a.top + a.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    zIndex: "65",
    pointerEvents: "none",
    borderRadius: "9999px",
    background: imageSrc
      ? `#0a0806 url("${imageSrc}") center 30% / auto 150% no-repeat`
      : "#d4a537",
    boxShadow: "0 0 0 2px #d4a537, 0 10px 30px -6px rgb(212 165 55 / 0.6)",
  });
  document.body.appendChild(el);

  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const tl = gsap.timeline({ onComplete: () => el.remove() });
  tl.from(el, { scale: 0.2, opacity: 0, duration: 0.25, ease: "back.out(2)" })
    // x lineal + y con aceleración = arco natural (sube un poco y cae al carrito)
    .to(el, { x: dx, duration: 0.75, ease: "power1.inOut" }, 0.2)
    .to(el, { y: dy, duration: 0.75, ease: "back.in(1.6)" }, 0.2)
    .to(el, { scale: 0.25, opacity: 0.2, duration: 0.3, ease: "power2.in" }, 0.68)
    .add(() => {
      gsap.fromTo(target, { scale: 1 }, { scale: 1.15, duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out" });
    }, 0.9);
}
