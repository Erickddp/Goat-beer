"use client";

import { useId, useState } from "react";
import Image from "next/image";
import { CameraIcon, CloseIcon } from "@/components/ui/Icons";
import { shrinkToJpeg } from "@/lib/media/shrink-image";
import { useT } from "@/lib/i18n/client";

const SIZES = {
  photo: { maxSide: 1200, maxBytes: 450_000, minSide: 200 },
  avatar: { maxSide: 256, maxBytes: 80_000, minSide: 64, square: true },
};

/** Foto opcional de la reseña: la de la cerveza (ancha) o la de perfil (redonda). Se reduce en el celular. */
export default function PhotoField({
  kind,
  value,
  error,
  onChange,
}: {
  kind: "photo" | "avatar";
  value: string | null;
  error?: string;
  onChange(src: string | null): void;
}) {
  const r = useT().reviewForm;
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const avatar = kind === "avatar";
  const label = avatar ? r.avatar : r.photo;

  const pick = async (file: File) => {
    setBusy(true);
    setFailed(false);
    try {
      const img = await shrinkToJpeg(file, SIZES[kind]);
      if (Math.min(img.width, img.height) < SIZES[kind].minSide) throw new Error("small");
      onChange(img.src);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const message = failed ? r.photoError : error;
  return (
    <div className={avatar ? "shrink-0" : "mt-5"}>
      <div className={`relative ${avatar ? "size-16" : ""}`}>
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="peer sr-only"
          disabled={busy}
          aria-describedby={message ? `${id}-error` : undefined}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void pick(f);
          }}
        />
        <label
          htmlFor={id}
          className={`relative flex cursor-pointer items-center justify-center overflow-hidden border border-dashed border-gold/50 bg-ink/60 text-gold transition-colors hover:border-gold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold ${
            avatar ? "size-16 rounded-full" : value ? "aspect-[4/3] w-full rounded-md" : "min-h-24 w-full gap-3 rounded-md px-4 text-left"
          }`}
        >
          {value ? (
            <>
              <Image src={value} alt="" fill unoptimized className="object-cover" />
              <span className="sr-only">{`${label}: ${r.photoChange}`}</span>
            </>
          ) : (
            <>
              <CameraIcon className={`size-7 shrink-0 ${busy ? "motion-safe:animate-pulse" : ""}`} />
              {avatar ? (
                <span className="sr-only">{label}</span>
              ) : (
                <span>
                  <span className="block font-semibold">{busy ? r.photoBusy : label}</span>
                  <span className="block text-sm text-foam-muted">{r.photoHint}</span>
                </span>
              )}
            </>
          )}
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={`${r.photoRemove}: ${label}`}
            className={`absolute grid cursor-pointer place-items-center rounded-full bg-night/80 text-paper ${avatar ? "-right-3 -top-3 size-8" : "right-2 top-2 size-11"}`}
          >
            <CloseIcon className={avatar ? "size-4" : "size-5"} />
          </button>
        )}
      </div>
      {message && (
        <p id={`${id}-error`} role="alert" className={`mt-1 text-sm text-ruby-bright ${avatar ? "max-w-32" : ""}`}>
          {message}
        </p>
      )}
    </div>
  );
}
