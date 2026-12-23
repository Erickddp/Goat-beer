"use client";

import { useState, type ReactNode } from "react";
import { InstagramGlyph } from "@/components/ui/Icons";
import { instagram } from "@/content/instagram";
import { copyText } from "@/lib/clipboard";
import { useT } from "@/lib/i18n/client";

const LOOK = {
  pill: "bg-[linear-gradient(100deg,#F58529_0%,#DD2A7B_45%,#8134AF_75%,#515BD4_100%)] text-white shadow-[0_10px_30px_-10px_rgb(221_42_123/0.7)] hover:-translate-y-0.5",
  outline: "border border-foam/25 text-foam hover:border-[#E1306C]",
} as const;

/**
 * Abre el DM de Instagram con el mensaje ya copiado (Instagram no deja prellenar un DM).
 * Si el navegador no permite copiar, muestra el mensaje para copiarlo a mano.
 */
export default function DmButton({
  message,
  variant = "outline",
  className = "",
  children,
}: {
  message: string;
  variant?: keyof typeof LOOK;
  className?: string;
  children: ReactNode;
}) {
  const t = useT();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className={className}>
      <a
        href={instagram.dmUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => void copyText(message).then((ok) => setState(ok ? "copied" : "failed"))}
        className={`flex min-h-12 w-full items-center justify-center gap-2.5 rounded-md px-5 font-semibold transition-[transform,border-color] duration-200 ${LOOK[variant]}`}
      >
        <InstagramGlyph className="size-5 shrink-0" />
        {children}
      </a>
      <div role="status" className="text-center text-sm text-foam-muted">
        {state === "copied" && <p className="mt-2">{t.instagram.copied}</p>}
        {state === "failed" && (
          <>
            <p className="mt-2">{t.instagram.copyFailed}</p>
            <p className="mt-1 select-all whitespace-pre-line rounded-md bg-ink/40 px-3 py-2 text-left text-foam">{message}</p>
          </>
        )}
      </div>
    </div>
  );
}
