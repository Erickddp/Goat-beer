/**
 * Carga el catálogo de content/products.ts y las zonas de content/site.ts en la base de datos.
 *   DATABASE_URL=postgres://… npm run db:seed
 *
 * Por defecto NO pisa nada que se pueda editar en el panel (precios, estado, textos, fotos, fichas):
 * solo inserta cervezas, productos, piezas y zonas que falten, y corrige datos estructurales (slug, botellas, SKU).
 * Con `-- --force` sobrescribe todo con lo que diga content/ (borra lo editado en el panel: cuidado).
 * Paquetes armables (`mix`): las opciones se cargan solo al crear el producto; después mandan las del panel.
 * Inventario: crea las piezas de `inventoryItems` sin control de stock (null) y la receta de cada producto
 * solo si ese producto todavía no tiene una (las que se editen en el panel se respetan).
 */
import { site } from "../content/site.ts";
import postgres from "postgres";
import { inventoryItems, productComponents, products } from "../content/products.ts";
import { beers } from "../content/beers.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta DATABASE_URL");
  process.exit(1);
}
const force = process.argv.includes("--force");
const sql = postgres(url, { prepare: false, max: 1 });

try {
  await sql.begin(async (tx) => {
    // Cervezas primero: los productos apuntan a ellas.
    const json = (v: unknown) => tx.json(v as postgres.JSONValue);
    for (const [i, b] of beers.entries()) {
      const row = {
        id: b.id,
        slug: b.slug,
        name: b.name,
        style: b.style,
        line: b.line ?? null,
        flavor: b.flavor ?? null,
        tagline: b.tagline,
        description: b.description,
        specs: json(b.specs),
        notes: json(b.notes),
        ingredients: json(b.ingredients),
        pairings: json(b.pairings),
        serving: b.serving,
        image: json(b.image),
        status: b.status,
        sort_order: i,
      };
      if (force) {
        await tx`insert into beers ${tx(row)} on conflict (id) do update set ${tx(row, ...(Object.keys(row).filter((k) => k !== "id") as (keyof typeof row)[]))}, updated_at = now()`;
      } else {
        await tx`insert into beers ${tx(row)} on conflict (id) do nothing`;
      }
      // Traducciones: solo si la cerveza aún no tiene (no pisa lo que el negocio escribió en el panel).
      if (b.translations && Object.keys(b.translations).length) {
        await tx`update beers set translations = ${json(b.translations)} where id = ${b.id} and translations = '{}'::jsonb`;
      }
    }

    // Paquetes armables recién creados: sus opciones van después de las piezas de inventario.
    const newMixes: typeof products = [];
    for (const [i, p] of products.entries()) {
      const row = {
        id: p.id,
        slug: p.slug,
        name: p.name,
        style: p.style,
        short_description: p.shortDescription,
        units_per_pack: p.unitsPerPack,
        price_cents: p.priceCents,
        currency: p.currency,
        status: p.status,
        featured: p.featured ?? false,
        specs: p.specs ? tx.json(p.specs as unknown as postgres.JSONValue) : null,
        // Las presentaciones de una cerveza heredan su foto (así una foto nueva de la cerveza se ve en todas).
        image: p.image && !p.beerId ? tx.json(p.image as unknown as postgres.JSONValue) : null,
        sku: p.sku ?? null,
        beer_id: p.beerId ?? null,
        presentation: p.presentation ?? null,
        mix_size: p.mix?.size ?? null,
        sort_order: i,
      };
      const always = ["slug", "units_per_pack", "sku"] as const;
      const editable = ["name", "style", "short_description", "specs", "image", "beer_id", "presentation", "price_cents", "status", "featured", "sort_order", "mix_size"] as const;
      const update = force ? [...always, ...editable] : always;
      const [saved] = await tx<{ created: boolean }[]>`
        insert into products ${tx(row)}
        on conflict (id) do update set ${tx(row, ...update)}
        returning (xmax = 0) as created`;
      if (p.mix && (saved.created || force)) newMixes.push(p);
      if (p.translations && Object.keys(p.translations).length) {
        await tx`update products set translations = ${json(p.translations)} where id = ${p.id} and translations = '{}'::jsonb`;
      }
    }

    await tx`
      insert into delivery_zones (id, name, sort_order, min_units)
      values ('cd-juarez', 'Ciudad Juárez', 0, ${site.delivery.minUnits})
      on conflict (id) do nothing`;
    for (const it of inventoryItems) {
      await tx`insert into inventory_items (id, name, unit) values (${it.id}, ${it.name}, ${it.unit}) on conflict (id) do nothing`;
    }
    for (const p of newMixes) {
      await tx`delete from product_mix_options where product_id = ${p.id}`;
      for (const [i, o] of p.mix!.options.entries()) {
        await tx`insert into product_mix_options (product_id, item_id, label, beer_id, sort_order) values (${p.id}, ${o.id}, ${o.label}, ${o.beerId ?? null}, ${i})`;
      }
    }
    for (const [productId, comps] of Object.entries(productComponents)) {
      const [has] = await tx`select 1 from product_components where product_id = ${productId} limit 1`;
      if (has) continue;
      for (const c of comps) {
        await tx`insert into product_components (product_id, item_id, quantity) values (${productId}, ${c.itemId}, ${c.quantity})`;
      }
    }
    // Punto de recogida: nace apagado hasta que el negocio confirme dirección y horario en el panel.
    await tx`
      insert into delivery_zones (id, name, kind, shipping_cents, active, sort_order)
      values ('recoger-cerveceria', 'Cervecería Drunk G.O.A.T.', 'pickup', 0, false, 10)
      on conflict (id) do nothing`;
  });
  console.log(`✓ ${beers.length} cerveza(s), ${products.length} productos y zonas de entrega cargados${force ? " (forzado)" : ""}.`);
} catch (err) {
  console.error("Error al sembrar:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end();
}
