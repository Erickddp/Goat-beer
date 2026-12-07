import type { Metadata } from "next";
import AdminClient from "./AdminClient";

export const metadata: Metadata = {
  title: "Pedidos (negocio)",
  robots: { index: false, follow: false },
};

/** Panel del negocio: ver pedidos y cambiar su estado. Protegido con ADMIN_TOKEN (vía /api/admin). */
export default function AdminPage() {
  return (
    <main id="contenido" className="flex-1">
      <section className="mx-auto max-w-5xl px-gutter pb-section pt-32 md:pt-40">
        <AdminClient />
      </section>
    </main>
  );
}
