# Backend de pedidos y pagos: guía para el frontend y la operación

Estado al 2026-12-02: **backend de Fase 3 y la parte de servidor de Fase 4 terminados y probados**
(pruebas automáticas contra Postgres real + flujo completo con un Mercado Pago simulado).
Falta: la UI del paso de datos de entrega (frontend), credenciales reales y decisiones del cliente.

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
  "lines": [{ "productId": "mezquite-stout-6", "quantity": 2 }],
  "locale": "es",
  "customer": { "name": "Ana Pérez", "phone": "656 123 4567", "email": "ana@correo.mx" },
  "delivery": { "zoneId": "cd-juarez", "street": "Av. Juárez 123", "neighborhood": "Centro",
                "postalCode": "32000", "references": "Portón negro" },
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
  HTTP 400 datos, 409 stock/precio/mínimo/zona, 429 demasiados intentos, 502/503 pasarela o base caída.
- `{ status: "coming_soon" }` → modo preview o cuerpo sin `customer`/`delivery`.

Reglas: el servidor ignora cualquier precio que mande el navegador; junta líneas repetidas; máximo 20 líneas
y 48 unidades por línea; doble clic con la misma `idempotencyKey` devuelve el mismo pedido.

### `POST /api/checkout/quote` — total antes de pagar
`{ lines, zoneId? }` → `{ mode, zones: [{ id, name, shippingCents, minOrderCents }], quote }`.
`quote.ok` trae `subtotalCents`, `shippingCents`, `totalCents`; si no, `quote.message` listo para mostrar
("El pedido mínimo es de $300.00…"). No aparta inventario.

### `GET /api/orders/[token]` y página `/pedido/[token]`
Estado público del pedido (número corto, estado, totales, artículos; sin teléfono ni dirección completos).
Mercado Pago regresa aquí; si el webhook aún no llega, la página consulta el pago con `payment_id` y lo aplica.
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

### Admin: `GET /api/admin/orders`, `GET|PATCH /api/admin/orders/[id]`
Cabecera `Authorization: Bearer <ADMIN_TOKEN>`. Pensado para n8n, una hoja o el futuro panel.

```bash
# Pedidos pagados
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<dominio>/api/admin/orders?status=paid"
# Pedidos que necesitan revisión
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<dominio>/api/admin/orders?review=1"
# Cambiar estado (avisa al cliente por los canales configurados; "notifyCustomer": false para no avisar)
curl -X PATCH -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"shipped","note":"Va en camino con Luis"}' "https://<dominio>/api/admin/orders/<id>"
```

Estados: `pending → paid → preparing → shipped → delivered`; también `cancelled`, `refunded`, `expired`, `rejected`.
El `GET` de un pedido devuelve `allowedNext`. Cancelar/reembolsar antes de enviar regresa el stock; después, no.
Pedidos manuales: el negocio los pasa a `paid` cuando recibe la transferencia o el efectivo.

### `GET /api/cron/orders`
Vence apartados, reintenta avisos fallidos, limpia el límite de peticiones. Cabecera `Bearer <CRON_SECRET>`.
`vercel.json` lo agenda una vez al día (límite de Vercel Hobby). El checkout también vence apartados al vuelo.
Para hacerlo cada 5 min: nodo Schedule en n8n → HTTP GET con la cabecera.

### `GET /api/health`
Estado de base, modo y qué integraciones están configuradas (sin mostrar secretos). Para monitoreo.

## Avisos de pedido

Telegram con botones y WhatsApp al comprador: ver [automatizacion-ventas.md](automatizacion-ventas.md).


| Evento | Cuándo | Telegram (negocio) | WhatsApp (comprador) | n8n | Correo |
|---|---|---|---|---|---|
| `order.created` | Pedido manual creado | ✓ con botón "Ya pagó" | ✓ | ✓ | Negocio + comprador |
| `order.paid` | Pago confirmado | ✓ con botones | ✓ | ✓ | Negocio + comprador |
| `order.status_changed` | Cambio de estado | Se edita el mensaje | En camino, entregado, cancelado | ✓ | Comprador |

n8n recibe el JSON con `order.customer.whatsappUrl`, artículos, totales y dirección, firmado en
`X-Goat-Signature: sha256=<HMAC del cuerpo con N8N_WEBHOOK_SECRET>`. Desde ahí: WhatsApp al negocio y al cliente,
hoja de pedidos, etc. Si un aviso falla, el cron lo reintenta (pedidos de los últimos 3 días sin `notified_at`).

## Pruebas

```bash
npm test                                   # lógica pura (validación, cotización, estados, firma)
createdb goat_test && DATABASE_URL=postgres://…/goat_test npm run db:migrate
TEST_DATABASE_URL=postgres://…/goat_test npm test   # + integración: concurrencia, idempotencia, pagos, vencimientos
```

## Lo que falta para cobrar de verdad
1. **Frontend:** paso de datos de entrega en el drawer/modal (usa `quote` y `checkout` de arriba) y diseño de `/pedido`.
2. **Cliente:** cuenta de Mercado Pago aprobada para su giro, precios, costo de envío y mínimo, inventario, WhatsApp.
3. **Erick:** variables en Vercel (`DATABASE_URL`, `CHECKOUT_MODE`, `MP_*`, `ADMIN_TOKEN`, `CRON_SECRET`, avisos),
   `npm run db:migrate` en producción, registrar el webhook en Mercado Pago, pagos de prueba con tarjetas de sandbox.
4. **Legal:** aviso de privacidad y términos reales (siguen como placeholder).
