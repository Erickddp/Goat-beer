import type { Metadata } from "next";
import ShopPage from "@/components/pages/ShopPage";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { pageAlternates } from "@/lib/seo/metadata";

const t = getDictionary("es");

export const metadata: Metadata = {
  // El layout agrega " · Drunk G.O.A.T. Brewery".
  title: t.shop.eyebrow,
  description: t.meta.shopDescription,
  alternates: pageAlternates("es", "shop"),
};

export default function Page() {
  return <ShopPage locale="es" />;
}
