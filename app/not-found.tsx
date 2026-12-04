import Link from "next/link";

export const metadata = { title: "No encontrada", robots: { index: false } };

/** 404 con la marca. */
export default function NotFound() {
  return (
    <main id="contenido" className="flex flex-1 items-center">
      <section className="mx-auto max-w-xl px-gutter py-section text-center">
        <p className="font-display text-display-xl font-light text-gold/80">404</p>
        <h1 className="mt-4 font-display text-display-md font-light">Esta página se fue por pechitas</h1>
        <p className="mt-6 text-lg text-foam-muted">
          No encontramos lo que buscas. Si llegaste desde un enlace de pedido, revisa que esté completo.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link
            href="/tienda"
            className="inline-flex min-h-12 items-center rounded-md bg-gold px-6 font-semibold text-ink transition-colors hover:bg-gold-soft"
          >
            Ir a la tienda
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-12 items-center rounded-md border border-foam/20 px-6 text-foam transition-colors hover:border-gold/60"
          >
            Volver al inicio
          </Link>
        </div>
      </section>
    </main>
  );
}
