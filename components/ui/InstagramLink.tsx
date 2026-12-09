import { InstagramGlyph } from "@/components/ui/Icons";
import { instagram } from "@/content/instagram";

/**
 * Enlace a Instagram con el logo a color.
 * - `icon`: botón redondo para el header (44 px).
 * - `pill`: botón con degradado de Instagram (llamado principal).
 * - `outline`: botón secundario con borde.
 */
export default function InstagramLink({
  variant,
  to = "profile",
  label,
  className = "",
  children,
}: {
  variant: "icon" | "pill" | "outline";
  to?: "profile" | "dm";
  label: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const href = to === "dm" ? instagram.dmUrl : instagram.profileUrl;
  const common = { href, target: "_blank", rel: "noopener noreferrer" } as const;

  if (variant === "icon") {
    return (
      <a
        {...common}
        aria-label={label}
        title={`@${instagram.handle}`}
        className={`group grid size-11 place-items-center rounded-full border border-foam/20 transition-[border-color,transform] duration-200 hover:scale-105 hover:border-[#E1306C] ${className}`}
      >
        <InstagramGlyph className="size-6 transition-transform duration-300 group-hover:rotate-[-8deg]" />
      </a>
    );
  }

  const base =
    "group inline-flex min-h-14 items-center whitespace-nowrap justify-center gap-3 rounded-md px-7 text-lg font-semibold transition-[transform,box-shadow,background-color,border-color] duration-200 hover:-translate-y-0.5";
  const look =
    variant === "pill"
      ? "bg-[linear-gradient(100deg,#F58529_0%,#DD2A7B_45%,#8134AF_75%,#515BD4_100%)] text-white shadow-[0_10px_30px_-10px_rgb(221_42_123/0.7)] hover:shadow-[0_16px_40px_-10px_rgb(221_42_123/0.85)]"
      : "border border-foam/25 text-foam hover:border-[#E1306C]";
  return (
    <a {...common} className={`${base} ${look} ${className}`}>
      {variant === "pill" ? (
        <span className="grid size-8 place-items-center rounded-lg bg-white/15">
          <InstagramGlyph className="size-6" />
        </span>
      ) : (
        <InstagramGlyph className="size-6" />
      )}
      {children ?? label}
    </a>
  );
}
