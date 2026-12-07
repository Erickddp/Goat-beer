import type { Metadata } from "next";
import LegalPage from "@/components/ui/LegalPage";
import { privacyNotice } from "@/content/legal";

export const metadata: Metadata = {
  title: privacyNotice.title,
  alternates: { canonical: "/aviso-de-privacidad" },
  description: "Qué datos pedimos al comprar, para qué los usamos y cómo ejercer tus derechos ARCO.",
};

export default function PrivacyPage() {
  return <LegalPage doc={privacyNotice} />;
}
