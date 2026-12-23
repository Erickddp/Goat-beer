"use client";

import { useId, useState } from "react";
import { pesosToCents } from "@/lib/catalog/admin-validate";
import { input, saveBtn, slug, type Api, type OnSaved } from "./styles";
import type { Item, Product } from "./CatalogPanel";
import ImageUpload, { type UploadedImage } from "./ImageUpload";
import { translationProgress, type BeerTranslation } from "@/lib/catalog/localize";

/**
 * Cervezas y presentaciones en el panel. Habla con /api/admin/beers[/id] y POST /api/admin/products.
 * Una cerveza (o sabor) tiene ficha y página propias; sus presentaciones son los productos que se venden.
 */

type Status = "available" | "coming-soon" | "hidden";

interface Note {
  id: string;
  title: string;
  body: string;
}

export interface Beer {
  id: string;
  slug: string;
  name: string;
  style: string;
  line: string | null;
  flavor: string | null;
  tastes: string[];
  tone: string | null;
  tagline: string;
  description: string;
  specs: { abv: number; ibu: number; srm: number; volumeMl: number } | null;
  notes: Note[];
  ingredients: Note[];
  pairings: Note[];
  serving: string;
  image: { src: string; alt: string; width: number; height: number } | null;
  status: Status;
  sort_order: number;
  translations?: { en?: BeerTranslation };
  product_ids: string[];
}

const BEER_STATUS: Record<Status, string> = {
  available: "A la venta",
  "coming-soon": "Próximamente",
  hidden: "Oculta",
};

/** Notas como texto: una por renglón, "Título: descripción". */
const notesToText = (n: Note[]) => n.map((x) => (x.body ? `${x.title}: ${x.body}` : x.title)).join("\n");
const textToNotes = (t: string) =>
  t
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(":");
      return i > 0 ? { title: l.slice(0, i).trim(), body: l.slice(i + 1).trim() } : { title: l, body: "" };
    });
const sameNotes = (a: Note[], t: string) => notesToText(a) === notesToText(textToNotes(t) as Note[]);

/** "6,5" y "6.5" valen igual: el teclado del celular en español pone coma. */
const decimal = (s: string) => Number(s.trim().replace(",", "."));

export default function BeersPanel({
  beers,
  products,
  items,
  api,
  onSaved,
}: {
  beers: Beer[];
  products: Product[];
  items: Item[];
  api: Api;
  onSaved: OnSaved;
}) {
  return (
    <section aria-labelledby="cat-beers">
      <h2 id="cat-beers" className="font-display text-2xl font-light">
        Cervezas
      </h2>
      <p className="mt-1 text-sm text-foam-muted">
        Cada cerveza o sabor tiene su ficha y su página. Ocultarla o pasarla a &ldquo;Próximamente&rdquo; deja sin venta
        todas sus presentaciones.
      </p>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {beers.map((b) => (
          <BeerEditor
            key={`${b.id}-${JSON.stringify(b)}`}
            beer={b}
            products={products.filter((p) => p.beer_id === b.id)}
            items={items}
            api={api}
            onSaved={onSaved}
          />
        ))}
        <NewBeer beers={beers} api={api} onSaved={onSaved} />
      </div>
    </section>
  );
}

function BeerEditor({
  beer: b,
  products,
  items,
  api,
  onSaved,
}: {
  beer: Beer;
  products: Product[];
  items: Item[];
  api: Api;
  onSaved: OnSaved;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    name: b.name,
    line: b.line ?? "",
    flavor: b.flavor ?? "",
    style: b.style,
    tastes: (b.tastes ?? []).join(", "),
    tone: b.tone ?? "",
    tagline: b.tagline,
    description: b.description,
    serving: b.serving,
    status: b.status,
    sortOrder: String(b.sort_order),
    abv: String(b.specs?.abv ?? ""),
    ibu: String(b.specs?.ibu ?? ""),
    srm: String(b.specs?.srm ?? ""),
    volumeMl: String(b.specs?.volumeMl ?? "355"),
    notes: notesToText(b.notes),
    ingredients: notesToText(b.ingredients),
    pairings: notesToText(b.pairings),
  });
  const en = b.translations?.en ?? {};
  const [openEn, setOpenEn] = useState(false);
  const [e, setE] = useState({
    name: en.name ?? "",
    style: en.style ?? "",
    tagline: en.tagline ?? "",
    description: en.description ?? "",
    serving: en.serving ?? "",
    notes: notesToText(en.notes ?? []),
    ingredients: notesToText(en.ingredients ?? []),
    pairings: notesToText(en.pairings ?? []),
    imageAlt: en.imageAlt ?? "",
  });
  const setEn = (k: keyof typeof e) => (ev: { target: { value: string } }) => setE((x) => ({ ...x, [k]: ev.target.value }));
  const [image, setImage] = useState<UploadedImage | null>(b.image);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const specsFilled = f.abv !== "" || f.ibu !== "" || f.srm !== "";
  const specs = specsFilled
    ? { abv: decimal(f.abv), ibu: decimal(f.ibu), srm: decimal(f.srm), volumeMl: decimal(f.volumeMl) }
    : null;
  const specsDirty = JSON.stringify(specs) !== JSON.stringify(b.specs ?? null);

  const body: Record<string, unknown> = {};
  if (f.name.trim() !== b.name) body.name = f.name.trim();
  if ((f.line.trim() || null) !== b.line) body.line = f.line.trim() || null;
  if ((f.flavor.trim() || null) !== b.flavor) body.flavor = f.flavor.trim() || null;
  for (const k of ["style", "tagline", "description", "serving"] as const) if (f[k].trim() !== b[k]) body[k] = f[k].trim();
  const tastes = [...new Set(f.tastes.split(",").map((t) => t.trim()).filter(Boolean))];
  if (JSON.stringify(tastes) !== JSON.stringify(b.tastes ?? [])) body.tastes = tastes;
  if ((f.tone || null) !== (b.tone ?? null)) body.tone = f.tone || null;
  if (f.status !== b.status) body.status = f.status;
  if (Number(f.sortOrder) !== b.sort_order && /^-?\d+$/.test(f.sortOrder)) body.sortOrder = Number(f.sortOrder);
  if (specsDirty) body.specs = specs;
  if (JSON.stringify(image) !== JSON.stringify(b.image)) body.image = image && { ...image, alt: image.alt.trim() || `Botella de ${b.name}` };
  for (const k of ["notes", "ingredients", "pairings"] as const) if (!sameNotes(b[k], f[k])) body[k] = textToNotes(f[k]);
  // Inglés: se manda completo si algo cambió (los campos vacíos quedan en español en el sitio).
  const enDirty =
    (["name", "style", "tagline", "description", "serving", "imageAlt"] as const).some((k) => e[k].trim() !== (en[k] ?? "")) ||
    (["notes", "ingredients", "pairings"] as const).some((k) => !sameNotes(en[k] ?? [], e[k]));
  if (enDirty) {
    body.translations = {
      en: {
        name: e.name.trim(),
        style: e.style.trim(),
        tagline: e.tagline.trim(),
        description: e.description.trim(),
        serving: e.serving.trim(),
        imageAlt: e.imageAlt.trim(),
        // Ids de las notas en español, en el mismo orden (así se emparejan si se reordena algo).
        notes: textToNotes(e.notes).map((n, i) => ({ ...n, id: b.notes[i]?.id })),
        ingredients: textToNotes(e.ingredients).map((n, i) => ({ ...n, id: b.ingredients[i]?.id })),
        pairings: textToNotes(e.pairings).map((n, i) => ({ ...n, id: b.pairings[i]?.id })),
      },
    };
  }
  const progress = translationProgress("beer", b.translations?.en);
  const dirty = Object.keys(body).length > 0;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/admin/beers/${b.id}`, { method: "PATCH", body: JSON.stringify(body) });
      onSaved(f.name.trim());
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };

  const area = `${input} min-h-24 font-mono text-xs`;

  return (
    <article className="rounded-md border border-foam/10 bg-stout/60 p-4" aria-labelledby={`${id}-name`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id={`${id}-name`} className="font-display text-lg leading-tight">
            {b.name}
          </h3>
          <p className="text-xs text-foam-faint">
            /tienda/{b.slug}
            {b.line && ` · línea ${b.line}${b.flavor ? ` (${b.flavor})` : ""}`}
          </p>
        </div>
        <span className="shrink-0 rounded-pill border border-foam/15 px-2 py-0.5 text-xs text-foam-muted">
          {BEER_STATUS[b.status]}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="text-sm text-foam-muted">
          En la tienda
          <select className={input} value={f.status} onChange={set("status")}>
            {(Object.keys(BEER_STATUS) as Status[]).map((s) => (
              <option key={s} value={s}>
                {BEER_STATUS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-foam-muted">
          Orden
          <input className={input} inputMode="numeric" value={f.sortOrder} onChange={set("sortOrder")} />
        </label>
      </div>

      <h4 className="mt-4 text-sm text-foam-muted">Foto</h4>
      <div className="mt-2">
        <ImageUpload
          api={api}
          folder="beers"
          name={b.id}
          value={image}
          defaultAlt={`Botella de ${b.name}`}
          onChange={setImage}
          inheritedLabel="Sin foto: se usa la de la Stout"
        />
      </div>

      <h4 className="mt-4 text-sm text-foam-muted">Presentaciones</h4>
      {products.length === 0 ? (
        <p className="mt-1 text-xs text-gold-soft">Sin presentaciones: no aparece en la tienda mientras esté a la venta.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm">
          {products.map((p) => (
            <li key={p.id} className="flex justify-between gap-2">
              <span className="truncate text-foam">{p.name}</span>
              <span className="shrink-0 text-foam-faint">
                {p.price_cents === null ? "sin precio" : (p.price_cents / 100).toFixed(2)} · {BEER_STATUS[p.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <NewPresentation beer={b} items={items} api={api} onSaved={onSaved} />

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mt-4 block min-h-11 cursor-pointer text-sm text-gold underline-offset-4 hover:underline"
      >
        {open ? "Ocultar ficha" : "Editar ficha (textos, números, notas)"}
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 text-sm text-foam-muted">
              Nombre
              <input className={input} maxLength={80} value={f.name} onChange={set("name")} />
            </label>
            <label className="text-sm text-foam-muted">
              Línea (agrupa sabores)
              <input className={input} maxLength={60} value={f.line} onChange={set("line")} placeholder="Mezquite Stout" />
            </label>
            <label className="text-sm text-foam-muted">
              Sabor
              <input className={input} maxLength={60} value={f.flavor} onChange={set("flavor")} placeholder="Original" />
            </label>
            <label className="col-span-2 text-sm text-foam-muted">
              Estilo
              <input className={input} maxLength={80} value={f.style} onChange={set("style")} />
            </label>
          </div>
          <label className="block text-sm text-foam-muted">
            Frase corta
            <input className={input} maxLength={200} value={f.tagline} onChange={set("tagline")} />
          </label>
          <label className="block text-sm text-foam-muted">
            Descripción
            <textarea className={`${input} min-h-24`} maxLength={1500} value={f.description} onChange={set("description")} />
          </label>
          <div className="grid grid-cols-[1fr_auto] items-end gap-3">
            <label className="block text-sm text-foam-muted">
              Sabores para la portada (separados por coma, máximo 8)
              <input className={input} maxLength={260} placeholder="Maracuyá, Mango, Cítricos" value={f.tastes} onChange={set("tastes")} />
            </label>
            <label className="block text-sm text-foam-muted">
              Color servida
              <span className="mt-1 flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Color de la cerveza servida"
                  className="h-10 w-14 cursor-pointer rounded-md border border-foam/15 bg-ink/60"
                  value={f.tone || "#d4a537"}
                  onChange={set("tone")}
                />
                {f.tone && (
                  <button type="button" className="cursor-pointer text-xs text-foam-muted underline" onClick={() => setF((x) => ({ ...x, tone: "" }))}>
                    Quitar
                  </button>
                )}
              </span>
            </label>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(["abv", "ibu", "srm", "volumeMl"] as const).map((k) => (
              <label key={k} className="text-sm text-foam-muted">
                {k === "volumeMl" ? "ml" : k.toUpperCase()}
                <input className={input} inputMode="decimal" value={f[k]} onChange={set(k)} />
              </label>
            ))}
          </div>
          {(["notes", "ingredients", "pairings"] as const).map((k) => (
            <label key={k} className="block text-sm text-foam-muted">
              {k === "notes" ? "Notas de cata" : k === "ingredients" ? "Ingredientes" : "Maridajes"}{" "}
              <span className="text-xs text-foam-faint">(una por renglón, &ldquo;Título: descripción&rdquo;)</span>
              <textarea className={area} value={f[k]} onChange={set(k)} />
            </label>
          ))}
          <label className="block text-sm text-foam-muted">
            Cómo servirla
            <input className={input} maxLength={300} value={f.serving} onChange={set("serving")} />
          </label>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpenEn((o) => !o)}
        aria-expanded={openEn}
        className="mt-1 block min-h-11 cursor-pointer text-sm text-gold underline-offset-4 hover:underline"
      >
        {openEn ? "Ocultar inglés" : `Textos en inglés (/en/shop/${b.slug}) · ${progress.done} de ${progress.total}`}
      </button>
      {openEn && (
        <div className="mt-2 space-y-3 rounded-md border border-foam/10 p-3" lang="en">
          <p className="text-xs text-foam-faint" lang="es">
            Lo que dejes vacío se muestra en español en la versión en inglés del sitio.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-foam-muted">
              Name
              <input className={input} maxLength={120} value={e.name} onChange={setEn("name")} placeholder={b.name} />
            </label>
            <label className="text-sm text-foam-muted">
              Style
              <input className={input} maxLength={120} value={e.style} onChange={setEn("style")} placeholder="Oatmeal stout with mesquite" />
            </label>
          </div>
          <label className="block text-sm text-foam-muted">
            Tagline
            <input className={input} maxLength={300} value={e.tagline} onChange={setEn("tagline")} />
          </label>
          <label className="block text-sm text-foam-muted">
            Description
            <textarea className={`${input} min-h-24`} maxLength={2000} value={e.description} onChange={setEn("description")} />
          </label>
          {(["notes", "ingredients", "pairings"] as const).map((k) => (
            <label key={k} className="block text-sm text-foam-muted">
              {k === "notes" ? "Tasting notes" : k === "ingredients" ? "Ingredients" : "Pairings"}{" "}
              <span className="text-xs text-foam-faint" lang="es">(mismo orden que en español, &ldquo;Title: description&rdquo;)</span>
              <textarea className={area} value={e[k]} onChange={setEn(k)} />
            </label>
          ))}
          <label className="block text-sm text-foam-muted">
            How to serve it
            <input className={input} maxLength={500} value={e.serving} onChange={setEn("serving")} />
          </label>
          <label className="block text-sm text-foam-muted">
            Photo description (alt)
            <input className={input} maxLength={300} value={e.imageAlt} onChange={setEn("imageAlt")} placeholder={`Bottle of ${b.name}`} />
          </label>
        </div>
      )}

      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      {dirty && (
        <button type="button" onClick={save} disabled={busy} className={saveBtn}>
          {busy ? "Guardando…" : "Guardar cerveza"}
        </button>
      )}
    </article>
  );
}

/** Alta rápida de presentación: botellas, etiqueta, precio y de qué pieza sale. Nace oculta para revisarla. */
function NewPresentation({ beer, items, api, onSaved }: { beer: Beer; items: Item[]; api: Api; onSaved: OnSaved }) {
  const [open, setOpen] = useState(false);
  const [units, setUnits] = useState("6");
  const [label, setLabel] = useState("");
  const [price, setPrice] = useState("");
  const [itemId, setItemId] = useState(items.find((it) => it.id.startsWith(beer.id))?.id ?? "");
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 block min-h-11 cursor-pointer text-sm text-gold underline-offset-4 hover:underline"
      >
        + Agregar presentación
      </button>
    );
  }

  const n = /^\d{1,3}$/.test(units) ? Number(units) : 0;
  const priceCents = pesosToCents(price);
  const id = `${beer.id}-${slug(label) || n}`.slice(0, 60);

  const create = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/products", {
        method: "POST",
        body: JSON.stringify({
          id,
          beerId: beer.id,
          unitsPerPack: n,
          presentation: label.trim() || null,
          priceCents,
          status: publish ? "available" : "hidden",
          components: itemId ? [{ itemId, quantity: n }] : [],
        }),
      });
      setOpen(false);
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="mt-3 rounded-md border border-gold/30 p-3">
      <div className="grid grid-cols-3 gap-2">
        <label className="text-sm text-foam-muted">
          Botellas
          <input className={input} inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} aria-invalid={n < 1} />
        </label>
        <label className="text-sm text-foam-muted">
          Etiqueta
          <input className={input} maxLength={40} value={label} placeholder="Four pack" onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="text-sm text-foam-muted">
          Precio
          <input
            className={input}
            inputMode="decimal"
            value={price}
            placeholder="Por confirmar"
            onChange={(e) => setPrice(e.target.value)}
            aria-invalid={priceCents === undefined}
          />
        </label>
      </div>
      <label className="mt-2 block text-sm text-foam-muted">
        Sale del inventario de
        <select className={input} value={itemId} onChange={(e) => setItemId(e.target.value)}>
          <option value="">Sin control de stock</option>
          {items.map((it) => (
            <option key={it.id} value={it.id}>
              {it.name} ({n || "?"} por unidad)
            </option>
          ))}
        </select>
      </label>
      <label className="mt-2 flex items-center gap-2 text-sm text-foam-muted">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
        Publicar ya (si no, nace oculta)
      </label>
      {msg && (
        <p role="alert" className="mt-2 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button type="button" onClick={create} disabled={busy || n < 1 || priceCents === undefined} className={saveBtn}>
        {busy ? "Creando…" : "Crear presentación"}
      </button>
    </div>
  );
}

/** Alta de cerveza o sabor. Nace "Próximamente": se anuncia en la tienda sin venderse hasta tener presentaciones. */
function NewBeer({ beers, api, onSaved }: { beers: Beer[]; api: Api; onSaved: OnSaved }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [line, setLine] = useState("");
  const [flavor, setFlavor] = useState("");
  const [style, setStyle] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const lines = [...new Set(beers.map((b) => b.line).filter(Boolean))] as string[];

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-24 cursor-pointer rounded-md border border-dashed border-gold/30 p-4 text-sm text-gold hover:border-gold"
      >
        + Nueva cerveza o sabor
      </button>
    );
  }

  const create = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/beers", {
        method: "POST",
        body: JSON.stringify({
          id: slug(name),
          name: name.trim(),
          line: line.trim() || null,
          flavor: flavor.trim() || null,
          style: style.trim(),
        }),
      });
      setOpen(false);
      setName("");
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <article className="rounded-md border border-gold/30 bg-stout/60 p-4">
      <h3 className="font-display text-lg">Nueva cerveza o sabor</h3>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="col-span-2 text-sm text-foam-muted">
          Nombre
          <input
            className={input}
            maxLength={80}
            value={name}
            placeholder="Mezquite Stout Café de olla"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="text-sm text-foam-muted">
          Línea (opcional)
          <input className={input} list="beer-lines" maxLength={60} value={line} onChange={(e) => setLine(e.target.value)} />
          <datalist id="beer-lines">
            {lines.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </label>
        <label className="text-sm text-foam-muted">
          Sabor (opcional)
          <input className={input} maxLength={60} value={flavor} onChange={(e) => setFlavor(e.target.value)} />
        </label>
        <label className="col-span-2 text-sm text-foam-muted">
          Estilo
          <input className={input} maxLength={80} value={style} placeholder="Oatmeal Stout" onChange={(e) => setStyle(e.target.value)} />
        </label>
      </div>
      <p className="mt-2 text-xs text-foam-faint">
        Nace como &ldquo;Próximamente&rdquo; en /tienda/{slug(name) || "…"}. Después: ficha, pieza de inventario y presentaciones.
      </p>
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button type="button" onClick={create} disabled={busy || slug(name).length < 2} className={saveBtn}>
        {busy ? "Creando…" : "Crear cerveza"}
      </button>
    </article>
  );
}
