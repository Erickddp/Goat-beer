"use client";

import { lineLabel } from "@/lib/cart/logic";
import { useCart } from "@/lib/cart/store";
import { whatsappUrl } from "@/content/site";
import { findProduct, useCatalog } from "@/lib/catalog/store";
import Dialog from "@/components/ui/Dialog";
import { useState } from "react";
import { CloseIcon, InstagramGlyph, WhatsAppIcon } from "@/components/ui/Icons";
import { instagram } from "@/content/instagram";
import { useT } from "@/lib/i18n/client";

/**
 * Modal "Pagos en línea muy pronto". Ofrece mandar el carrito por DM de Instagram (copia el pedido al
 * portapapeles, porque un DM no se puede prellenar) y por WhatsApp cuando haya número.
 */
export default function CheckoutModal() {
  const t = useT();
  const { checkoutOpen, closeCheckout, lines } = useCart();
  const products = useCatalog((s) => s.products);

  const orderText = [
    t.site.whatsappCart,
    ...lines.map((l) => `• ${l.quantity} × ${lineLabel(l, findProduct(products, l.productId))}`),
  ].join("\n");
  const wa = whatsappUrl(orderText);
  const [copied, setCopied] = useState(false);
  const copyOrder = () => {
    navigator.clipboard?.writeText(orderText).then(() => setCopied(true), () => {});
  };

  return (
    <Dialog open={checkoutOpen} onClose={closeCheckout} labelledBy="checkout-title" variant="modal">
      <div className="relative overflow-hidden rounded-xl bg-stout p-8 shadow-gold-lg sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-gold/15 blur-3xl"
        />
        <button
          type="button"
          onClick={closeCheckout}
          aria-label={t.cart.checkoutSoonClose}
          className="absolute right-3 top-3 grid size-11 cursor-pointer place-items-center rounded-full text-foam-muted transition-colors hover:bg-foam/5 hover:text-foam"
        >
          <CloseIcon className="size-5" />
        </button>

        <p className="text-eyebrow text-gold">{t.checkout.eyebrow}</p>
        <h2 id="checkout-title" className="mt-3 font-display text-display-md font-light text-balance">
          {t.cart.checkoutSoonTitle}
        </h2>
        <p className="mt-4 text-foam-muted">{t.cart.checkoutSoonBody}</p>

        <a
          href={instagram.dmUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={copyOrder}
          className="mt-8 flex min-h-14 items-center justify-center gap-3 rounded-md bg-[linear-gradient(100deg,#F58529_0%,#DD2A7B_45%,#8134AF_75%,#515BD4_100%)] px-6 font-semibold text-white shadow-[0_10px_30px_-10px_rgb(221_42_123/0.7)] transition-transform duration-200 hover:-translate-y-0.5"
        >
          <InstagramGlyph className="size-6" />
          {t.instagram.cartDm}
        </a>
        <p role="status" className="mt-2 min-h-5 text-center text-sm text-foam-faint">
          {copied ? t.instagram.cartCopied : ""}
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          {wa ? (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md bg-gold px-6 font-semibold text-ink transition-[background-color,box-shadow] duration-200 hover:bg-gold-soft hover:shadow-gold-glow"
            >
              <WhatsAppIcon className="size-5" />
              {t.cart.checkoutSoonCta}
            </a>
          ) : null}
          <button
            type="button"
            onClick={closeCheckout}
            className="min-h-12 cursor-pointer rounded-md border border-foam/20 px-6 text-foam transition-colors duration-200 hover:border-gold/60"
          >
            {t.cart.checkoutSoonClose}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
