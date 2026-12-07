import type { ReactNode } from "react";

interface SectionHeaderProps {
  title: ReactNode;
  /** Id del h2, para aria-labelledby de la sección */
  id: string;
  /** Una línea de contexto debajo del titular (opcional). */
  lede?: ReactNode;
  className?: string;
  titleClassName?: string;
}

/**
 * Titular de sección. Sin eyebrow numerado: las secciones del home no son una secuencia,
 * y el titular ya dice de qué trata. Cada sección anima su propio titular (`data-title`).
 */
export default function SectionHeader({ title, id, lede, className = "", titleClassName = "" }: SectionHeaderProps) {
  return (
    <header className={className}>
      <h2
        id={id}
        data-title
        className={`font-display text-display-lg font-light text-balance text-foam ${titleClassName}`}
      >
        {title}
      </h2>
      {lede && <p className="mt-6 max-w-[38ch] text-lg text-foam-muted">{lede}</p>}
    </header>
  );
}
