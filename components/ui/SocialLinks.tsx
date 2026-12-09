import { site, type SocialLink } from "@/content/site";
import { FacebookIcon, InstagramGlyph, InstagramIcon } from "@/components/ui/Icons";

const ICON: Record<SocialLink["network"], typeof InstagramIcon> = {
  instagram: InstagramIcon,
  facebook: FacebookIcon,
  tiktok: InstagramIcon,
};

/** Redes desde content/site.ts. Sin URL → se muestran atenuadas con aviso "por confirmar". */
/** `pendingLabel`: texto para redes sin enlace todavía, en el idioma de la página. */
/** `withLabels`: muestra el nombre de la red junto al icono (en el bloque de pedidos). */
export default function SocialLinks({
  className = "",
  pendingLabel,
  withLabels = false,
}: {
  className?: string;
  pendingLabel: string;
  withLabels?: boolean;
}) {
  return (
    <ul className={`flex ${withLabels ? "flex-col gap-2" : "gap-3"} ${className}`}>
      {site.social.map((s) => {
        const Icon = ICON[s.network];
        const cls =
          "grid size-11 place-items-center rounded-full border transition-colors duration-200";
        return (
          <li key={s.network} className={withLabels ? "flex items-center gap-3" : undefined}>
            {s.url ? (
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={s.label}
                className={`${cls} border-gold/30 text-foam hover:border-gold hover:text-gold-soft`}
              >
                {s.network === "instagram" ? <InstagramGlyph className="size-6" /> : <Icon className="size-5" />}
              </a>
            ) : (
              <span
                title={`${s.label}: ${pendingLabel}`}
                aria-label={`${s.label}: ${pendingLabel}`}
                role="img"
                className={`${cls} border-dashed border-foam/20 text-foam-faint`}
              >
                <Icon className="size-5" />
              </span>
            )}
            {withLabels && (
              <span className={`font-display text-2xl font-light ${s.url ? "text-foam" : "text-foam-muted"}`}>
                {s.label}
                {!s.url && <span className="ml-2 font-sans text-sm text-foam-faint">{pendingLabel}</span>}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
