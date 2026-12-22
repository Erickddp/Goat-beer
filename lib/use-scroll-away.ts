"use client";

import { useEffect, useState } from "react";

/** Distancia mínima (px) para cambiar de estado: evita parpadeos con el rebote del scroll en iOS. */
const THRESHOLD = 12;

/** true mientras se baja por la página: los botones flotantes se apartan para no tapar el texto. Al subir, vuelven. */
export function useScrollAway(): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 80) setAway(false);
      else if (Math.abs(y - last) >= THRESHOLD) setAway(y > last);
      else return;
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return away;
}
