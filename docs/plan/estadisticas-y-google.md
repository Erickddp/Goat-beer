# Estadísticas de visitas y datos para Google

## Estadísticas (panel → Estadísticas)

Sistema propio, sin cookies y sin servicios externos (nada que contratar ni banner de cookies que poner).

**Qué se mide**
| Evento | Cuándo |
|---|---|
| `pageview` | cada página (también al navegar sin recargar). La 1.ª de la visita guarda de dónde llegó |
| `add_to_cart` | al agregar al carrito (producto y cantidad) |
| `checkout_start` | al pulsar Pagar en el carrito |
| `whatsapp_click` / `social_click` | clic en cualquier enlace a WhatsApp o a Instagram/Facebook/TikTok |

Las compras no se miden en el navegador: salen de la tabla `orders` (pagos confirmados), así que coinciden con el dinero real.

**Qué muestra:** visitantes, ventas, pedidos pagados y clics a WhatsApp contra el periodo anterior (7, 30, 90 días o 1 año);
visitantes y ventas por día; embudo visitante → carrito → pago → pedido → pagado; de dónde llegan; páginas más vistas;
dispositivo; productos agregados contra vendidos; y la tabla día por día. El reporte semanal de los lunes incluye
visitantes, porcentaje que compra y clics a WhatsApp.

**Privacidad (aviso actualizado):** no se guarda la IP. `visitor` = hash de IP + navegador + una sal que cambia cada
día y se descarta, así que se cuentan personas por día pero no se puede seguir a nadie ni saber quién es. No cuenta a
quien activa "No rastrear" / Global Privacy Control, ni robots, vistas previas de enlaces (WhatsApp, Facebook) o
herramientas como Lighthouse. Se borra a los 13 meses (cron diario). El panel no se mide.

**Saber qué publicación funciona:** en la bio y en cada publicación usar enlaces con `utm_source`, p. ej.
`https://drunkgoat.mx/?utm_source=instagram`, `…/tienda?utm_source=volante-feria`. Aparecen tal cual en "De dónde llegan".

**Límite:** "visitantes" suma personas por día; quien entra lunes y martes cuenta 2. Es el mismo criterio de Plausible.
Si más adelante se quiere más (mapas de calor, grabaciones), se agrega Vercel Web Analytics sin tocar esto.

API: `POST /api/e` (público, 300 por IP cada 10 min, solo mismo origen, responde 204 siempre) ·
`GET /api/admin/stats?days=7|30|90|365`.

## Datos para Google

**Ya publicado (JSON-LD de schema.org):**
- Inicio: el negocio y el sitio. Sin dirección pública sale como `Organization` con zona de servicio Ciudad Juárez;
  en cuanto se llene `site.local.streetAddress` pasa a `Brewery` (negocio local) con dirección, coordenadas, horario,
  rango de precios y enlace al mapa. Teléfono (WhatsApp) y redes (`sameAs`) entran solos al llenarse en `content/site.ts`.
- Cada cerveza (`/tienda/[slug]`): `Product` con una oferta por presentación (precio en MXN y si hay existencias),
  grado de alcohol y contenido. Precios en 0 o por confirmar no se publican. Las fotos de Vercel Blob se publican tal cual.
- Estrellas en Google: solo con reseñas reales publicadas y desde `REVIEWS_MIN_TO_SHOW` (3), con las últimas 5 reseñas.
- URL canónica en inicio, tienda, cada cerveza y páginas legales; título sin la marca repetida.

**Requisito de despliegue:** las páginas estáticas toman el dominio al compilar. En Vercel sale el dominio de
producción solo; si se usa dominio propio, poner `NEXT_PUBLIC_SITE_URL=https://dominio` antes del build.
Y `SITE_INDEXABLE=1` al lanzar (antes, el sitio pide no ser indexado).

**Para llenar con el cliente** (`content/site.ts` → `local`, debe coincidir letra por letra con Google):
dirección pública (si hay punto de venta o recogida), código postal, coordenadas, horario, enlace de Google Maps,
WhatsApp y redes.

**Pasos del dueño al lanzar**
1. Crear el **Perfil de Negocio de Google** (business.google.com): categoría "Cervecería", misma dirección/teléfono
   que el sitio; si solo reparte, marcar "Atiendo a clientes en su ubicación" y ocultar dirección; verificarlo.
2. Poner el enlace del sitio y la tienda en el perfil, Instagram y Facebook.
3. **Google Search Console**: dar de alta el dominio, enviar `https://dominio/sitemap.xml`, y revisar
   "Mejoras → Fragmentos de productos" a la semana.
4. Probar una ficha en https://search.google.com/test/rich-results (pegar la URL de la cerveza).
5. Pedir a los primeros clientes la reseña desde su página de pedido (ya les llega el enlace al entregar).
