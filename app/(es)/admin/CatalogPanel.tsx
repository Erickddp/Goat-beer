"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { pesosToCents } from "@/lib/catalog/admin-validate";
import { endOfDayJuarez, todayJuarez } from "@/lib/time";
import { input, saveBtn, slug, type Api, type OnSaved } from "./styles";
import BeersPanel, { type Beer } from "./BeersPanel";
import ImageUpload, { type UploadedImage } from "./ImageUpload";
import ProductVolumeMix, {
  initialVolumeMix,
  volumeMixBody,
} from "./ProductVolumeMix";

/**
 * Pestaña "Tienda" del panel: precios, disponibilidad, existencias, zonas de entrega / recogida y cupones.
 * Habla con /api/admin/catalog, /api/admin/products/[id], /api/admin/zones[/id] y /api/admin/coupons[/code].
 */

type ProductStatus = "available" | "coming-soon" | "hidden";

interface Component {
  item_id: string;
  quantity: number;
}

export interface Product {
  id: string;
  name: string;
  beer_id: string | null;
  presentation: string | null;
  featured: boolean;
  image: UploadedImage | null;
  units_per_pack: number;
  price_cents: number | null;
  status: ProductStatus;
  components: Component[];
  /** Unidades vendibles según la pieza más escasa. null = sin límite. */
  available: number | null;
  sold_30d: number;
  price_tiers: { minQty: number; priceCents: number }[];
  mix_size: number | null;
  mix_options: { item_id: string; label: string; beer_id: string | null }[];
  translations?: { en?: { name?: string; presentation?: string; shortDescription?: string; style?: string; imageAlt?: string } };
}

export interface Item {
  id: string;
  name: string;
  unit: string;
  stock: number | null;
  reserved: number;
  sold_30d: number;
  used_by: string[];
}

interface Zone {
  id: string;
  name: string;
  kind: "delivery" | "pickup";
  shipping_cents: number | null;
  min_order_cents: number | null;
  min_units: number | null;
  free_shipping_from_cents: number | null;
  details: string | null;
  active: boolean;
}

type CouponKind = "percent" | "fixed" | "free_shipping";

interface Coupon {
  code: string;
  description: string | null;
  kind: CouponKind;
  value: number;
  min_subtotal_cents: number;
  max_uses: number | null;
  uses: number;
  once_per_customer: boolean;
  ends_at: string | null;
  active: boolean;
  paid_orders: number;
  discount_given_cents: number;
}

interface CatalogData {
  beers: Beer[];
  products: Product[];
  items: Item[];
  zones: Zone[];
  coupons: Coupon[];
  audit: AuditRow[];
}

interface AuditRow {
  entity: string;
  entity_id: string;
  changes: Record<string, { from: unknown; to: unknown }>;
  note: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<ProductStatus, string> = {
  available: "A la venta",
  "coming-soon": "Próximamente",
  hidden: "Oculto",
};

const FIELD_LABEL: Record<string, string> = {
  price_cents: "precio",
  status: "estado",
  stock: "existencias",
  components: "receta",
  unit: "unidad",
  shipping_cents: "envío",
  min_order_cents: "mínimo en pesos",
  min_units: "mínimo de botellas",
  free_shipping_from_cents: "envío gratis desde",
  details: "detalles",
  max_uses: "usos máximos",
  ends_at: "vence",
  description: "descripción",
  active: "activa",
  name: "nombre",
  sort_order: "orden",
  created: "creada",
  price_tiers: "precio por volumen",
  mix_size: "botellas del paquete armable",
  mix_options: "opciones del paquete",
  presentation: "etiqueta",
  featured: "se muestra primero",
  image: "foto",
  translations: "textos en inglés",
  beer_id: "cerveza",
  low_stock_at: "avisar con",
  short_description: "descripción corta",
  tagline: "frase corta",
  style: "estilo",
  line: "línea",
  flavor: "sabor",
  serving: "cómo servirla",
  specs: "números",
  notes: "notas de cata",
  ingredients: "ingredientes",
  pairings: "maridajes",
};

/** Qué significa "sin valor" en cada campo del historial. */
const EMPTY_LABEL: Record<string, string> = {
  price_cents: "por confirmar",
  shipping_cents: "por confirmar",
  stock: "sin control",
  min_order_cents: "sin mínimo",
  min_units: "sin mínimo",
  free_shipping_from_cents: "nunca",
  max_uses: "sin límite",
  ends_at: "sin fecha",
  mix_size: "no armable",
  low_stock_at: "aviso general",
  presentation: "automática",
};

const LOW_STOCK = 5;

const centsToPesos = (c: number | null) =>
  c === null ? "" : (c / 100).toFixed(2);
const money = (c: number) =>
  (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const when = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    timeZone: "America/Ciudad_Juarez",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

function describe(field: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return EMPTY_LABEL[field] ?? "vacío";
  if (field === "price_tiers" && Array.isArray(v))
    return (
      (v as { minQty: number; priceCents: number }[]).map((t) => `desde ${t.minQty} a ${money(t.priceCents)}`).join(", ") ||
      "sin escalones"
    );
  if (field === "ends_at" && typeof v === "string") return when(v);
  if (field === "components" && typeof v === "string") return v;
  if (field.endsWith("_cents") && typeof v === "number") return money(v);
  if (field === "status" && typeof v === "string")
    return STATUS_LABEL[v as ProductStatus] ?? v;
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (typeof v === "object") return "editado";
  return String(v);
}

export default function CatalogPanel({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [data, setData] = useState<CatalogData | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Aviso flotante: la tarjeta se vuelve a montar al guardar, así que el "Guardado" vive aquí. */
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (!saved) return;
    const id = window.setTimeout(() => setSaved(null), 3500);
    return () => window.clearTimeout(id);
  }, [saved]);

  const reload = useCallback<OnSaved>(
    (what) => {
      if (what) setSaved(what);
      api<CatalogData>("/api/admin/catalog").then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e: Error) => setError(e.message),
      );
    },
    [api],
  );

  useEffect(() => {
    let alive = true;
    api<CatalogData>("/api/admin/catalog").then(
      (d) => alive && setData(d),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [api, reloadKey]);

  if (!data)
    return (
      <p className="mt-8 text-foam-muted">{error ?? "Cargando la tienda…"}</p>
    );

  return (
    <div className="mt-8 space-y-12">
      {error && (
        <p role="alert" className="rounded-md bg-ruby/25 px-4 py-3 text-sm text-foam">
          {error}
        </p>
      )}
      <p role="status" className="sr-only">
        {saved && `Guardado: ${saved}`}
      </p>
      {saved && (
        <p
          aria-hidden
          className="fixed inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-50 mx-auto w-fit max-w-full truncate rounded-pill border border-gold/40 bg-stout px-5 py-3 text-sm text-foam shadow-gold-md"
        >
          ✓ Guardado: {saved}
        </p>
      )}
      <BeersPanel
        beers={data.beers}
        products={data.products}
        items={data.items}
        api={api}
        onSaved={reload}
      />

      <section aria-labelledby="cat-products">
        <h2 id="cat-products" className="font-display text-2xl font-light">
          Productos
        </h2>
        <p className="mt-1 text-sm text-foam-muted">
          Los cambios se ven en la tienda en la siguiente visita. Lo que se
          cobra siempre sale de aquí.
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {data.products.map((p) => (
            <ProductEditor
              // Todo lo editable: si algo se queda fuera, la tarjeta no se refresca al guardarlo.
              key={JSON.stringify({ ...p, available: 0, sold_30d: 0 })}
              product={p}
              beers={data.beers}
              items={data.items}
              api={api}
              onSaved={reload}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="cat-items">
        <h2 id="cat-items" className="font-display text-2xl font-light">
          Inventario
        </h2>
        <p className="mt-1 text-sm text-foam-muted">
          Existencias por pieza física. La botella suelta, el six, la caja y los
          surtidos que la usan se ajustan solos.
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {data.items.map((it) => (
            <ItemEditor
              key={`${it.id}-${it.stock}-${it.reserved}`}
              item={it}
              products={data.products}
              api={api}
              onSaved={reload}
            />
          ))}
          <NewItem api={api} onSaved={reload} />
        </div>
      </section>

      <section aria-labelledby="cat-zones">
        <h2 id="cat-zones" className="font-display text-2xl font-light">
          Zonas de entrega
        </h2>
        <p className="mt-1 text-sm text-foam-muted">
          Una zona a domicilio sin costo de envío no acepta pedidos. Los puntos
          de recogida no cobran envío.
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {data.zones.map((z) => (
            <ZoneEditor
              key={`${z.id}-${z.shipping_cents}-${z.min_order_cents}-${z.min_units}-${z.free_shipping_from_cents}-${z.details}-${z.active}`}
              zone={z}
              api={api}
              onSaved={reload}
            />
          ))}
          <NewZone api={api} onSaved={reload} />
        </div>
      </section>

      <section aria-labelledby="cat-coupons">
        <h2 id="cat-coupons" className="font-display text-2xl font-light">
          Cupones
        </h2>
        <p className="mt-1 text-sm text-foam-muted">
          El descuento se valida en el servidor al cobrar. Un uso se devuelve si
          el pedido vence sin pagarse.
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {data.coupons.map((c) => (
            <CouponCard
              key={`${c.code}-${c.active}-${c.uses}-${c.max_uses}-${c.ends_at}`}
              coupon={c}
              api={api}
              onSaved={reload}
            />
          ))}
          <NewCoupon api={api} onSaved={reload} />
        </div>
      </section>

      {data.audit.length > 0 && (
        <section aria-labelledby="cat-audit">
          <h2 id="cat-audit" className="font-display text-2xl font-light">
            Últimos cambios
          </h2>
          <ol className="mt-4 space-y-2 border-l border-gold/20 pl-4 text-sm">
            {data.audit.map((a, i) => (
              <li key={i}>
                <span className="text-foam">
                  {data.products.find((p) => p.id === a.entity_id)?.name ??
                    data.beers.find((b) => b.id === a.entity_id)?.name ??
                    data.items.find((it) => it.id === a.entity_id)?.name ??
                    data.zones.find((z) => z.id === a.entity_id)?.name ??
                    a.entity_id}
                </span>
                <span className="text-foam-faint"> · {when(a.created_at)}</span>
                <p className="text-foam-muted">
                  {Object.entries(a.changes)
                    .map(([k, c]) =>
                      k === "created"
                        ? "alta"
                        : describe(k, c.from) === describe(k, c.to)
                          ? `${FIELD_LABEL[k] ?? k}: editado`
                          : `${FIELD_LABEL[k] ?? k}: ${describe(k, c.from)} → ${describe(k, c.to)}`,
                    )
                    .join(" · ")}
                  {a.note && ` — ${a.note}`}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

const sameComponents = (a: Component[], b: Component[]) =>
  JSON.stringify([...a].sort((x, y) => x.item_id.localeCompare(y.item_id))) ===
  JSON.stringify([...b].sort((x, y) => x.item_id.localeCompare(y.item_id)));

function ProductEditor({
  product: p,
  beers,
  items,
  api,
  onSaved,
}: {
  product: Product;
  beers: Beer[];
  items: Item[];
  api: Api;
  onSaved: OnSaved;
}) {
  const id = useId();
  const [price, setPrice] = useState(centsToPesos(p.price_cents));
  const [status, setStatus] = useState<ProductStatus>(p.status);
  const [beerId, setBeerId] = useState(p.beer_id ?? "");
  const [label, setLabel] = useState(p.presentation ?? "");
  const [featured, setFeatured] = useState(p.featured);
  const [image, setImage] = useState<UploadedImage | null>(p.image);
  const imageDirty = JSON.stringify(image) !== JSON.stringify(p.image);
  /** Receta editable: cantidades como texto para poder borrar y reescribir. */
  const [recipe, setRecipe] = useState(
    p.components.map((c) => ({ item_id: c.item_id, qty: String(c.quantity) })),
  );
  const [volumeMix, setVolumeMix] = useState(() => initialVolumeMix(p));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const en = p.translations?.en ?? {};
  const [openEn, setOpenEn] = useState(false);
  const [enName, setEnName] = useState(en.name ?? "");
  const [enLabel, setEnLabel] = useState(en.presentation ?? "");
  const [enDesc, setEnDesc] = useState(en.shortDescription ?? "");
  const enDirty = enName.trim() !== (en.name ?? "") || enLabel.trim() !== (en.presentation ?? "") || enDesc.trim() !== (en.shortDescription ?? "");

  const priceCents = pesosToCents(price);
  const vm = volumeMixBody(volumeMix, p);
  const parsed = recipe.map((r) => ({
    item_id: r.item_id,
    quantity: /^\d{1,4}$/.test(r.qty) ? Number(r.qty) : 0,
  }));
  const recipeInvalid =
    parsed.some((r) => r.quantity < 1 || !r.item_id) ||
    new Set(parsed.map((r) => r.item_id)).size !== parsed.length;
  const recipeDirty = !sameComponents(parsed, p.components);
  const shopDirty =
    (beerId || null) !== p.beer_id ||
    (label.trim() || null) !== p.presentation ||
    featured !== p.featured;
  const dirty =
    priceCents !== p.price_cents ||
    status !== p.status ||
    recipeDirty ||
    shopDirty ||
    imageDirty ||
    enDirty ||
    Object.keys(vm.body).length > 0;
  const invalid = priceCents === undefined || recipeInvalid || vm.invalid;
  const unused = items.filter((it) => !recipe.some((r) => r.item_id === it.id));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const body: Record<string, unknown> = {};
    if (priceCents !== p.price_cents) body.priceCents = priceCents;
    if (status !== p.status) body.status = status;
    if (recipeDirty)
      body.components = parsed.map((c) => ({
        itemId: c.item_id,
        quantity: c.quantity,
      }));
    if ((beerId || null) !== p.beer_id) body.beerId = beerId || null;
    if ((label.trim() || null) !== p.presentation)
      body.presentation = label.trim() || null;
    if (featured !== p.featured) body.featured = featured;
    if (imageDirty)
      body.image = image && { ...image, alt: image.alt.trim() || p.name };
    Object.assign(body, vm.body);
    // Se conservan los campos en inglés que esta tarjeta no edita (estilo, alt de la foto).
    if (enDirty) body.translations = { en: { ...en, name: enName.trim(), presentation: enLabel.trim(), shortDescription: enDesc.trim() } };
    if (note.trim()) body.note = note.trim();
    try {
      await api(`/api/admin/products/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      onSaved(p.name);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className="min-w-0 rounded-md border border-foam/10 bg-stout/60 p-4"
      aria-labelledby={`${id}-name`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id={`${id}-name`} className="font-display text-lg leading-tight">
          {p.name}
        </h3>
        {p.available !== null &&
          p.available <= LOW_STOCK &&
          p.status === "available" && (
            <span className="shrink-0 rounded-pill bg-ruby/50 px-2 py-0.5 text-xs">
              {p.available === 0 ? "Agotado" : `Quedan ${p.available}`}
            </span>
          )}
      </div>
      <p className="mt-1 text-xs text-foam-faint">
        Vendidos en 30 días: {p.sold_30d} ·{" "}
        {p.available === null
          ? "sin límite de stock"
          : `se pueden vender ${p.available}`}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="text-sm text-foam-muted">
          Precio (MXN)
          <input
            className={input}
            inputMode="decimal"
            placeholder="Por confirmar"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            aria-invalid={priceCents === undefined}
          />
        </label>
        <label className="text-sm text-foam-muted">
          En la tienda
          <select
            className={input}
            value={status}
            onChange={(e) => setStatus(e.target.value as ProductStatus)}
          >
            {(Object.keys(STATUS_LABEL) as ProductStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="text-sm text-foam-muted">
          Cerveza
          <select
            className={input}
            value={beerId}
            onChange={(e) => setBeerId(e.target.value)}
          >
            <option value="">Suelto (surtido, otro)</option>
            {beers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-foam-muted">
          Etiqueta en el selector
          <input
            className={input}
            maxLength={40}
            value={label}
            placeholder={
              p.units_per_pack === 1
                ? "Botella"
                : p.units_per_pack === 6
                  ? "Six"
                  : `Caja de ${p.units_per_pack}`
            }
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
      </div>
      {beerId && (
        <label className="mt-2 flex items-center gap-2 text-sm text-foam-muted">
          <input
            type="checkbox"
            checked={featured}
            onChange={(e) => setFeatured(e.target.checked)}
          />
          La que se muestra primero en la tarjeta de su cerveza
        </label>
      )}

      <div className="mt-4">
        <ImageUpload
          api={api}
          folder="products"
          name={p.id}
          value={image}
          defaultAlt={p.name}
          onChange={setImage}
          inheritedLabel={p.beer_id ? "Usa la foto de la cerveza" : "Sin foto"}
        />
      </div>

      <ProductVolumeMix
        value={volumeMix}
        onChange={setVolumeMix}
        items={items}
        beers={beers}
        hasRecipe={recipe.length > 0}
      />

      {!volumeMix.mixOn && (
        <fieldset className="mt-4">
          <legend className="text-sm text-foam-muted">
            Qué lleva cada unidad
          </legend>
          {recipe.length === 0 && (
            <p className="mt-1 text-xs text-foam-faint">
              Sin receta: se vende sin límite de stock.
            </p>
          )}
          <ul className="mt-2 space-y-2">
            {recipe.map((r, i) => (
              <li key={r.item_id || i} className="flex items-center gap-2">
                <input
                  className={`${input} mt-0 !w-20`}
                  inputMode="numeric"
                  aria-label="Cantidad"
                  value={r.qty}
                  onChange={(e) =>
                    setRecipe((rs) =>
                      rs.map((x, k) =>
                        k === i ? { ...x, qty: e.target.value } : x,
                      ),
                    )
                  }
                  aria-invalid={!/^\d{1,4}$/.test(r.qty) || r.qty === "0"}
                />
                <span className="text-foam-faint">×</span>
                <span className="min-w-0 flex-1 truncate text-sm text-foam">
                  {items.find((it) => it.id === r.item_id)?.name ?? r.item_id}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setRecipe((rs) => rs.filter((_, k) => k !== i))
                  }
                  className="min-h-9 cursor-pointer rounded px-2 text-sm text-foam-muted hover:text-ruby-bright"
                  aria-label={`Quitar ${r.item_id}`}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
          {unused.length > 0 && (
            <select
              className={`${input} mt-2`}
              value=""
              aria-label="Agregar pieza a la receta"
              onChange={(e) =>
                e.target.value &&
                setRecipe((rs) => [
                  ...rs,
                  { item_id: e.target.value, qty: "1" },
                ])
              }
            >
              <option value="">+ Agregar pieza…</option>
              {unused.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name}
                </option>
              ))}
            </select>
          )}
        </fieldset>
      )}

      <button
        type="button"
        onClick={() => setOpenEn((o) => !o)}
        aria-expanded={openEn}
        className="mt-3 block min-h-11 cursor-pointer text-sm text-gold underline-offset-4 hover:underline"
      >
        {openEn ? "Ocultar inglés" : `Textos en inglés${en.name || en.presentation || en.shortDescription ? "" : " (sin traducir)"}`}
      </button>
      {openEn && (
        <div className="mt-1 grid gap-2 rounded-md border border-foam/10 p-3" lang="en">
          <p className="text-xs text-foam-faint" lang="es">
            Vacío = se muestra en español. La etiqueta sin traducir sale como &ldquo;Bottle&rdquo;, &ldquo;Six-pack&rdquo; o &ldquo;12-pack&rdquo;.
          </p>
          <label className="text-sm text-foam-muted">
            Name
            <input className={input} maxLength={120} value={enName} onChange={(e) => setEnName(e.target.value)} placeholder={p.name} />
          </label>
          <label className="text-sm text-foam-muted">
            Pack label
            <input className={input} maxLength={40} value={enLabel} onChange={(e) => setEnLabel(e.target.value)} placeholder="Six-pack" />
          </label>
          <label className="text-sm text-foam-muted">
            Short description
            <input className={input} maxLength={500} value={enDesc} onChange={(e) => setEnDesc(e.target.value)} />
          </label>
        </div>
      )}

      {dirty && (
        <label className="mt-3 block text-sm text-foam-muted">
          Nota (opcional)
          <input
            className={input}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nuevo precio de temporada"
          />
        </label>
      )}
      {status === "available" && priceCents === null && (
        <p className="mt-2 text-xs text-gold-soft">
          Sin precio se muestra pero no se puede cobrar.
        </p>
      )}
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!dirty || invalid || busy}
        className={saveBtn}
      >
        {busy ? "Guardando…" : "Guardar"}
      </button>
    </article>
  );
}

function ItemEditor({
  item: it,
  products,
  api,
  onSaved,
}: {
  item: Item;
  products: Product[];
  api: Api;
  onSaved: OnSaved;
}) {
  const id = useId();
  const [stock, setStock] = useState(it.stock === null ? "" : String(it.stock));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const stockValue =
    stock.trim() === ""
      ? null
      : /^\d+$/.test(stock.trim())
        ? Number(stock.trim())
        : undefined;
  const dirty = stockValue !== it.stock;
  const free = it.stock === null ? null : it.stock - it.reserved;
  const names = it.used_by.map(
    (pid) => products.find((p) => p.id === pid)?.name ?? pid,
  );

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/admin/items/${it.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          stock: stockValue,
          ...(note.trim() && { note: note.trim() }),
        }),
      });
      onSaved(it.name);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className="min-w-0 rounded-md border border-foam/10 bg-stout/60 p-4"
      aria-labelledby={`${id}-name`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id={`${id}-name`} className="font-display text-lg leading-tight">
          {it.name}
        </h3>
        {free !== null && free <= LOW_STOCK * 6 && (
          <span className="shrink-0 rounded-pill bg-ruby/50 px-2 py-0.5 text-xs">
            {free <= 0 ? "Agotado" : `Quedan ${free}`}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-foam-faint">
        Salieron en 30 días: {it.sold_30d} {it.unit}s
        {it.reserved ? ` · apartadas ahora: ${it.reserved}` : ""}
      </p>
      <p className="mt-1 text-xs text-foam-faint">
        {names.length
          ? `La usan: ${names.join(", ")}`
          : "Ningún producto la usa todavía."}
      </p>
      <label className="mt-4 block text-sm text-foam-muted">
        Existencias ({it.unit}s)
        <input
          className={input}
          inputMode="numeric"
          placeholder="Sin control"
          value={stock}
          onChange={(e) => setStock(e.target.value)}
          aria-invalid={stockValue === undefined}
          aria-describedby={`${id}-hint`}
        />
      </label>
      <p id={`${id}-hint`} className="mt-2 text-xs text-foam-faint">
        Lo que tienes físicamente sin vender. Vacío = vender sin límite.
      </p>
      {dirty && (
        <label className="mt-3 block text-sm text-foam-muted">
          Nota (opcional)
          <input
            className={input}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Llegó lote 3"
          />
        </label>
      )}
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!dirty || stockValue === undefined || busy}
        className={saveBtn}
      >
        {busy ? "Guardando…" : "Guardar"}
      </button>
    </article>
  );
}

/** Alta de pieza: la botella de una cerveza nueva, un vaso, una caja de regalo… */
function NewItem({ api, onSaved }: { api: Api; onSaved: OnSaved }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("botella");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-24 cursor-pointer rounded-md border border-dashed border-gold/30 p-4 text-sm text-gold hover:border-gold"
      >
        + Nueva pieza (cerveza nueva, vaso, caja…)
      </button>
    );
  }

  const create = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/items", {
        method: "POST",
        body: JSON.stringify({
          id: slug(name),
          name: name.trim(),
          unit: unit.trim() || "botella",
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
      <h3 className="font-display text-lg">Nueva pieza</h3>
      <div className="mt-3 grid grid-cols-[1fr_8rem] gap-3">
        <label className="text-sm text-foam-muted">
          Nombre
          <input
            className={input}
            value={name}
            maxLength={80}
            placeholder="IPA Frontera 355 ml"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="text-sm text-foam-muted">
          Unidad
          <input
            className={input}
            value={unit}
            maxLength={20}
            onChange={(e) => setUnit(e.target.value)}
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-foam-faint">
        Nace sin control de stock. Pon existencias y agrégala a la receta de
        cada producto que la use.
      </p>
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button
        type="button"
        onClick={create}
        disabled={busy || slug(name).length < 2}
        className={saveBtn}
      >
        {busy ? "Creando…" : "Crear pieza"}
      </button>
    </article>
  );
}

function ZoneEditor({
  zone: z,
  api,
  onSaved,
}: {
  zone: Zone;
  api: Api;
  onSaved: OnSaved;
}) {
  const pickup = z.kind === "pickup";
  const [shipping, setShipping] = useState(centsToPesos(z.shipping_cents));
  const [min, setMin] = useState(centsToPesos(z.min_order_cents));
  const [units, setUnits] = useState(z.min_units?.toString() ?? "");
  const [free, setFree] = useState(centsToPesos(z.free_shipping_from_cents));
  const [details, setDetails] = useState(z.details ?? "");
  const [active, setActive] = useState(z.active);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const shippingCents = pesosToCents(shipping);
  const minCents = pesosToCents(min);
  const unitsText = units.trim();
  const minUnits = unitsText === "" ? null : /^[1-9]\d{0,2}$/.test(unitsText) ? Number(unitsText) : undefined;
  const freeCents = pesosToCents(free);
  const detailsValue = details.trim() || null;
  const dirty =
    (!pickup && shippingCents !== z.shipping_cents) ||
    minCents !== z.min_order_cents ||
    minUnits !== z.min_units ||
    (!pickup && freeCents !== z.free_shipping_from_cents) ||
    detailsValue !== z.details ||
    active !== z.active;
  const invalid =
    shippingCents === undefined ||
    minCents === undefined ||
    minUnits === undefined ||
    freeCents === undefined;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/admin/zones/${z.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(!pickup && { shippingCents, freeShippingFromCents: freeCents }),
          minOrderCents: minCents,
          minUnits,
          details: detailsValue,
          active,
        }),
      });
      onSaved(z.name);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-md border border-foam/10 bg-stout/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg">
          {pickup ? "🏪 " : "🛵 "}
          {z.name}
        </h3>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-foam-muted">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="size-5 accent-[#d4a537]"
          />
          Activa
        </label>
      </div>
      <p className="text-xs text-foam-faint">
        {pickup ? "Recoger en punto" : "A domicilio"}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {!pickup && (
          <label className="text-sm text-foam-muted">
            Envío (MXN)
            <input
              className={input}
              inputMode="decimal"
              placeholder="Por confirmar"
              value={shipping}
              onChange={(e) => setShipping(e.target.value)}
              aria-invalid={shippingCents === undefined}
            />
          </label>
        )}
        <label className="text-sm text-foam-muted">
          Mínimo en pesos
          <input
            className={input}
            inputMode="decimal"
            placeholder="Sin mínimo"
            value={min}
            onChange={(e) => setMin(e.target.value)}
            aria-invalid={minCents === undefined}
          />
        </label>
        <label className="text-sm text-foam-muted">
          Mínimo de botellas
          <input
            className={input}
            inputMode="numeric"
            placeholder="Sin mínimo"
            value={units}
            onChange={(e) => setUnits(e.target.value)}
            aria-invalid={minUnits === undefined}
          />
        </label>
        {!pickup && (
          <label className="text-sm text-foam-muted">
            Envío gratis desde
            <input
              className={input}
              inputMode="decimal"
              placeholder="Nunca"
              value={free}
              onChange={(e) => setFree(e.target.value)}
              aria-invalid={freeCents === undefined}
            />
          </label>
        )}
        <label className="col-span-2 text-sm text-foam-muted">
          {pickup ? "Dirección y horario" : "Detalles para el cliente"}
          <textarea
            className={input}
            rows={2}
            maxLength={400}
            placeholder={
              pickup
                ? "Av. … #123, Centro · Lun–Sáb 12 a 20 h"
                : "Entregamos de 2 a 9 pm"
            }
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
        </label>
      </div>
      {!pickup && (
        <p className="mt-2 text-xs text-foam-faint">
          Envío en 0 = siempre gratis.
        </p>
      )}
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!dirty || invalid || busy}
        className={saveBtn}
      >
        {busy ? "Guardando…" : "Guardar"}
      </button>
    </article>
  );
}

/** Alta de zona o punto de recogida. Nace inactiva para revisarla antes de abrirla. */
function NewZone({ api, onSaved }: { api: Api; onSaved: OnSaved }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Zone["kind"]>("pickup");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-24 cursor-pointer rounded-md border border-dashed border-gold/30 p-4 text-sm text-gold hover:border-gold"
      >
        + Agregar zona o punto de recogida
      </button>
    );
  }

  const create = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/zones", {
        method: "POST",
        body: JSON.stringify({ id: slug(name), name: name.trim(), kind }),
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
      <h3 className="font-display text-lg">Nueva zona</h3>
      <label className="mt-3 block text-sm text-foam-muted">
        Nombre
        <input
          className={input}
          value={name}
          maxLength={60}
          placeholder="Cervecería (Centro)"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <fieldset className="mt-3 flex gap-4 text-sm text-foam-muted">
        <legend className="sr-only">Tipo</legend>
        {(["pickup", "delivery"] as const).map((k) => (
          <label key={k} className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="new-zone-kind"
              checked={kind === k}
              onChange={() => setKind(k)}
              className="accent-[#d4a537]"
            />
            {k === "pickup" ? "Recoger" : "A domicilio"}
          </label>
        ))}
      </fieldset>
      <p className="mt-2 text-xs text-foam-faint">
        Se crea apagada; complétala y actívala cuando esté lista.
      </p>
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button
        type="button"
        onClick={create}
        disabled={busy || slug(name).length < 2}
        className={saveBtn}
      >
        {busy ? "Creando…" : "Crear"}
      </button>
    </article>
  );
}

const couponSummary = (
  c: Pick<Coupon, "kind" | "value" | "min_subtotal_cents">,
) =>
  `${c.kind === "percent" ? `${c.value}% de descuento` : c.kind === "fixed" ? `${money(c.value)} de descuento` : "Envío gratis"}${
    c.min_subtotal_cents > 0
      ? ` en compras desde ${money(c.min_subtotal_cents)}`
      : ""
  }`;

function CouponCard({
  coupon: c,
  api,
  onSaved,
}: {
  coupon: Coupon;
  api: Api;
  onSaved: OnSaved;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const expired = c.ends_at !== null && new Date(c.ends_at) < new Date();
  const exhausted = c.max_uses !== null && c.uses >= c.max_uses;

  const toggle = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/admin/coupons/${encodeURIComponent(c.code)}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !c.active }),
      });
      onSaved(c.code);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`rounded-md border p-4 ${c.active ? "border-gold/30 bg-stout/60" : "border-foam/10 bg-stout/30"}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-mono text-lg tracking-wider text-gold">{c.code}</h3>
        <span className="text-xs text-foam-faint">
          {!c.active
            ? "Pausado"
            : expired
              ? "Vencido"
              : exhausted
                ? "Agotado"
                : "Activo"}
        </span>
      </div>
      <p className="mt-1 text-sm text-foam">{couponSummary(c)}</p>
      {c.description && (
        <p className="text-sm text-foam-muted">{c.description}</p>
      )}
      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs text-foam-muted">
        <div>
          <dt className="text-foam-faint">Usos</dt>
          <dd className="tabular-nums text-foam">
            {c.uses}
            {c.max_uses !== null && ` / ${c.max_uses}`}
          </dd>
        </div>
        <div>
          <dt className="text-foam-faint">Pagados</dt>
          <dd className="tabular-nums text-foam">{c.paid_orders}</dd>
        </div>
        <div>
          <dt className="text-foam-faint">Descontado</dt>
          <dd className="tabular-nums text-foam">
            {money(c.discount_given_cents)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-foam-faint">
        {c.once_per_customer ? "Una vez por cliente" : "Sin límite por cliente"}
        {c.ends_at && ` · vence ${when(c.ends_at)}`}
      </p>
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className="mt-4 min-h-11 w-full cursor-pointer rounded-md border border-gold/40 px-4 text-sm text-gold transition-colors hover:border-gold hover:bg-gold/10 disabled:opacity-40"
      >
        {busy ? "Guardando…" : c.active ? "Pausar" : "Reactivar"}
      </button>
    </article>
  );
}

function NewCoupon({ api, onSaved }: { api: Api; onSaved: OnSaved }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CouponKind>("percent");
  const [value, setValue] = useState("10");
  const [min, setMin] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [ends, setEnds] = useState("");
  const [once, setOnce] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-24 cursor-pointer rounded-md border border-dashed border-gold/30 p-4 text-sm text-gold hover:border-gold"
      >
        + Nuevo cupón
      </button>
    );
  }

  const minCents = pesosToCents(min);
  const valueNum =
    kind === "percent"
      ? /^\d{1,3}$/.test(value)
        ? Number(value)
        : undefined
      : kind === "fixed"
        ? pesosToCents(value)
        : 0;
  const usesNum =
    maxUses.trim() === ""
      ? null
      : /^\d+$/.test(maxUses.trim())
        ? Number(maxUses.trim())
        : undefined;
  const endsPast = ends !== "" && ends < todayJuarez();
  const invalid =
    endsPast ||
    minCents === undefined ||
    valueNum === undefined ||
    valueNum === null ||
    usesNum === undefined ||
    code.trim().length < 3;

  const create = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/coupons", {
        method: "POST",
        body: JSON.stringify({
          code,
          kind,
          value: valueNum,
          minSubtotalCents: minCents ?? 0,
          maxUses: usesNum,
          oncePerCustomer: once,
          endsAt: ends ? endOfDayJuarez(ends) : null,
        }),
      });
      setOpen(false);
      setCode("");
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <article className="rounded-md border border-gold/30 bg-stout/60 p-4">
      <h3 className="font-display text-lg">Nuevo cupón</h3>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="col-span-2 text-sm text-foam-muted">
          Código
          <input
            className={`${input} font-mono uppercase tracking-wider`}
            value={code}
            maxLength={30}
            placeholder="CABRA10"
            onChange={(e) =>
              setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))
            }
          />
        </label>
        <label className="text-sm text-foam-muted">
          Tipo
          <select
            className={input}
            value={kind}
            onChange={(e) => {
              const k = e.target.value as CouponKind;
              setKind(k);
              setValue(k === "percent" ? "10" : k === "fixed" ? "50" : "");
            }}
          >
            <option value="percent">Porcentaje</option>
            <option value="fixed">Monto fijo</option>
            <option value="free_shipping">Envío gratis</option>
          </select>
        </label>
        {kind !== "free_shipping" ? (
          <label className="text-sm text-foam-muted">
            {kind === "percent" ? "Porcentaje" : "Monto (MXN)"}
            <input
              className={input}
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={valueNum === undefined || valueNum === null}
            />
          </label>
        ) : (
          <span />
        )}
        <label className="text-sm text-foam-muted">
          Compra mínima
          <input
            className={input}
            inputMode="decimal"
            placeholder="Sin mínimo"
            value={min}
            onChange={(e) => setMin(e.target.value)}
            aria-invalid={minCents === undefined}
          />
        </label>
        <label className="text-sm text-foam-muted">
          Usos máximos
          <input
            className={input}
            inputMode="numeric"
            placeholder="Sin límite"
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
            aria-invalid={usesNum === undefined}
          />
        </label>
        <label className="text-sm text-foam-muted">
          Vence (opcional)
          <input
            className={input}
            type="date"
            min={todayJuarez()}
            value={ends}
            aria-invalid={endsPast}
            onChange={(e) => setEnds(e.target.value)}
          />
        </label>
        <label className="flex cursor-pointer items-end gap-2 pb-2 text-sm text-foam-muted">
          <input
            type="checkbox"
            checked={once}
            onChange={(e) => setOnce(e.target.checked)}
            className="size-5 accent-[#d4a537]"
          />
          Una vez por cliente
        </label>
      </div>
      {msg && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {msg}
        </p>
      )}
      <button
        type="button"
        onClick={create}
        disabled={busy || invalid}
        className={saveBtn}
      >
        {busy ? "Creando…" : "Crear cupón"}
      </button>
    </article>
  );
}
