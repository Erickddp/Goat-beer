import type { Metadata } from "next";
import NotFoundView from "@/components/pages/NotFoundView";
import { getDictionary } from "@/lib/i18n/dictionaries";

export const metadata: Metadata = { title: getDictionary("en").meta.notFoundTitle, robots: { index: false } };

export default function NotFound() {
  return <NotFoundView locale="en" />;
}
