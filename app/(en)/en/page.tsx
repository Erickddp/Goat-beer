import type { Metadata } from "next";
import HomePage from "@/components/pages/HomePage";
import { pageAlternates } from "@/lib/seo/metadata";

export const metadata: Metadata = { alternates: pageAlternates("en", "home") };

export default function Page() {
  return <HomePage locale="en" />;
}
