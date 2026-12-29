# Catálogo por cerveza: contrato para el UX

El UX va a cambiar mucho; el backend no debería. Este documento dice qué puede usar cualquier diseño nuevo
sin tocar reglas de cobro, inventario ni base de datos.

## Modelo

```
cerveza (beers)                         ← lo que va en el vaso: estilo, ABV/IBU/SRM, notas, maridajes, imagen, página
 ├─ line / flavor                       ← agrupa sabores: "Mezquite Stout" › "Original", "Café de olla"
 └─ presentaciones (products.beer_id)   ← lo que se compra: botella, six, caja, lata… con precio y receta
       └─ receta (product_components)   ← qué piezas de inventario consume (botella 355 ml × 6)
productos sueltos (beer_id null)        ← surtidos, mercancía, "próximamente"
```

- **Cerveza nueva o sabor nuevo** = una fila en `beers`. Cada sabor es su propia cerveza (ficha, página
  `/tienda/<slug>` e inventario propios) con el mismo `line`.
- **Presentación nueva** (lata, four pack, caja de 24) = un producto con `beerId`, `unitsPerPack` y receta.
  Estilo, ficha e imagen se heredan en vivo de la cerveza; `presentation` es la etiqueta del selector.
- **Estado**: una cerveza `hidden` oculta sus presentaciones y una `coming-soon` las deja sin venta,
  también en el checkout (`lib/catalog/sql.ts → EFFECTIVE_STATUS`).

## Lo que usa la UI

| Pieza | Dónde | Qué da |
|---|---|---|
| `getStorefront()` | `lib/catalog/server.ts` (servidor, en caché) | `{ beers, products }` |
| `buildListing(beers, products)` | `lib/catalog/listing.ts` (puro) | Una entrada por cerveza con `options` (etiqueta, precio, precio por botella, % de ahorro, stock, agotada), `defaultProductId`, `fromPriceCents`, `status`; después los productos sueltos y al final lo "próximamente". |
| `groupByLine(listing)` | igual | Sabores agrupados por línea, para un selector de sabor. |
| `useListing()` / `usePresentation(listing)` | `lib/catalog/use-listing.ts` (cliente) | Vitrina con el catálogo vigente y la presentación elegida. Sin diseño. |
| `GET /api/catalog` | público, caché 60 s | `{ beers, products, listing }` en JSON: para un front separado, una app o el agente de WhatsApp. |
| Carrito | `lib/cart/store.ts` | Sigue trabajando por `productId`: agregar la presentación elegida. |

La UI actual es una capa delgada encima de eso: `components/shop/BeerCard.tsx` (tarjeta con selector),
`PresentationPicker.tsx` (radios nativos), `ShopGrid.tsx`. Rediseñar = reemplazar esos tres archivos.

## Panel (`/admin` → Tienda → Cervezas) y API

- `POST /api/admin/beers`: alta (nace "Próximamente"). `PATCH /api/admin/beers/[id]`: cualquier campo, incluido `status` y `sortOrder`.
- `POST /api/admin/products`: alta de presentación (nace oculta). `PATCH /api/admin/products/[id]`: además de precio, estado y
  receta, `beerId`, `presentation`, `name`, `shortDescription`, `featured` (la que la tarjeta muestra primero) y `sortOrder`.
- Todo queda en la bitácora (`admin_audit`, entidad `beer`/`product`) y refresca la tienda al guardar.
- **Fotos**: en el panel, "Subir foto" en cada cerveza (y opcional por presentación: si no tiene, usa la de su
  cerveza). El navegador la reduce a WebP de 2000 px; `POST /api/admin/uploads` revisa el contenido real
  (PNG/JPG/WebP, 100–8000 px, ≤ 4 MB) y la guarda en Vercel Blob (`BLOB_READ_WRITE_TOKEN`); sin token, en local
  va a `public/media/uploads/`. Solo se aceptan imágenes de `/media/…` o de Vercel Blob. Las fotos reemplazadas
  no se borran del Blob (quedan como historial).

## Precios por volumen

- Cada presentación puede tener hasta 6 escalones: "desde 2 six, $330 c/u; desde 4, $310 c/u"
  (`products.price_tiers`, panel → Tienda → producto → "Precio por volumen").
- Se cuenta todo lo que lleva de ese producto en el carrito (dos six de distinta mezcla suman).
- Lo cobra el servidor (`lib/catalog/tiers.ts → unitPriceFor`, usado en `quoteOrder`); el pedido guarda el precio
  aplicado y el de lista (`order_items.list_price_cents`). Cupones y envío gratis se calculan sobre el subtotal ya con volumen.
- La UI recibe `product.priceTiers` / `option.tiers`; `nextTier()` da el "lleva 1 más y paga $X" si el diseño lo quiere.

## Arma tu six (paquetes armables)

- Es un producto suelto con `mixSize` (6) y opciones (`product_mix_options`: pieza de inventario + nombre + cerveza).
  No lleva receta fija: las botellas salen de lo que elige el cliente. En el panel: casilla "Paquete armable".
- La línea del carrito lleva la mezcla: `{ productId: "arma-tu-six", quantity: 1, mix: { "mezquite-stout-355": 3, "cafe-355": 3 } }`.
  Misma mezcla = misma línea; otra mezcla = otra línea (`lineKey`).
- El servidor revisa que sumen el tamaño, que cada opción siga a la venta (una cerveza oculta desaparece
  de las opciones; una próximamente llega con `soon: true`, se enseña y no se puede cobrar) y aparta **por botella elegida**. El pedido guarda la mezcla (`order_items.mix`) y el
  nombre con el detalle ("Arma tu six (3 Mezquite Stout + 3 Café de olla)") para Telegram, correo y Mercado Pago.
- Vitrina: `buildListing` devuelve `{ kind: "mix", size, options (con botellas libres), tiers }`;
  `components/shop/MixPackCard.tsx` es la tarjeta actual (contadores por cerveza). Rediseñar = reemplazar ese archivo.
- Sirve igual para una caja de 12 o un four pack armable: solo cambia `mixSize`.
- **Caja de 12 surtida** (`caja-12-surtida`, en la semilla): 12 botellas con los cuatro estilos y botón "3 de cada estilo".
  Mientras no tenga precio se pide por DM con la mezcla escrita, y ahí sí se pueden elegir estilos que aún no salen.
  Al ponerle precio en el panel pasa a cobrarse en línea, solo con los estilos que ya estén a la venta.

## Textos en inglés

- Cada cerveza y producto tiene una columna `translations jsonb` (`{"en": {...}}`, migración `0015`). Lo que falte cae al español, así que una cerveza nueva se puede vender en `/en/shop` sin traducir.
- En el panel: **Tienda → Cervezas → "Textos en inglés"** (nombre, estilo, frase, descripción, notas, ingredientes, maridajes, servicio y texto alternativo de la foto) y en cada producto la sección **"Textos en inglés"** (nombre, etiqueta del paquete y descripción corta). El contador "X de Y" dice cuánto falta.
- `GET /api/catalog?lang=en` devuelve el catálogo en inglés. Precios siempre en pesos (en inglés se muestran como `MX$`).
- Los nombres de los productos dentro de un pedido se guardan en español (son el registro del negocio).
- Textos fijos del sitio: `content/i18n/es.ts` y `en.ts` (una prueba revisa que tengan las mismas llaves). Textos legales en inglés: `content/legal.en.ts` (traducción de cortesía).

## Pendiente de diseño (no de backend)

- Cómo se ve el selector de sabor por línea (los datos ya están: `groupByLine`).
- Si el home muestra todas las cervezas o solo las destacadas (`ShopGrid` acepta `limit`).
- Las secciones del home (Ficha técnica, Notas, Ingredientes, Maridaje) siguen contando solo la Mezquite Stout.
