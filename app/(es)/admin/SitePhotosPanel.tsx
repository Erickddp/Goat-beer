"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { shrinkToJpeg } from "@/lib/media/shrink-image";
import { input, saveBtn, type Api, type OnSaved } from "./styles";

/**
 * Fotos de la portada (GET/POST /api/admin/site-photos, PATCH/DELETE /api/admin/site-photos/[id]).
 * Dos secciones: la galería y "Así se sirve". Mientras una no tenga fotos aquí, la portada usa las que vienen con el sitio.
 */
type Section = "gallery" | "crave";

interface Photo {
  id: string;
  section: Section;
  alt: string;
  title: string | null;
  body: string | null;
  hidden: boolean;
  width: number;
  height: number;
}

const SECTIONS: { id: Section; label: string; help: string }[] = [
  { id: "gallery", label: "Galería", help: "Las fotos de «La cabra también posa». Cada una se abre en grande." },
  { id: "crave", label: "Así se sirve", help: "Las fotos que pasan al bajar la portada, cada una con su frase. Lo ideal son tres, verticales." },
];

/** Lo que el servidor acepta: lado mayor 1600 px y 700 KB. */
const SHRINK = { maxSide: 1600, maxBytes: 680_000 };

function AddPhoto({ api, section, onDone }: { api: Api; section: Section; onDone: OnSaved }) {
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const shrunk = await shrinkToJpeg(file, SHRINK).catch(() => {
        throw new Error("No se pudo leer la foto. Usa JPG, PNG o WebP.");
      });
      await api("/api/admin/site-photos", { method: "POST", body: JSON.stringify({ section, photo: shrunk.src, alt, title, body }) });
      setFile(null);
      setAlt("");
      setTitle("");
      setBody("");
      onDone("Foto subida");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-dashed border-gold/40 p-4">
      <label htmlFor={`${id}-file`} className="block text-sm font-semibold text-foam">
        Subir foto
      </label>
      <input
        id={`${id}-file`}
        key={file ? "con" : "sin"}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="mt-2 block w-full text-sm text-foam-muted file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-md file:border-0 file:bg-gold/15 file:px-4 file:text-foam"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      {file && (
        <div className="mt-3 space-y-3">
          {section === "crave" && (
            <>
              <label className="block text-sm text-foam-muted">
                Frase grande
                <input className={input} maxLength={60} placeholder="De barril." value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="block text-sm text-foam-muted">
                Renglón de abajo (opcional)
                <input className={input} maxLength={160} value={body} onChange={(e) => setBody(e.target.value)} />
              </label>
            </>
          )}
          <label className="block text-sm text-foam-muted">
            Qué se ve en la foto
            <input className={input} maxLength={200} placeholder="Tarro de cerveza dorada sobre la barra" value={alt} onChange={(e) => setAlt(e.target.value)} />
          </label>
          <button type="button" className={saveBtn} disabled={busy || alt.trim().length < 3 || (section === "crave" && !title.trim())} onClick={submit}>
            {busy ? "Subiendo…" : "Guardar foto"}
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-ruby-bright">{error}</p>}
    </div>
  );
}

function PhotoRow({ api, photo, first, last, onDone }: { api: Api; photo: Photo; first: boolean; last: boolean; onDone: OnSaved }) {
  const [alt, setAlt] = useState(photo.alt);
  const [title, setTitle] = useState(photo.title ?? "");
  const [body, setBody] = useState(photo.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = alt.trim() !== photo.alt || title.trim() !== (photo.title ?? "") || body.trim() !== (photo.body ?? "");

  const send = async (init: RequestInit, what: string) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/site-photos/${photo.id}`, init);
      onDone(what);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const patch = (b: Record<string, unknown>, what: string) => send({ method: "PATCH", body: JSON.stringify(b) }, what);
  const small = "min-h-10 cursor-pointer rounded-md border border-foam/20 px-3 text-sm text-foam hover:border-gold/60 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <li className={`flex flex-col gap-4 rounded-lg border border-foam/10 bg-stout/60 p-3 sm:flex-row ${photo.hidden ? "opacity-60" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ruta del panel con sesión; next/image no manda la cookie */}
      <img
        src={`/api/admin/site-photos/${photo.id}`}
        alt={photo.alt}
        width={photo.width}
        height={photo.height}
        loading="lazy"
        className="h-40 w-full rounded-md object-cover sm:h-32 sm:w-32 sm:shrink-0"
      />
      <div className="min-w-0 flex-1 space-y-2">
        {photo.section === "crave" && (
          <>
            <input aria-label="Frase grande" className={input} maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />
            <input aria-label="Renglón de abajo" className={input} maxLength={160} placeholder="Renglón de abajo (opcional)" value={body} onChange={(e) => setBody(e.target.value)} />
          </>
        )}
        <input aria-label="Qué se ve en la foto" className={input} maxLength={200} value={alt} onChange={(e) => setAlt(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {dirty && (
            <button type="button" className={`${small} border-gold bg-gold/15`} disabled={busy || alt.trim().length < 3} onClick={() => patch({ alt, title, body }, "Texto guardado")}>
              Guardar texto
            </button>
          )}
          <button type="button" className={small} disabled={busy || first} aria-label="Subir un lugar" onClick={() => patch({ move: "up" }, "Orden guardado")}>
            ↑
          </button>
          <button type="button" className={small} disabled={busy || last} aria-label="Bajar un lugar" onClick={() => patch({ move: "down" }, "Orden guardado")}>
            ↓
          </button>
          <button type="button" className={small} disabled={busy} onClick={() => patch({ hidden: !photo.hidden }, photo.hidden ? "Foto visible" : "Foto oculta")}>
            {photo.hidden ? "Mostrar" : "Ocultar"}
          </button>
          <button
            type="button"
            className={`${small} text-ruby-bright`}
            disabled={busy}
            onClick={() => window.confirm("¿Borrar esta foto para siempre?") && send({ method: "DELETE" }, "Foto borrada")}
          >
            Borrar
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-ruby-bright">{error}</p>}
      </div>
    </li>
  );
}

export default function SitePhotosPanel({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [data, setData] = useState<{ photos: Photo[]; limits: Record<Section, number> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ photos: Photo[]; limits: Record<Section, number> }>("/api/admin/site-photos").then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  }, [api]);
  useEffect(load, [load, reloadKey]);

  const done: OnSaved = (what) => {
    setNotice(what ?? "Guardado");
    load();
  };

  return (
    <div className="mt-8 space-y-10">
      <p className="max-w-2xl text-sm text-foam-muted">
        Aquí cambias las fotos de la portada sin tocar nada más. Se achican solas al subirlas. Los cambios tardan unos minutos en verse en la página.
      </p>
      {notice && (
        <p role="status" className="rounded-md border border-gold/40 bg-gold/10 px-4 py-2 text-sm text-foam">
          {notice}
        </p>
      )}
      {error && <p role="alert" className="text-sm text-ruby-bright">{error}</p>}
      {SECTIONS.map((s) => {
        const photos = data?.photos.filter((p) => p.section === s.id) ?? [];
        const limit = data?.limits[s.id] ?? 0;
        return (
          <section key={s.id} aria-label={s.label}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-2xl font-light text-foam">{s.label}</h2>
              {data && (
                <p className="text-sm text-foam-muted">
                  {photos.length} de {limit} fotos
                </p>
              )}
            </div>
            <p className="mt-1 text-sm text-foam-muted">{s.help}</p>
            {data && photos.length === 0 && (
              <p className="mt-3 rounded-md bg-stout/60 px-4 py-3 text-sm text-foam-muted">
                Todavía no subes fotos aquí: la portada muestra las que vienen con el sitio. Al subir la primera, se muestran solo las tuyas.
              </p>
            )}
            <ul className="mt-4 space-y-3">
              {photos.map((p, i) => (
                <PhotoRow key={`${p.id}:${p.alt}:${p.title}:${p.body}`} api={api} photo={p} first={i === 0} last={i === photos.length - 1} onDone={done} />
              ))}
            </ul>
            {data && photos.length < limit && (
              <div className="mt-4">
                <AddPhoto api={api} section={s.id} onDone={done} />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
