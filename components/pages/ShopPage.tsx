import ShopGrid from "@/components/shop/ShopGrid";
import Order from "@/components/sections/Order";
import { BarrelIcon, SnowIcon, TruckIcon } from "@/components/ui/Icons";
import { getStorefront } from "@/lib/catalog/server";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";

const PERK_ICONS = [TruckIcon, SnowIcon, BarrelIcon];

/** Tienda completa (/tienda, /en/shop). */
export default async function ShopPage({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const { beers, products } = await getStorefront(locale);
  return (
    <main id="contenido" className="flex-1">
      <section aria-labelledby="tienda-title" className="relative overflow-hidden pb-section pt-28 md:pt-44">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-0 size-[60rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ruby/40 blur-[140px]"
        />
        <div className="relative mx-auto max-w-site px-gutter">
          <p className="mb-5 flex items-center gap-3 text-eyebrow text-gold">
            <span aria-hidden className="h-px w-10 bg-gold-deep" />
            {t.shop.eyebrow}
          </p>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <h1 id="tienda-title" className="max-w-3xl font-display text-display-lg font-light text-balance">
              {t.shop.pageTitle}
            </h1>
            <p className="max-w-md text-lg text-foam-muted">{t.shop.pageIntro}</p>
          </div>

          {/* Celular: una sola tarjeta con filas (cabe en media pantalla); desde sm, tres columnas. */}
          <ul className="mt-10 divide-y divide-foam/10 rounded-lg border border-gold/10 bg-stout/50 sm:mt-12 sm:grid sm:grid-cols-3 sm:gap-3 sm:divide-y-0 sm:rounded-none sm:border-0 sm:bg-transparent">
            {t.shop.perks.map((perk, i) => {
              const Icon = PERK_ICONS[i];
              return (
                <li key={perk.title} className="flex items-center gap-4 px-4 py-3.5 sm:rounded-lg sm:border sm:border-gold/10 sm:bg-stout/50 sm:p-5">
                  <Icon className="size-6 shrink-0 text-gold sm:size-7" />
                  <div>
                    <p className="font-display text-lg text-foam">{perk.title}</p>
                    <p className="text-sm text-foam-muted">{perk.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-10 sm:mt-14">
            <h2 className="sr-only">{t.shop.productsHeading}</h2>
            <ShopGrid beers={beers} products={products} />
          </div>
        </div>
      </section>

      <Order />
    </main>
  );
}
