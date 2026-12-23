"use client";

import { useEffect, useRef } from "react";
import { MOTION_OK } from "@/lib/gsap";

/**
 * Burbujas de carbonatación que suben, dibujadas en <canvas>. Decorativas: solo corren mientras
 * están a la vista y si la persona no pidió reducir movimiento (si lo pidió, no se dibuja nada).
 */
export default function Bubbles({ count = 36, className = "" }: { count?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !window.matchMedia(MOTION_OK).matches) return;

    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bubbles = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 2.6,
      speed: 0.035 + Math.random() * 0.07,
      sway: Math.random() * Math.PI * 2,
      alpha: 0.15 + Math.random() * 0.4,
    }));

    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const b of bubbles) {
        b.y -= b.speed * dt;
        b.sway += dt * 1.4;
        if (b.y < -0.03) {
          b.y = 1.03;
          b.x = Math.random();
        }
        const x = b.x * w + Math.sin(b.sway) * 5;
        const y = b.y * h;
        ctx.beginPath();
        ctx.arc(x, y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(233, 214, 176, ${b.alpha * 0.35})`;
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = `rgba(233, 214, 176, ${b.alpha})`;
        ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver((entries) => (entries.some((e) => e.isIntersecting) ? start() : stop()));
    io.observe(canvas);
    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
    };
  }, [count]);

  return <canvas ref={ref} aria-hidden className={`pointer-events-none absolute inset-0 size-full ${className}`} />;
}
