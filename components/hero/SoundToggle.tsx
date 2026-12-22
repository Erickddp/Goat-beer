"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSound } from "@/lib/sound";
import { SoundOffIcon, SoundOnIcon } from "@/components/ui/Icons";
import { useT } from "@/lib/i18n/client";

/**
 * Botón fijo de sonido (encendido por defecto). El navegador bloquea el audio hasta un gesto: se desbloquea
 * con el primer toque/clic/tecla (la rueda del mouse no cuenta como gesto).
 */
export default function SoundToggle() {
  const t = useT();
  const muted = useSound((s) => s.muted);
  const toggleMute = useSound((s) => s.toggleMute);
  // Solo en el cliente: el estado de silencio vive en localStorage y no debe desajustar la hidratación.
  const [visible, setVisible] = useState(false);
  // El sonido solo vive en el destape de la portada: en la tienda y demás páginas el botón estorba.
  const pathname = usePathname();
  const onHome = pathname === "/" || pathname === "/en";

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- montar tras hidratar
    setVisible(true);

    const unlock = () => {
      void useSound.getState().unlock();
      ["pointerdown", "keydown", "touchend"].forEach((e) => window.removeEventListener(e, unlock));
    };
    ["pointerdown", "keydown", "touchend"].forEach((e) => window.addEventListener(e, unlock, { passive: true }));

    return () => {
      ["pointerdown", "keydown", "touchend"].forEach((e) => window.removeEventListener(e, unlock));
    };
  }, []);

  // Pasada la portada ya no hay nada que oír: el botón se va para no tapar el texto.
  const [pastHero, setPastHero] = useState(false);
  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > window.innerHeight * 0.8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible || !onHome || pastHero) return null;

  return (
    <button
      type="button"
      data-magnetic
      onClick={toggleMute}
      aria-pressed={!muted}
      aria-label={t.sound.toggle}
      title={muted ? t.sound.off : t.sound.on}
      className="sound-toggle fixed bottom-5 right-5 z-40 grid size-12 cursor-pointer place-items-center rounded-full border border-gold/40 bg-ink/70 text-gold backdrop-blur-md transition-colors duration-200 hover:border-gold motion-safe:animate-[fade-up_0.5s_var(--ease-brew)]"
    >
      {muted ? <SoundOffIcon className="size-5" /> : <SoundOnIcon className="size-5" />}
      <span className="sr-only" aria-live="polite">
        {muted ? t.sound.off : t.sound.on}
      </span>
    </button>
  );
}
