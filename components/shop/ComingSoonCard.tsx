import Image from "next/image";
import Link from "next/link";

/**
 * Tarjeta compacta de una cerveza que todavía no sale: silueta + nombre, en horizontal.
 * En celular ocupa ~120px en vez de una pantalla entera, así lo que sí se vende queda arriba y a mano.
 */
export default function ComingSoonCard({
  name,
  style,
  description,
  href,
  badge,
  photo,
}: {
  name: string;
  style?: string;
  description?: string;
  href?: string;
  badge: string;
  /** Foto real de la botella, si ya la hay; si no, silueta con "?". */
  photo?: { src: string; alt: string } | null;
}) {
  const body = (
    <>
      <div
        aria-hidden
        className="theme-dark relative grid w-20 shrink-0 place-items-center self-stretch overflow-hidden rounded-md bg-ink bg-[radial-gradient(ellipse_at_50%_80%,rgb(212_165_55/0.2),transparent_65%)] sm:w-24"
      >
        {photo ? (
          <Image src={photo.src} alt="" fill sizes="96px" className="object-cover" />
        ) : (
          <>
        <div className="relative h-[78%]" style={{ aspectRatio: "1 / 3" }}>
          <Image
            src="/media/_derived/bottle-cutout.png"
            alt=""
            fill
            sizes="48px"
            className="object-contain opacity-40 blur-[1px] grayscale"
          />
        </div>
        <span className="absolute inset-0 grid place-items-center font-display text-3xl font-light italic text-gold motion-safe:animate-[soon-breathe_3.2s_ease-in-out_infinite] group-hover:text-gold-soft">?</span>
          </>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col py-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {style && <p className="text-sm text-foam-faint">{style}</p>}
            <h3 className="font-display text-xl text-foam transition-colors group-hover:text-gold">{name}</h3>
          </div>
          <span className="shrink-0 rounded-pill border border-gold/40 px-2.5 py-0.5 text-xs text-gold">{badge}</span>
        </div>
        {description && <p className="mt-1.5 line-clamp-2 text-sm text-foam-muted">{description}</p>}
      </div>
    </>
  );
  const cls =
    "group flex min-h-28 gap-4 rounded-lg border border-foam/10 bg-stout/60 p-3 pr-4 transition-[border-color,background-color,transform] duration-200 active:scale-[0.98]";
  return href ? (
    <Link href={href} className={`${cls} hover:border-gold/40`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
