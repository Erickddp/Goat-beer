"use client";

import { useSectionMotion } from "@/lib/useSectionMotion";
import { useRef } from "react";
import Image from "next/image";
import { gsap, SplitText } from "@/lib/gsap";
import SocialLinks from "@/components/ui/SocialLinks";
import InstagramLink from "@/components/ui/InstagramLink";
import { PinIcon, WhatsAppIcon } from "@/components/ui/Icons";
import { site, whatsappUrl } from "@/content/site";
import { useT } from "@/lib/i18n/client";

/**
 * 10 · Dónde comprar / Pedidos
 * Entrada: "salpicadura" — la foto del splash entra girando y escalando con el
 * scroll, como si la botella cayera en cuadro; el titular se escribe por letras.
 */
export default function Order() {
  const t = useT();
  const root = useRef<HTMLElement>(null);
  const wa = whatsappUrl();

  useSectionMotion(root, (q) => {
        gsap.fromTo(
          q("[data-splash]"),
          { scale: 1.35, rotation: -8 },
          {
            scale: 1,
            rotation: 0,
            ease: "none",
            scrollTrigger: { trigger: root.current, start: "top bottom", end: "center center", scrub: true },
          },
        );
        SplitText.create(q("[data-order-title]"), {
          type: "chars,words",
          mask: "chars",
          autoSplit: true,
          onSplit: (self) =>
            gsap.from(self.chars, {
              yPercent: 100,
              duration: 0.9,
              stagger: 0.025,
              ease: "expo.out",
              scrollTrigger: { trigger: self.elements[0], start: "top 85%" },
            }),
        });
        gsap.from(q("[data-order-fade]"), {
          opacity: 0,
          y: 24,
          stagger: 0.1,
          scrollTrigger: { trigger: q("[data-order-title]")[0], start: "top 80%" },
        });
  });

  const ctaCls =
    "inline-flex min-h-14 items-center justify-center gap-3 rounded-md px-8 text-lg font-semibold";

  return (
    <section ref={root} id="pedidos" aria-labelledby="order-title" className="theme-dark cv-auto relative overflow-hidden bg-ink py-section">
      <div aria-hidden className="absolute inset-0 opacity-45">
        <div data-splash className="relative size-full">
          <Image src="/media/splash.png" alt="" fill sizes="100vw" className="object-cover" />
        </div>
      </div>
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-ink via-ink/70 to-ink" />

      <div className="relative mx-auto flex max-w-site flex-col items-center px-gutter text-center">
        <h2
          id="order-title"
          data-order-title
          className="max-w-4xl font-display text-display-lg font-light text-balance text-foam"
        >
          {t.order.title}
        </h2>
        <p data-order-fade className="mt-6 max-w-xl text-lg text-foam-muted">
          {t.order.body}
        </p>

        {/* Instagram es el canal que mueve el negocio: va primero. WhatsApp aparece en cuanto haya número. */}
        <div data-order-fade className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
          <InstagramLink variant="pill" to="dm" label={t.order.instagramCta} />
          {wa && (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              className={`${ctaCls} border border-gold/50 text-foam transition-colors duration-200 hover:border-gold`}
            >
              <WhatsAppIcon className="size-6 text-gold" />
              {t.order.whatsappCta}
            </a>
          )}
        </div>
        <p data-order-fade className="mt-4 text-sm text-foam-faint">
          {t.order.instagramHint}
        </p>

        {/* Zona y redes: dos datos, sin cajas; los separa una sola línea dorada. */}
        <dl data-order-fade className="mt-20 grid w-full max-w-5xl gap-10 text-left sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-3 lg:gap-0">
          <div className="sm:pr-10">
            <dt className="flex items-center gap-2 text-eyebrow text-foam-muted">
              <PinIcon className="size-4 text-gold" />
              {t.order.deliveryZone}
            </dt>
            <dd className="mt-3">
              <span className="block font-display text-3xl font-light text-foam">{site.delivery.zones.join(", ")}</span>
              <span className="mt-2 block text-foam-muted">{t.site.deliveryNotes}</span>
            </dd>
          </div>
          {site.onTap.length > 0 && (
            <div className="sm:border-l sm:border-gold/25 sm:pl-10 lg:pr-10">
              <dt className="text-eyebrow text-foam-muted">{t.order.onTap}</dt>
              <dd className="mt-3 space-y-2">
                {site.onTap.map((place) => (
                  <span key={place.name} className="block">
                    {place.instagram ? (
                      <a
                        href={place.instagram}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-display text-3xl font-light text-foam underline-offset-4 hover:underline"
                      >
                        {place.name}
                      </a>
                    ) : (
                      <span className="font-display text-3xl font-light text-foam">{place.name}</span>
                    )}
                    <span className="mt-2 block text-foam-muted">{t.order.onTapNote}</span>
                  </span>
                ))}
              </dd>
            </div>
          )}
          <div className="lg:border-l lg:border-gold/25 lg:pl-10">
            <dt className="text-eyebrow text-foam-muted">{t.order.follow}</dt>
            <dd className="mt-3">
              <SocialLinks withLabels pendingLabel={t.order.socialPending} />
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
