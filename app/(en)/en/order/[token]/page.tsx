import type { Metadata } from "next";
import OrderPage from "@/components/pages/OrderPage";
import { getDictionary } from "@/lib/i18n/dictionaries";

export const metadata: Metadata = {
  title: getDictionary("en").meta.orderTitle,
  robots: { index: false, follow: false },
};

export default function Page({ params, searchParams }: PageProps<"/en/order/[token]">) {
  return <OrderPage locale="en" token={params.then((p) => p.token)} searchParams={searchParams} />;
}
