"use client";

import Image from "next/image";
import { useId, useState } from "react";
import type { Api } from "./styles";

export interface UploadedImage {
  src: string;
  alt: string;
  width: number;
  height: number;
}

/** Lado mayor con el que se guarda la foto: suficiente para pantallas retina y ligera para el celular. */
const MAX_SIDE = 2000;
const MAX_BYTES = 3_800_000;

/**
 * Reduce la foto en el navegador (WebP, lado mayor 2000 px) antes de subirla: las fotos del celular
 * pesan 5–12 MB y Vercel acepta 4.5 MB por petición. Si ya es chica, se sube tal cual (conserva PNG transparente).
 */
async function prepare(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error("No se pudo leer la foto. Usa PNG, JPG o WebP.");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size <= MAX_BYTES) {
    bmp.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  for (const q of [0.88, 0.8, 0.7]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", q));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("La foto sigue pesando demasiado. Prueba con otra más chica.");
}

/** Foto de una cerveza o presentación: vista previa, subir/cambiar y quitar. Devuelve la imagen lista para guardar. */
export default function ImageUpload({
  api,
  folder,
  name,
  value,
  defaultAlt,
  onChange,
  inheritedLabel,
}: {
  api: Api;
  folder: "beers" | "products";
  name: string;
  value: UploadedImage | null;
  defaultAlt: string;
  onChange(img: UploadedImage | null): void;
  /** Texto cuando no hay foto propia (p. ej. "Usa la foto de la cerveza"). */
  inheritedLabel?: string;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const blob = await prepare(file);
      const form = new FormData();
      form.set("file", blob, file.name);
      form.set("folder", folder);
      form.set("name", name);
      const r = await api<{ src: string; width: number; height: number }>("/api/admin/uploads", { method: "POST", body: form });
      onChange({ src: r.src, width: r.width, height: r.height, alt: value?.alt || defaultAlt });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="flex items-start gap-4">
      <div className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-md border border-foam/10 bg-ink/60">
        {value ? (
          <Image src={value.src} alt={value.alt} fill sizes="96px" className="object-contain" />
        ) : (
          <span className="px-2 text-center text-xs text-foam-faint">{inheritedLabel ?? "Sin foto"}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <label htmlFor={id} className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-gold/40 px-3 text-sm text-gold hover:border-gold">
          {busy ? "Subiendo…" : value ? "Cambiar foto" : "Subir foto"}
        </label>
        <input
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
        {value && (
          <>
            <button type="button" onClick={() => onChange(null)} className="ml-3 min-h-11 cursor-pointer text-sm text-foam-muted hover:text-ruby-bright">
              Quitar
            </button>
            <label className="block text-xs text-foam-muted">
              Descripción de la foto (accesibilidad)
              <input
                className="mt-1 block w-full rounded-md border border-foam/15 bg-ink/60 px-2 py-1.5 text-sm text-foam focus:border-gold focus:outline-none"
                maxLength={200}
                value={value.alt}
                onChange={(e) => onChange({ ...value, alt: e.target.value })}
              />
            </label>
          </>
        )}
        <p className="text-xs text-foam-faint">PNG, JPG o WebP. Se ajusta sola antes de subir.</p>
        {error && (
          <p role="alert" className="text-sm text-ruby-bright">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
