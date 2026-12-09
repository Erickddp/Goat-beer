import type { Metadata } from "next";
import LegalPage from "@/components/ui/LegalPage";
import { salesRulesDoc } from "@/content/compliance";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { pageAlternates } from "@/lib/seo/metadata";

const doc = salesRulesDoc("en");

export const metadata: Metadata = {
  title: doc.title,
  alternates: pageAlternates("en", "rules"),
  description: getDictionary("en").meta.rulesDescription,
};

export default function Page() {
  return <LegalPage doc={doc} locale="en" />;
}
