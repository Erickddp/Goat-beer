import PourSequence from "@/components/hero/PourSequence";
import Story from "@/components/sections/Story";
import CraveSection from "@/components/sections/CraveSection";
import Specs from "@/components/sections/Specs";
import Tasting from "@/components/sections/Tasting";
import Ingredients from "@/components/sections/Ingredients";
import Pairing from "@/components/sections/Pairing";
import FlavorsSection from "@/components/sections/FlavorsSection";
import Shop from "@/components/sections/Shop";
import ReviewsSection from "@/components/sections/ReviewsSection";
import InstagramSection from "@/components/sections/InstagramSection";
import Order from "@/components/sections/Order";
import Curtains from "@/components/ui/Curtains";
import { site } from "@/content/site";
import { siteUrl } from "@/lib/config";
import { LOCALE_META, pathFor, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { businessJsonLd, ldJson, websiteJsonLd } from "@/lib/seo/jsonld";

/** One-page del home. La ruta de cada idioma solo pone metadata y el `locale`. */
export default function HomePage({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const lang = { inLanguage: LOCALE_META[locale].htmlLang, description: t.site.description, homePath: pathFor(locale, "home") };
  return (
    <main id="contenido" className="flex-1">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: ldJson([businessJsonLd(site, siteUrl(), undefined, lang), websiteJsonLd(site, siteUrl(), lang)]) }}
      />
      <Curtains />
      <PourSequence />

      {/* Primero se antoja y se compra; la historia y los detalles van después. */}
      <CraveSection />
      <Shop locale={locale} />
      <FlavorsSection locale={locale} />
      <Story />
      <Specs />
      <Tasting />
      <Ingredients />
      <Pairing />
      <ReviewsSection locale={locale} />
      <InstagramSection />
      <Order />
    </main>
  );
}
