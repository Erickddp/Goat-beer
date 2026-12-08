"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useCart, useCartTotals } from "@/lib/cart/store";
import { CartIcon } from "@/components/ui/Icons";
import { useT } from "@/lib/i18n/client";

/**
 * Barra del carrito en celular, en la zona del pulgar: aparece en cuanto hay algo en el carrito y abre el
 * cajón. En escritorio no hace falta (el botón del header queda a mano). Marca `<html data-cartbar>` para
 * que el botón de sonido y el final de la página le hagan espacio.
 */
export default function MobileCartBar() {
  const t = useT();
  const open = useCart((s) => s.open);
  const isOpen = useCart((s) => s.isOpen);
  const bump = useCart((s) => s.bump);
  const totals = useCartTotals();
  const pathname = usePathname();
  const shown = totals.itemCount > 0 && !isOpen && !pathname.startsWith("/admin");

  useEffect(() => {
    const html = document.documentElement;
    if (shown) html.dataset.cartbar = "1";
    else delete html.dataset.cartbar;
    return () => {
      delete html.dataset.cartbar;
    };
  }, [shown]);

  if (!shown) return null;
  const subtotal = t.language.price(totals.subtotalCents);

  return (
    <div className="mobile-cartbar theme-dark fixed inset-x-3 z-40 lg:hidden motion-safe:animate-[fade-up_0.35s_var(--ease-brew)]">
      <button
        type="button"
        onClick={open}
        aria-label={t.cart.open(totals.itemCount)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-pill border border-gold/30 bg-ink/92 py-2 pl-2 pr-5 text-left text-foam shadow-gold-md backdrop-blur-md transition-colors duration-200 active:bg-stout"
      >
        <span key={bump} data-cart-target className="relative grid size-10 shrink-0 place-items-center rounded-full bg-gold text-ink motion-safe:animate-[cart-bump_0.45s_var(--ease-brew)]">
          <CartIcon className="size-5" />
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-pill bg-foam px-1 text-xs font-bold tabular-nums leading-5 text-ink">
            {totals.itemCount}
          </span>
        </span>
        <span className="min-w-0 flex-1 truncate font-semibold">{t.cart.barLabel}</span>
        <span className={`shrink-0 tabular-nums text-gold ${subtotal ? "font-display text-lg" : "text-sm"}`}>
          {subtotal ?? t.cart.subtotalTbd}
        </span>
      </button>
    </div>
  );
}
