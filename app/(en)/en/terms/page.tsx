import type { Metadata } from "next";
import LegalPage from "@/components/ui/LegalPage";
import { legalDoc } from "@/content/legal";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { pageAlternates } from "@/lib/seo/metadata";

const doc = legalDoc("en", "terms");

export const metadata: Metadata = {
  title: doc.title,
  alternates: pageAlternates("en", "terms"),
  description: getDictionary("en").meta.termsDescription,
};

export default function Page() {
  return <LegalPage doc={doc} locale="en" />;
}
