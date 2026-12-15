# Automatización de ventas: del pago a la puerta

**Promesa al comprador:** en cuanto paga, sabe que su pedido está en proceso, y se entera de cada paso hasta su puerta.
**Promesa al negocio:** cada pedido pagado le llega al instante, con todo lo necesario para despacharlo, y lo opera con un toque.

## El flujo (probado de punta a punta el 2026-12-02)

1. El comprador paga en Mercado Pago (tarjeta o saldo: se aprueba en segundos).
2. Mercado Pago avisa al sitio. El sitio **consulta el pago real**, valida el monto y marca el pedido como pagado (respuesta en ~20 ms).
3. **Menos de 1 segundo después:**
   - **Telegram del negocio:** "💰 Pedido PAGADO #B8A320", con nombre, botón a su WhatsApp, dirección, referencias, artículos, total y los botones `🍺 Preparando` y `🛵 En camino`.
   - **WhatsApp del comprador:** "¡Salud, Carla! Recibimos tu pago de $400.00. Tu pedido #B8A320 ya se está preparando…", con su enlace de seguimiento.
   - **Página `/pedido/…`:** cambia sola a "Pagado" (consulta cada 4 s) y muestra la barra Pagado → Preparando → En camino → Entregado.
4. El negocio toca `🛵 En camino` en Telegram. El mensaje se actualiza ("Pedido En camino (@enrique)") con el botón `✅ Entregado`, y el comprador recibe su WhatsApp.
5. Si el comprador regresa de Mercado Pago antes de que llegue el aviso, la página confirma el pago por su cuenta. **No hay hueco.**

Candados:
- Solo el chat del negocio puede tocar los botones.
- Telegram firma cada clic con un secreto.
- Un pago con monto distinto **no** se marca pagado y llega con ⚠️ REVISAR.
- Cada cambio queda en el historial con quién lo hizo.
- Si un aviso falla, el cron lo reintenta.

## Por qué el pago da certeza

| Método | Confirmación | Recomendación |
|---|---|---|
| Tarjeta / saldo Mercado Pago | Inmediata | **Principal** |
| SPEI | Minutos | Aceptable |
| OXXO | Hasta que pagan en tienda (días) | Opcional: el pedido se aparta hasta que vence la ficha |
| Transferencia por WhatsApp (modo `manual`) | Cuando el negocio la ve y toca `💵 Ya pagó` | Plan B si Mercado Pago no aprueba el giro |

Con Checkout Pro, el dinero ya está cobrado y verificado cuando el pedido pasa a "Pagado". El sitio nunca confía en lo que diga el navegador.

## Puesta en marcha

### Telegram (hoy, sin esperar al cliente)
1. En @BotFather: `/newbot`, y copiar el token a `TELEGRAM_BOT_TOKEN`.
2. Crear un grupo "Pedidos GOAT", agregar el bot y sacar el id del grupo (empieza con `-100…`) a `TELEGRAM_CHAT_ID`.
3. `TELEGRAM_WEBHOOK_SECRET=$(openssl rand -hex 24)`.
4. Desplegar y correr una vez: `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://<dominio>/api/telegram/setup`.

### WhatsApp Cloud API (cuando el cliente active su número)
1. Meta Business: app de WhatsApp, número verificado y token permanente de usuario del sistema → `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.
2. Crear y mandar a aprobación estas plantillas (categoría **Utilidad**, idioma **es_MX**):

| Nombre | Texto |
|---|---|
| `goat_pago_confirmado` | ¡Salud, {{1}}! 🐐 Recibimos tu pago de {{2}}. Tu pedido #{{3}} ya se está preparando y te avisamos cuando salga a ruta. Síguelo aquí: {{4}} |
| `goat_pedido_recibido` | ¡Hola, {{1}}! Recibimos tu pedido #{{2}} por {{3}}. En un momento te escribimos para acordar el pago y la entrega. Síguelo aquí: {{4}} |
| `goat_pedido_estado` | Tu pedido #{{1}} ahora está: {{2}}. Síguelo aquí: {{3}}. Al entregar pediremos una identificación oficial. |

| `goat_aviso_pedido` (al negocio) | 🐐 {{1}} #{{2}} en la tienda en línea.<br>Cliente: {{3}}<br>Productos: {{4}}<br>Total: {{5}}<br>Entrega: {{6}}<br>Revisa y cambia el estado del pedido en tu panel: {{7}}<br>Recuerda pedir identificación al entregar. |

| `goat_reporte` (al negocio) | Hola, aquí va el reporte de tu tienda en línea de Drunk G.O.A.T.<br><br>{{1}}<br>{{2}}<br><br>Detalle en tu panel: {{3}} |

`goat_reporte` lleva el resumen diario, el reporte semanal, las alertas de inventario, las reseñas por aprobar, los errores y los respaldos fallidos (los mismos avisos que van a Telegram, en una línea).

**Comandos del dueño.** Enrique le escribe al número de la tienda "hoy", "semana" o "inventario" y el sitio le contesta con los datos (webhook `/api/whatsapp/webhook`). Es texto libre dentro de la ventana de 24 h que él abre al escribir: no necesita plantilla y no se cobra. Para activarlo, en la app de Meta → WhatsApp → Configuración → Webhook: URL `https://<dominio>/api/whatsapp/webhook`, token de verificación = `WHATSAPP_VERIFY_TOKEN`, suscribir el campo `messages`. `WHATSAPP_APP_SECRET` = Configuración de la app → Básica → Clave secreta. A otros números no se les contesta todavía.

`goat_aviso_pedido` le llega al dueño (`WHATSAPP_BUSINESS_TO`) en cada pedido nuevo y pagado, directo desde el sitio: no necesita n8n ni Telegram. El número que manda (el de la API) tiene que ser distinto del que recibe.

Al comprador solo se le avisa: pago confirmado, en camino, entregado y cancelado o reembolsado. No se le satura.

> Por verificar en la documentación de Meta al activarlo: la versión vigente de la Graph API (`WHATSAPP_API_VERSION`) y las reglas de plantillas para bebidas alcohólicas.

### n8n (opcional, para lo que no hace el sitio)
El sitio manda `order.created`, `order.paid` y `order.status_changed` firmados a `N8N_ORDERS_WEBHOOK_URL`. Cada evento trae `customerMessage` listo para enviar. Úsalo para:
- Guardar pedidos en una hoja.
- Mandar un reporte diario de ventas a Telegram.
- Llamar a `/api/cron/orders` cada 5 min.
- Más adelante, el agente de ventas por WhatsApp (fase 6).
