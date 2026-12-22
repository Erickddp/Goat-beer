# Backend de pedidos y pagos: guía para el frontend y la operación

Estado al 2026-12-04: **flujo de compra completo** (paso de datos de entrega, pedido, pago, seguimiento),
**panel del negocio** en `/admin`, textos legales en borrador y endurecimiento de Fase 5.
Probado con 33 pruebas automáticas (incluye Postgres real) y compra de punta a punta en navegador (modo `manual`).
Falta: credenciales reales, datos y decisiones del cliente, y validación legal.

## Modos (`CHECKOUT_MODE`)

| Modo | Qué hace "Pagar" | Cuándo |
|---|---|---|
| `preview` (por defecto) | Valida el carrito y responde `coming_soon` (el modal de hoy) | Demo; mientras no haya base de datos |
| `manual` | Crea el pedido, aparta inventario 24 h, avisa al negocio y manda a `/pedido/[token]` para cerrar por WhatsApp | **Plan B**: si la pasarela no aprueba el giro o aún no hay cuenta |
| `mercadopago` | Crea el pedido y la preferencia de Checkout Pro; redirige a pagar | Lanzamiento con pago en línea |

Cambiar de modo es solo cambiar la variable y volver a desplegar. Nada del frontend cambia.

## Endpoints

### `POST /api/checkout` — crear pedido
Contrato en `lib/cart/types.ts` (`CheckoutRequest` → `CheckoutResult`).

```jsonc
{
  "lines": [{ "productId": "mezquite-stout-6", "quantity": 2 }],   // paquete armable: + "mix": { "<pieza>": 3, … }
  "locale": "es",
  "customer": { "name": "Ana Pérez", "phone": "656 123 4567", "email": "ana@correo.mx" },
  "delivery": { "method": "delivery", "zoneId": "cd-juarez", "street": "Av. Juárez 123",
                "neighborhood": "Centro", "postalCode": "32000", "references": "Portón negro" },
  // Recoger: { "method": "pickup", "zoneId": "recoger-cerveceria" } (sin dirección)
  "couponCode": "CABRA10",       // opcional; se valida en el servidor
  "notes": "Tocar fuerte",
  "ageConfirmed": true,          // casilla explícita, obligatoria
  "termsAccepted": true,         // casilla con enlace a términos y aviso, obligatoria
  "idempotencyKey": "uuid…"      // crypto.randomUUID() al abrir el paso de pago
}
```

Respuestas:
- `{ status: "redirect", url, orderToken }` → `window.location.assign(url)` (ya lo hace `lib/cart/store.ts`).
- `{ status: "error", message, fieldErrors? }` → `fieldErrors` trae un texto por campo
  (`customer.phone`, `delivery.postalCode`, `ageConfirmed`…) para pintarlo junto a cada input.
  HTTP 400 datos, 409 stock/precio/mínimo/zona/cupón (`fieldErrors.couponCode`), 429 demasiados intentos,
  502/503 pasarela o base caída.
- `{ status: "coming_soon" }` → modo preview o cuerpo sin `customer`/`delivery`.

Reglas: el servidor ignora cualquier precio que mande el navegador; junta líneas repetidas; máximo 20 líneas
y 48 unidades por línea; doble clic con la misma `idempotencyKey` devuelve el mismo pedido.

### `POST /api/checkout/quote` — total antes de pagar
`{ lines, zoneId?, couponCode? }` →
`{ mode, zones: [{ id, name, kind, shippingCents, minOrderCents, freeShippingFromCents, details }], quote }`.
`quote.ok` trae `subtotalCents`, `discountCents`, `shippingCents`, `totalCents`, `freeShippingRemainingCents`
("te faltan $X") y `coupon` / `couponError` (un cupón que no aplica no rompe la cotización: llega el mensaje y el
total sin descuento). Si no, `quote.message` listo para mostrar ("El pedido mínimo es de $300.00…"). No aparta inventario.

### Recoger, envío gratis y cupones
- **Zonas** (`delivery_zones.kind`): `delivery` pide dirección y cobra envío; `pickup` es un punto para recoger, sin
  envío ni dirección (`details` = dirección y horario que ve el comprador). La forma elegida debe coincidir con la zona.
- **Envío gratis**: `free_shipping_from_cents` por zona, contra el subtotal ya con descuento.
- **Cupones** (`coupons`): porcentaje, monto fijo o envío gratis; compra mínima (antes del descuento), tope de usos
  (con bloqueo de fila: dos personas a la vez no se pasan del tope), una vez por teléfono, vigencia y pausa.
  El uso se cuenta al crear el pedido y se devuelve si vence o se cancela sin pagar. Con descuento, Mercado Pago
  recibe un solo concepto con el total exacto (no acepta precios negativos).
- Avisos, `/pedido` y el panel muestran "Recoge en …", la línea de descuento y "Listo para recoger".

### Inventario por pieza (packs, surtidos y cervezas nuevas)
El stock vive en `inventory_items` (la botella física), no en el producto. Cada producto tiene una receta en
`product_components`: botella = 1 × botella, six = 6 ×, caja = 12 ×, un surtido = 2 × Stout + 2 × IPA…
- Lo vendible de un producto lo manda su pieza más escasa; las líneas del carrito que comparten pieza se cuentan juntas.
- Cada pedido guarda lo que apartó (`order_stock`): cambiar una receta no descuadra pedidos abiertos.
- `stock = null` = sin control (se vende sin límite, lo apartado se sigue contando). Producto sin receta = sin control.
- Cerveza nueva: alta de la pieza en el panel → producto(s) en la base (o `content/products.ts` + `npm run db:seed`)
  → receta y existencias en el panel.

### Cervezas y presentaciones
Modelo cerveza → presentaciones, vitrina agrupada (`buildListing`), `GET /api/catalog` y endpoints del panel
(`/api/admin/beers`, `POST /api/admin/products`): ver `catalogo-cervezas.md`.

### `GET /api/orders/[token]` y página `/pedido/[token]`
Estado público del pedido (número corto, estado, totales, artículos; sin teléfono ni dirección completos).
Mercado Pago regresa aquí. Si el webhook aún no llega, la página llama a `POST /api/orders/[token]` con el `payment_id`:
el servidor consulta el pago real, lo aplica y avisa al negocio si quedó pagado (antes el aviso esperaba al cron).
Muestra "Pago no aprobado" con botón para reintentar, o "Ya generaste tu ficha" para OXXO/SPEI.
La página vacía el carrito cuando el pedido quedó pagado o enviado por WhatsApp.
**TODO(frontend):** la página es funcional con los estilos del sitio, falta el diseño final.

### `POST /api/checkout/webhook` — Mercado Pago
Registrar `https://<dominio>/api/checkout/webhook` con el evento **Pagos** y copiar la clave secreta a `MP_WEBHOOK_SECRET`.
Verifica firma, **consulta el pago real a la API**, compara monto y moneda contra el pedido y aplica el estado:

| Pago | Efecto |
|---|---|
| `approved` (monto correcto) | Pedido `paid`, se descuenta del stock, aviso al negocio |
| `approved` (monto distinto) | No se marca pagado; `needs_review = true` |
| `pending` / `in_process` (OXXO, SPEI) | Se extiende el apartado hasta el vencimiento de la ficha (máx. 4 días) |
| `rejected` / `cancelled` | Se registra; la persona puede reintentar con otra tarjeta hasta que venza el apartado |
| `refunded` / `charged_back` | Pedido `refunded`, regresa stock si aún no se enviaba; contracargo → revisión |
| Llega pagado un pedido ya vencido | Se acepta, toma el stock que haya y se marca para revisión |

Repetidos y fuera de orden no duplican nada: un aprobado nunca se pisa con un rechazo posterior.

### Paso de datos de entrega (frontend)
"Pagar" en el carrito llama a `POST /api/checkout/quote`. Si el modo es `manual` o `mercadopago` y hay zonas activas,
abre `components/cart/CheckoutDetails.tsx`: nombre, teléfono, correo opcional, zona (selector si hay más de una),
dirección, referencias, notas, total cotizado en vivo y las dos casillas obligatorias (mayoría de edad, términos y aviso).
Errores de campo junto a cada input, botón bloqueado mientras se envía, misma `idempotencyKey` por apertura.
Los datos de contacto se recuerdan en el navegador para la siguiente compra. En modo `preview` sigue el modal "muy pronto".

### Panel del negocio: `/admin`
Página para el celular que usa la API de admin. Ver [Acceso al panel](#acceso-al-panel).

### Acceso al panel

- **Face ID / huella (passkeys, WebAuthn):** se activa por dispositivo en *Ajustes*. La llave queda atada al dominio con que se registró: si el sitio cambia de dominio (p. ej. de `goat-beer.vercel.app` a uno propio), hay que activarla otra vez.
- **Clave:** la clave propia del negocio (hash scrypt en `admin_password`) o el `ADMIN_TOKEN`, que sigue funcionando como llave maestra si se olvida la otra. Cambiar la clave cierra las sesiones de los demás dispositivos.
- **Sesión:** cookie `__Host-goat_admin` (HttpOnly, Secure, SameSite=Strict). "Recordar este dispositivo" = 30 días; sin marcar, 12 h y se borra al cerrar el navegador. En la base solo va el hash del token (`admin_sessions`). Los cambios con cookie exigen el mismo origen (anti-CSRF).
- **Bloqueo:** 10 claves o llaves fallidas por IP en 15 min → fuera 15 min.
- Rutas: `GET/POST/DELETE /api/admin/session`, `GET/DELETE /api/admin/sessions`, `GET/PUT /api/admin/password`, `GET/POST /api/admin/passkeys`, `POST /api/admin/passkeys/options`, `DELETE /api/admin/passkeys/:id`, `POST /api/admin/passkeys/login/options`, `POST /api/admin/passkeys/login`.
- Scripts, n8n y hojas siguen usando `Authorization: Bearer <ADMIN_TOKEN>`.
Pestañas **Por atender** (pagados + preparando), **En camino**, **Esperando pago**, **Revisar** y **Todos**, con contadores;
se actualiza sola cada 30 s. El detalle trae WhatsApp y teléfono del cliente, dirección con enlace al mapa,
artículos, total, botones de estado (💵 Ya pagó, 🍺 Preparando, 🛵 En camino, ✅ Entregado, cancelar/reembolsar con
confirmación), nota para el historial y "Ya lo revisé" para quitar la marca de revisión.

### Resumen del dueño (`/admin` → Resumen, la pestaña que abre primero)
- **Tienda abierta / en pausa:** un botón pausa las ventas (vacaciones, sin producto, mantenimiento) con un mensaje
  opcional. La tienda se sigue viendo con un aviso, el carrito no deja pagar y el servidor rechaza cotizar y crear
  pedidos (`store_paused`), incluso en modo `preview`. Queda en la bitácora (entidad `settings`).
- **Ventas pagadas** hoy, 7 y 30 días (zona horaria `BUSINESS_TIME_ZONE`, por defecto Ciudad Juárez) y **por atender**
  (por preparar o entregar, en camino, esperando pago, revisar).
- **Inventario por urgencia:** agotado → quedan pocas → bien, con disponibles, apartadas, vendidas en 30 días,
  "alcanza para ~N días" y cuántas se pueden vender de cada presentación. Ahí mismo: **Sumar** lo que llegó
  (se suma en la base, no pisa ventas en curso) y **Avisar con** (umbral propio; vacío = `LOW_STOCK_DEFAULT`, 12).
- **Lo más vendido** en 30 días.

**Alertas de inventario** (`lib/inventory/`): cada vez que algo mueve inventario (pedido nuevo, pago, cancelación,
vencimiento, ajuste en el panel, botón de Telegram y el cron) se recalcula el nivel de cada pieza y se avisa **solo
si empeoró** (bien → pocas, pocas → agotado), una vez: el nivel se guarda en `inventory_items.alert_level` y se
reinicia al reponer. Va a Telegram del negocio, al correo del equipo y a n8n (`stock.alert`). Al agotarse, la tienda
ya lo muestra agotado y el checkout no deja comprarlo (eso ya lo hacía el inventario por pieza). El resumen
diario del cron incluye lo que está por reponer.

API: `GET /api/admin/overview`, `GET|PATCH /api/admin/settings` (`{ "paused": true, "message": "…" }`),
`PATCH /api/admin/items/[id]` con `addStock` o `lowStockAt`. `GET /api/catalog` incluye `store` para un front nuevo.

### Reseñas reales
- **Compra verificada**, quien recibió su pedido: al marcarlo **Entregado**, el mensaje al cliente lleva `…/pedido/<token>#resena` y esa
  página muestra el formulario (estrellas, texto, nombre con el que se publica, ciudad y casilla de autorización).
  Una por pedido, sin enlaces ni correos; `POST /api/orders/[token]/review` (10 por hora por IP).
- **Sin pedido**, quien compró por Instagram, WhatsApp o en un punto de venta: botón "Dejar mi reseña" del home o el
  enlace directo `/#opinar` (para DM o QR). `POST /api/reviews` (5 por hora por IP, campo trampa, máximo 200 por
  aprobar). Nunca lleva "compra verificada" ni cuenta para las estrellas de Google.
- **Foto y perfil** (opcionales): foto, foto de perfil y usuario de Instagram. El navegador reduce las fotos a JPEG y el
  servidor las revisa y les quita los metadatos. Viven en Postgres (`review_photos`), sin servicio ni llave extra, y
  entran en los respaldos. `GET /api/reviews/[id]/photo|avatar` solo da las publicadas; el panel usa
  `GET /api/admin/reviews/[id]/photo|avatar`.
- Entran **por aprobar** y avisan al negocio (Telegram y n8n `review.created`). En `/admin` → Resumen → Reseñas se
  **publican tal cual u ocultan** (el texto nunca se edita); queda en la bitácora (entidad `review`).
- El home muestra las publicadas desde la primera; sin ninguna, una invitación a opinar. Una oculta se puede borrar para
  siempre con sus fotos (`DELETE /api/admin/reviews/[id]`). API: `GET /api/admin/reviews?status=pending|published|rejected|all`, `PATCH /api/admin/reviews/[id]`.

### Exportar pedidos y reporte semanal
- `/admin` → Resumen → **Descargar pedidos (CSV)**: rango de fechas (hora del negocio), solo cobrados o todos. Una fila por
  producto con totales del pedido; abre bien en Excel (BOM) y neutraliza fórmulas en nombres. `GET /api/admin/orders/export?from=&to=&all=1`.
- **Reporte semanal** los lunes (en el cron diario, o `?weekly=1`): ventas de la semana contra la anterior, ticket
  promedio, clientes nuevos y que repiten, % que recoge, lo más vendido, cupones y reseñas por aprobar. Telegram + n8n
  (`report.weekly`, para guardarlo en una hoja).

### Tienda desde el panel (`/admin` → Tienda)
- **Productos:** precio (vacío = por confirmar), estado (a la venta, próximamente, oculto) y receta ("qué lleva cada
  unidad"), con vendidos en 30 días y cuántos se pueden vender ahora.
- **Inventario:** existencias por pieza (vacío = sin límite), apartadas, salidas en 30 días y qué productos la usan;
  alta de piezas nuevas. No pueden bajar de lo apartado por pedidos en pago.
- **Zonas:** envío, mínimo, envío gratis desde, detalles, activa; alta de zonas y puntos de recogida (nacen apagados).
- **Cupones:** alta (código, tipo, valor, compra mínima, usos, vence, una vez por cliente), pausar/reactivar,
  con usos, pedidos pagados y monto descontado.
Cada cambio queda en `admin_audit` y se ve en "Últimos cambios" con su nota. La tienda pública lo muestra en la siguiente visita.
API: `GET /api/admin/catalog`, `PATCH /api/admin/products/[id]` (`priceCents`, `status`, `components`, `priceTiers`,
`mixSize`, `mixOptions`, `note`; ver `catalogo-cervezas.md` para volumen y "arma tu six"),
`POST /api/admin/items`, `PATCH /api/admin/items/[id]` (`stock`, `addStock`, `lowStockAt`, `name`, `unit`, `note`),
`POST /api/admin/zones`, `PATCH /api/admin/zones/[id]`, `GET|POST /api/admin/coupons`, `PATCH /api/admin/coupons/[code]`.

### Admin: `GET /api/admin/orders`, `GET|PATCH /api/admin/orders/[id]`
Cabecera `Authorization: Bearer <ADMIN_TOKEN>`. La usa `/admin`; también sirve para n8n o una hoja.
Tokens equivocados cuentan contra la IP: 10 cada 15 min y luego responde 429.

```bash
# Pedidos por atender (varios estados separados por coma) y conteos por estado
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<dominio>/api/admin/orders?status=paid,preparing&counts=1"
# Pedidos que necesitan revisión
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<dominio>/api/admin/orders?review=1"
# Cambiar estado (avisa al cliente por los canales configurados; "notifyCustomer": false para no avisar)
curl -X PATCH -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"shipped","note":"Va en camino con Luis"}' "https://<dominio>/api/admin/orders/<id>"
# Quitar la marca de revisión
curl -X PATCH -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"reviewed":true}' "https://<dominio>/api/admin/orders/<id>"
```

Estados: `pending → paid → preparing → shipped → delivered`; también `cancelled`, `refunded`, `expired`, `rejected`.
El `GET` de un pedido devuelve `allowedNext`. Cancelar/reembolsar antes de enviar regresa el stock; después, no.
Pedidos manuales: el negocio los pasa a `paid` cuando recibe la transferencia o el efectivo.

### `GET /api/cron/orders`
Vence apartados, reintenta avisos fallidos, limpia el límite de peticiones. Cabecera `Bearer <CRON_SECRET>`.
`vercel.json` lo agenda una vez al día a las 8:07 de Ciudad Juárez (15:07 UTC, límite de Vercel Hobby) con `?digest=1`:
además manda al Telegram del negocio el **resumen del día** (ventas de 24 h, por entregar, pagados que llevan
más de 12 h sin salir y pedidos por revisar; si no hay nada, no manda nada). El checkout también vence apartados al vuelo.
Para hacerlo cada 5 min: nodo Schedule en n8n → HTTP GET **sin** `digest` con la cabecera.

### Textos legales, SEO y seguridad
- `/terminos` y `/aviso-de-privacidad`: borradores en `content/legal.ts` que describen lo que el sitio hace de verdad
  con los datos. Toman razón social, RFC, domicilio y correo de `site.legal.business` (hoy "por confirmar").
  **Los debe validar el abogado o contador del cliente.**
- `robots.txt`, `sitemap.xml` y la meta `robots`: no se indexa nada hasta poner `SITE_INDEXABLE=1` al lanzar.
- Cabeceras en `next.config.ts`: `nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, HSTS,
  `Permissions-Policy`, y `/pedido/*` sin caché y sin referer (el token no se filtra a otros sitios).
- Páginas 404 y de error con la marca.

### Revisión de seguridad (2026-12-04)
Revisado: SQL (sin concatenar valores), comparaciones de claves en tiempo constante, firma de Mercado Pago y de
Telegram, precios siempre calculados en el servidor, tokens de pedido, escape de HTML en avisos, RLS en todas las
tablas, `npm audit` sin vulnerabilidades y sin secretos en el repo. Corregido:

| Riesgo | Corrección |
|---|---|
| Apartar inventario con pedidos falsos | Máximo `OPEN_ORDERS_PER_CLIENT` (3) pedidos esperando pago por cliente (hash de IP, `orders.client_hash`) y por teléfono; máximo 60 piezas por pedido en línea (más = mayoreo por WhatsApp). |
| Mandar mensajes a correos o teléfonos ajenos | Al crear el pedido solo se avisa al negocio; el cliente recibe mensajes cuando hay pago o cambio confirmado. |
| IP falsificable en los límites | En Vercel se usa `x-real-ip`; fuera, el último salto de `x-forwarded-for` o `TRUSTED_IP_HEADER`. |
| Fuerza bruta a `/admin` | Bloqueo real de 15 min tras 10 claves equivocadas por IP; si la base falla, el bloqueo falla cerrado. |
| Webhook sin firma | En producción (`VERCEL_ENV=production`) sin `MP_WEBHOOK_SECRET` se rechaza; el pago se recupera por la página del pedido y el cron. |
| Adivinar cupones | Un solo mensaje para "no existe / pausado / vencido / aún no empieza"; la cotización ya tiene tope de 60 por 10 min. |
| Cuerpos enormes | Todas las rutas leen JSON con tope (16 KB; 2 KB en `/api/orders/[token]`, 64 KB Telegram). |
| `/api/health` revelaba la configuración | Público: solo `ok` y base. Detalle con `Authorization: Bearer <CRON_SECRET>`. |
| Ids raros daban error 500 | Validación de uuid y de `decodeURIComponent` en rutas del panel. |

Pendiente consciente: no hay `script-src` en la CSP (los nonces obligan a renderizar todo dinámico y se pierde el
prerender). "Una vez por cliente" en cupones se basa en el teléfono, que no se verifica: es de mejor esfuerzo.
La frescura del `ts` de la firma de Mercado Pago no se valida (reenviar un aviso solo vuelve a consultar el pago).

### `GET /api/health`
Público: `{ ok, database }`. Con `Authorization: Bearer <CRON_SECRET>`: modo e integraciones configuradas (sin valores),
estado del respaldo (`backup: { configured, ok, lastOkAt }`) y `openErrors24h`.

### Estadísticas y Google (detalle en `estadisticas-y-google.md`)
- `POST /api/e` (público, sin cookies, 300 por IP cada 10 min): pageview, add_to_cart, checkout_start, whatsapp_click, social_click.
- `GET /api/admin/stats?days=7|30|90|365`: visitantes, fuentes, páginas, dispositivos, embudo y ventas contra el periodo anterior.
- JSON-LD: `lib/seo/jsonld.ts` (negocio en `/`, producto con ofertas y estrellas reales en `/tienda/[slug]`).

### Respaldos y errores (detalle en `respaldos-y-errores.md`)
- `GET /api/cron/backup` (Bearer `CRON_SECRET`, diario 9:37 UTC): vuelca, cifra, guarda en Blob y borra los viejos.
- `GET /api/admin/backups` estado + lista · `POST` respaldar ahora (6/h) · `GET /api/admin/backups/[name]` descarga (cifrado).
- `GET /api/admin/errors` errores sin revisar · `PATCH { ids } | { all: true }` marcar revisados.
- `POST /api/errors` (público, 30 por IP cada 10 min, solo mismo origen): errores del navegador.
- `instrumentation.ts` → `onRequestError` → `lib/observability/report.ts` (`reportError`, nunca lanza).
- Scripts: `npm run db:backup -- --out archivo.goatbk`, `npm run db:restore -- archivo.goatbk [--yes]`.

## Avisos de pedido

Telegram con botones y WhatsApp al comprador: ver [automatizacion-ventas.md](automatizacion-ventas.md).


| Evento | Cuándo | Telegram (negocio) | WhatsApp (comprador) | n8n | Correo |
|---|---|---|---|---|---|
| `order.created` | Pedido manual creado | ✓ con botón "Ya pagó" | ✓ | ✓ | Negocio + comprador |
| `order.paid` | Pago confirmado | ✓ con botones | ✓ | ✓ | Negocio + comprador |
| `order.status_changed` | Cambio de estado | Se edita el mensaje | En camino, entregado, cancelado | ✓ | Comprador |
| `stock.alert` | Una pieza queda baja o agotada | ✓ | — | ✓ | Negocio |
| `review.created` | Llega una reseña por aprobar | ✓ | — | ✓ | — |
| `report.weekly` | Lunes, con el cron diario | ✓ | — | ✓ | — |

n8n recibe el JSON con `order.customer.whatsappUrl`, artículos, totales y dirección, firmado en
`X-Goat-Signature: sha256=<HMAC del cuerpo con N8N_WEBHOOK_SECRET>`. Desde ahí: WhatsApp al negocio y al cliente,
hoja de pedidos, etc. Si un aviso falla, el cron lo reintenta (pedidos de los últimos 3 días sin `notified_at`).

## Pruebas

### Mercado Pago simulado (sin credenciales)
```bash
MP_WEBHOOK_SECRET=secreto-local npm run mp:mock          # http://localhost:4010
MP_API_URL=http://localhost:4010 MP_ACCESS_TOKEN=TEST-local MP_WEBHOOK_SECRET=secreto-local \
CHECKOUT_MODE=mercadopago DATABASE_URL=… npm run dev
```
"Ir a pagar" abre una pantalla para elegir: tarjeta aprobada, rechazada, OXXO o SPEI pendiente, o monto distinto.
Manda el webhook firmado igual que Mercado Pago y regresa a `/pedido`. `POST localhost:4010/pagos/<id>/estado`
con `{"status":"approved"}` simula que pagaron la ficha de OXXO; `refunded` o `charged_back`, reembolso o contracargo.
`MP_MOCK_WEBHOOK_DELAY_MS=10000` retrasa el webhook para probar que `/pedido` confirma el pago al regresar.

Probado el 2026-12-04 de punta a punta en navegador: aprobado, rechazado y reintento, OXXO pendiente → pagado
(la página cambia sola), monto distinto → revisión, reembolso → regresa stock, firma falsa → 401,
regreso sin webhook → pagado en ~1 s y aviso al negocio.

### Automáticas

```bash
npm test                                   # lógica pura (validación, cotización, estados, firma)
createdb goat_test && DATABASE_URL=postgres://…/goat_test npm run db:migrate
TEST_DATABASE_URL=postgres://…/goat_test npm test   # + integración: concurrencia, idempotencia, pagos, vencimientos
```

### De punta a punta (navegador real): `npm run e2e`
```bash
npm i -D playwright && npx playwright install chromium   # una vez, si no está
createdb goat_e2e
E2E_DATABASE_URL=postgres://…/goat_e2e npm run e2e        # ~3 min: compila en .next-e2e, levanta sitio y simulador
```
Borra y recrea la base indicada (se niega si el nombre no incluye "test" o "e2e"). Escenarios: tarjeta aprobada,
rechazo con reintento, OXXO pendiente → pagado, monto distinto → revisión, recoger + cupón → listo para recoger,
envío gratis, firma falsa → 401, panel (clave incorrecta, inventario por pieza, cupones).
`E2E_SKIP_BUILD=1` reutiliza el build anterior.

## Lo que falta para cobrar de verdad
1. ~~Frontend: paso de datos de entrega~~ Hecho (2026-12-04). El diseño de `/pedido` es funcional; se pule con los assets finales.
2. **Cliente:** cuenta de Mercado Pago aprobada para su giro, precios, costo de envío y mínimo, inventario, WhatsApp.
3. **Erick:** variables en Vercel (`DATABASE_URL`, `CHECKOUT_MODE`, `MP_*`, `ADMIN_TOKEN`, `CRON_SECRET`, avisos),
   `npm run db:migrate` en producción, registrar el webhook en Mercado Pago, pagos de prueba con tarjetas de sandbox.
4. **Legal:** validar los borradores de `/terminos` y `/aviso-de-privacidad` y llenar `site.legal.business`.
