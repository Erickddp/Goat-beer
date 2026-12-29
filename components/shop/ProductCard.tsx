"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { gsap, useGSAP } from "@/lib/gsap";
import { useCart } from "@/lib/cart/store";
import { flyToCart } from "@/lib/fly-to-cart";
import { useCatalog } from "@/lib/catalog/store";
import { maxQtyFor, maxQtyForLine } from "@/lib/cart/logic";
import { lineKey, mixCount, type MixSelection } from "@/lib/cart/mix";
import type { Product } from "@/content/products";
import DmButton from "@/components/ui/DmButton";
import { CheckIcon, PlusIcon } from "@/components/ui/Icons";
import { useLocale, useT } from "@/lib/i18n/client";
import { pathFor } from "@/lib/i18n/config";

/** Cuántas botellas dibujar y dónde (x en %, escala, z) según la presentación. */
const LAYOUTS: Record<number, { x: number; s: number; z: number }[]> = {
  1: [{ x: 0, s: 1, z: 3 }],
  6: [
    { x: -26, s: 0.84, z: 1 },
    { x: 26, s: 0.84, z: 1 },
    { x: 0, s: 1, z: 3 },
  ],
  12: [
    { x: -42, s: 0.72, z: 0 },
    { x: 42, s: 0.72, z: 0 },
    { x: -22, s: 0.86, z: 1 },
    { x: 22, s: 0.86, z: 1 },
    { x: 0, s: 1, z: 3 },
  ],
};

/** Cualquier presentación (4, 8, 24…) usa el dibujo más cercano por debajo. */
const layoutFor = (units: number) => LAYOUTS[units >= 12 ? 12 : units >= 3 ? 6 : 1];

/** A partir de cuántas unidades se avisa "Quedan N". */
const LOW_STOCK = 6;

const FINE_POINTER = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

interface ProductCardProps {
  product: Product;
  /** Título de la tarjeta (por defecto el nombre del producto; en la tarjeta por cerveza, el de la cerveza). */
  title?: string;
  description?: string;
  /** Selector de presentación u otro control, debajo de la descripción. */
  picker?: ReactNode;
  /** Mostrar el enlace a la página de la cerveza (no hace falta dentro de esa página). */
  beerLink?: boolean;
  /** Paquete armable: la mezcla elegida. "Agregar" se habilita cuando está completa. */
  mix?: MixSelection | null;
  /** Mensaje para el DM mientras no haya precio (por defecto, preguntar cuánto cuesta). */
  dmMessage?: string;
  /** Después de agregar (p. ej. limpiar la mezcla). */
  onAdded?: () => void;
}

export default function ProductCard({ product, title, description, picker, beerLink = true, mix, dmMessage, onAdded }: ProductCardProps) {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  const add = useCart((s) => s.add);
  const key = lineKey({ productId: product.id, ...(mix && { mix }) });
  const inCart = useCart((s) => s.lines.find((l) => lineKey(l) === key)?.quantity ?? 0);
  const [added, setAdded] = useState(false);
  const available = product.status === "available";
  const max = maxQtyFor(product);
  const soldOut = available && max === 0;
  // Paquete armable: falta completar la mezcla, o la mezcla elegida ya no alcanza.
  const mixIncomplete = !!product.mix && (!mix || mixCount(mix) !== product.mix.size);
  const lineMax = product.mix && mix ? maxQtyForLine(product, { mix }) : max;
  const atMax = available && !soldOut && (mixIncomplete || inCart >= lineMax);
  const lowStock = available && !soldOut && product.stock != null && product.stock <= LOW_STOCK ? product.stock : null;
  const price = t.language.price(product.priceCents);
  const bottles = layoutFor(product.unitsPerPack);
  const beer = useCatalog((s) => (beerLink && product.beerId ? s.beers.find((b) => b.id === product.beerId) : undefined));

  useEffect(() => {
    if (!added) return;
    const id = window.setTimeout(() => setAdded(false), 1600);
    return () => window.clearTimeout(id);
  }, [added]);

  // Tilt + reflejo que siguen al cursor
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(FINE_POINTER, () => {
        const card = root.current;
        const tilt = card?.querySelector<HTMLElement>("[data-tilt]");
        if (!card || !tilt) return;
        const rx = gsap.quickTo(tilt, "rotationX", { duration: 0.6, ease: "power3.out" });
        const ry = gsap.quickTo(tilt, "rotationY", { duration: 0.6, ease: "power3.out" });

        const move = (e: PointerEvent) => {
          const r = card.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width;
          const py = (e.clientY - r.top) / r.height;
          ry((px - 0.5) * 10);
          rx((0.5 - py) * 8);
          tilt.style.setProperty("--mx", `${px * 100}%`);
          tilt.style.setProperty("--my", `${py * 100}%`);
        };
        const leave = () => {
          rx(0);
          ry(0);
        };
        card.addEventListener("pointermove", move);
        card.addEventListener("pointerleave", leave);
        return () => {
          card.removeEventListener("pointermove", move);
          card.removeEventListener("pointerleave", leave);
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  // "Giro" de tornamesa de la botella + brillo que recorre el vidrio
  const spin = () => {
    if (!root.current || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const q = gsap.utils.selector(root.current);
    gsap.killTweensOf(q("[data-bottle], [data-shine]"));
    gsap
      .timeline()
      .to(q("[data-bottle]"), {
        keyframes: { rotationY: [0, 28, -22, 10, 0], ease: "sine.inOut" },
        y: -10,
        duration: 1.5,
        stagger: 0.06,
      })
      .fromTo(
        q("[data-shine]"),
        { backgroundPositionX: "180%" },
        { backgroundPositionX: "-80%", duration: 1.1, ease: "power2.inOut", stagger: 0.06 },
        0.15,
      );
  };
  const settle = () => {
    if (!root.current) return;
    gsap.to(root.current.querySelectorAll("[data-bottle]"), { y: 0, duration: 0.6, ease: "power3.out" });
  };

  return (
    <article
      ref={root}
      data-product-card
      onPointerEnter={spin}
      onPointerLeave={settle}
      className="group [perspective:1100px]"
      aria-labelledby={`${product.id}-name`}
      data-product-id={product.id}
    >
      <div
        data-tilt
        className="relative flex h-full flex-col overflow-hidden rounded-lg bg-stout shadow-gold-sm transition-shadow duration-300 ease-brew will-change-transform group-hover:shadow-gold-md"
      >
        {/* Reflejo */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background:
              "radial-gradient(500px circle at var(--mx,50%) var(--my,30%), rgb(233 214 176 / 0.09), transparent 45%)",
          }}
        />

        {/* Vitrina: escenario oscuro para que el vidrio ámbar luzca, también en el sitio claro */}
        <div className="theme-dark relative aspect-[4/5] overflow-hidden bg-ink bg-[radial-gradient(ellipse_at_50%_75%,rgb(212_165_55/0.16),transparent_60%)]">
          {product.featured && (
            <span className="absolute left-4 top-4 z-20 rounded-pill bg-gold px-3 py-1 text-xs font-bold text-ink">
              {t.shop.featured}
            </span>
          )}
          <span className="absolute right-4 top-4 z-20 rounded-pill border border-foam/15 bg-ink/50 px-3 py-1 text-xs text-foam-muted backdrop-blur-md">
            {soldOut ? t.shop.soldOut : available ? t.shop.bottles(product.unitsPerPack) : t.shop.comingSoon}
          </span>
          {lowStock !== null && (
            <span className="absolute bottom-4 left-4 z-20 rounded-pill bg-ruby px-3 py-1 text-xs font-bold text-foam">
              {t.shop.lowStock(lowStock)}
            </span>
          )}

          {/* Piso con reflejo */}
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-[14%] bg-gradient-to-t from-ink/80 to-transparent"
          />

          <div
            className={`absolute inset-x-0 bottom-[6%] top-[12%] [perspective:700px] ${soldOut ? "opacity-40 grayscale" : ""}`}
          >
            {product.image ? (
              bottles.map((b, i) => (
                <div
                  key={i}
                  className="absolute bottom-0 left-1/2 h-full"
                  style={{
                    aspectRatio: `${product.image!.width} / ${product.image!.height}`,
                    transform: `translateX(calc(-50% + ${b.x}%)) scale(${b.s})`,
                    transformOrigin: "50% 100%",
                    zIndex: b.z,
                    filter: b.z < 3 ? "brightness(0.55)" : undefined,
                  }}
                >
                  <div data-bottle className="relative size-full [transform-style:preserve-3d]">
                    <Image
                      src={product.image!.src}
                      alt={i === bottles.length - 1 ? product.image!.alt : ""}
                      fill
                      sizes="(min-width: 1024px) 12vw, 30vw"
                      className="object-contain"
                    />
                    {/* Brillo enmascarado con la silueta de la botella */}
                    <div
                      data-shine
                      aria-hidden
                      // La máscara se aplica solo en hover: así el PNG no se descarga al cargar la página
                      className="absolute inset-0 mix-blend-screen [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain] group-hover:[mask-image:url(/media/_derived/bottle-mask.png)]"
                      style={{
                        background:
                          "linear-gradient(100deg, transparent 40%, rgb(255 236 200 / 0.5) 50%, transparent 60%) 180% 0 / 250% 100% no-repeat",
                      }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <div className="grid size-full place-items-center">
                <div className="relative h-full" style={{ aspectRatio: "1 / 3" }}>
                  <Image
                    src="/media/_derived/bottle-cutout.png"
                    alt=""
                    fill
                    sizes="20vw"
                    className="object-contain opacity-40 blur-[2px] grayscale"
                  />
                  <span
                    aria-hidden
                    className="absolute inset-0 grid place-items-center font-display text-7xl font-light italic text-gold/70"
                  >
                    ?
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Info */}
        <div className="relative z-20 flex flex-1 flex-col p-6">
          <p className="text-eyebrow text-foam-faint">{product.style}</p>
          <h3 id={`${product.id}-name`} className="mt-2 font-display text-2xl font-light text-foam">
            {title ?? product.name}
          </h3>
          <p className="mt-2 text-foam-muted">{description ?? product.shortDescription}</p>
          {picker}

          {available && product.priceCents !== null && (product.priceTiers?.length ?? 0) > 0 && (
            <ul className="mt-4 space-y-1 text-sm text-gold" aria-label={t.shop.volumePricesAria}>
              {product.priceTiers!.map((tier) => (
                <li key={tier.minQty}>{t.shop.tierLine(tier.minQty, t.language.price(tier.priceCents) ?? "")}</li>
              ))}
            </ul>
          )}
          {product.specs && (
            <p className="mt-4 font-display text-sm tabular-nums text-foam-faint">
              {product.specs.abv}% ABV · {product.specs.ibu} IBU · {product.specs.volumeMl} ml
            </p>
          )}
          {beer && (
            <Link
              href={pathFor(locale, "beer", beer.slug)}
              className="mt-3 inline-flex min-h-11 items-center self-start text-sm text-gold underline-offset-4 hover:underline"
            >
              {t.shop.beerLink(beer.name)}
            </Link>
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-6">
            <span className={`font-display tabular-nums ${price ? "text-2xl text-foam" : "text-sm text-foam-muted"}`}>
              {available ? (price ?? t.shop.priceTbd) : ""}
            </span>
            {soldOut ? (
              <span className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-5 text-sm text-foam-muted">
                {t.shop.soldOut}
              </span>
            ) : available && !price ? (
              <DmButton message={dmMessage ?? t.instagram.askPriceMessage(product.name)}>
                {dmMessage ? t.shop.mix.dm : t.instagram.askPrice}
              </DmButton>
            ) : available ? (
              <button
                data-magnetic
                type="button"
                onClick={(e) => {
                  add(product.id, 1, mix ?? undefined);
                  const bottles = root.current?.querySelectorAll("[data-bottle]");
                  flyToCart(bottles?.length ? bottles[bottles.length - 1] : e.currentTarget, product.image?.src);
                  setAdded(true);
                  onAdded?.();
                }}
                disabled={atMax && !added}
                aria-label={
                  mixIncomplete && !added
                    ? `${product.name}: ${t.shop.mix.missing(product.mix!.size - (mix ? mixCount(mix) : 0))}`
                    : atMax && !added
                      ? `${product.name}: ${t.cart.maxReached}`
                      : t.shop.addAria(product.name)
                }
                className={`inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-md px-5 font-semibold transition-[background-color,box-shadow,color] duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
                  added ? "bg-foam text-ink" : "bg-gold text-ink hover:bg-gold-soft hover:shadow-gold-glow"
                }`}
              >
                {added ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
                <span aria-live="polite">{added ? t.shop.added : t.shop.add}</span>
              </button>
            ) : (
              <span className="inline-flex min-h-12 items-center rounded-md border border-dashed border-gold/40 px-5 text-sm text-foam-muted">
                {t.shop.comingSoon}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
