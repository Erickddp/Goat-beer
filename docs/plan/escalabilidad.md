# Escalabilidad: más cervezas, paquetes y cambios de UX

Revisión del 2026-12-04 sobre lo que ya está construido.

## Ya resuelto

| Tema | Cómo quedó |
|---|---|
| Inventario con varias presentaciones | Stock por pieza física (`inventory_items`) y receta por producto (`product_components`). Botella, six, caja y surtidos comparten existencias; cada pedido guarda lo que apartó (`order_stock`). |
| Packs surtidos fijos ("2 Stout + 2 IPA + 2 Lager") | Un producto con tres componentes. Se arma desde el panel sin tocar código. |
| Cerveza nueva | Alta de la pieza en el panel → producto en la base o en `content/products.ts` (+ `npm run db:seed`) → receta, precio y existencias en el panel. |
| Promociones | Cupones (porcentaje, monto, envío gratis) con tope, vigencia y una vez por cliente; envío gratis por zona. |
| Formas de entrega | Zonas a domicilio y puntos de recogida, con su mínimo, costo, envío gratis y detalles. Varias por ciudad. |
| Cambios de UX | La tienda no conoce ids de producto; los datos vienen de `content/` o de la base con la misma forma (`Product`). El copy vive en `content/i18n/es.ts` y los colores en tokens de Tailwind. El checkout y el panel hablan con la API documentada en `backend-api.md`: se puede rediseñar la UI sin tocar reglas de cobro. |
| Ilustración del pack | La tarjeta dibuja 1, 3 o 5 botellas según el tamaño (4, 8, 24… usan la más cercana). |
| Ficha por cerveza | Tabla `beers` (semilla en `content/beers.ts`) y página `/tienda/[slug]` con datos estructurados, en el sitemap. Las cervezas nuevas del panel tienen página sin volver a publicar. |
| Una tarjeta por cerveza | `buildListing` agrupa presentaciones; la tarjeta trae selector botella / six / caja con precio por botella y ahorro. Sabores por `line`. Contrato para el UX en `catalogo-cervezas.md`. |
| Alta desde el panel | Cervezas, sabores y presentaciones se crean y editan en `/admin` (o por API), con bitácora. |
| Red de seguridad | 63 pruebas automáticas (`npm test`) y `npm run e2e` con 8 escenarios de compra en navegador. Cualquier cambio grande de UX se valida con estas dos. |

## Recomendado antes de tener 3 o más cervezas

1. ~~Agrupar presentaciones por cerveza~~ Hecho: una tarjeta por cerveza con selector (`docs/plan/catalogo-cervezas.md`).
2. ~~Ficha por cerveza en datos~~ Hecho: `content/beers.ts` + `/tienda/[slug]`. Falta que las secciones del home
   (Ficha técnica, Notas, Ingredientes, Maridaje) dejen de ser solo de la Stout cuando haya una segunda cerveza.
3. **Fotos por producto desde el panel.** Hoy todas usan la botella de la Stout. Subida a Vercel Blob y campo `image`.

## Cuando el cliente lo pida

- **"Arma tu six"** (el comprador elige las 6). Hoy los surtidos son fijos. Se modela como producto configurable:
  la línea del carrito lleva la selección y el servidor arma los componentes de esa línea con la misma reserva por pieza.
- **Precios por volumen** (p. ej. 10 % en 3+ cajas): regla en `quoteOrder`, igual que los cupones.
- **Club / suscripción mensual** (en México cobran $549–720 al mes): Mercado Pago tiene suscripciones; requiere
  cuentas de cliente, que hoy no existen a propósito (la compra es sin registro).
- **Inglés para El Paso:** `content/i18n/en.ts` con la misma forma que `es.ts`, y elegir el idioma por ruta.
