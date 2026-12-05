import type { Metadata } from "next";
import LegalPage from "@/components/ui/LegalPage";
import { salesTerms } from "@/content/legal";

export const metadata: Metadata = {
  title: salesTerms.title,
  description: "Precios, pagos, entregas, cancelaciones y venta solo a mayores de edad.",
};

export default function TermsPage() {
  return <LegalPage doc={salesTerms} />;
}
