# Plan de proyecto — Drunk G.O.A.T. Brewery

> Documento vivo. Es una **previa**: se revisa y se ajusta cada semana (ver "Revisión semanal").
> Creado: 2026-11-21 · Meta: **vender en línea desde el sitio a inicios de enero de 2027**.

## Estado de partida (2026-11-21)

Preview visual completa y sin backend: hero con secuencia de frames en canvas, las 11 secciones one-page,
tienda con carrito (Zustand) y modal de "pagos muy pronto", `/api/checkout` mock, datos en `content/`.
Detalle de pendientes de assets en `ASSETS_PENDIENTES.md`.

## Fases y calendario

| Fase | Documento | Semana | Fechas (aprox.) | Resultado |
|---|---|---|---|---|
| 1 | [Cerrar la preview](fase-1-cerrar-preview.md) | 1 | 23–29 nov | Preview verificada, desplegada y enviada al cliente |
| 2 | [Diseño nuevo y datos de pedidos](fase-2-diseno-y-datos.md) | 2 | 30 nov–6 dic | Assets nuevos integrados; catálogo e inventario en base de datos |
| 3 | [Checkout y pagos](fase-3-checkout.md) | 3 | 7–13 dic | Compra pagada de punta a punta en sandbox |
| 4 | [Operación y legal](fase-4-operacion-y-legal.md) | 4 | 14–20 dic | Avisos legales, envíos, notificaciones de pedido, permisos de venta |
| 5 | [Pruebas y lanzamiento](fase-5-pruebas-y-lanzamiento.md) | 5–6 | 21 dic–3 ene | Lanzamiento suave y luego público |
| 6 | [Después del lanzamiento](fase-6-post-lanzamiento.md) | 7+ | enero en adelante | Reseñas reales, inglés, agente de WhatsApp, 3D |

Material de apoyo:
- [Pendientes del cliente](pendientes-cliente.md): lo que hay que pedirle, con prioridad y fecha límite.
- [Cambio de diseño de botella](cambio-diseno-botella.md): qué se reemplaza y cómo, cuando el cliente entregue el diseño final.
- [Decisiones abiertas y riesgos](decisiones-y-riesgos.md).
- [Reparto semanal: quién hace qué](reparto-semanal.md).
- [Base de datos: guía de uso](base-de-datos.md).
- [Backend de pedidos y pagos: endpoints, modos y operación](backend-api.md).
- [Avances semanales para el cliente](../avances/).

## Alcance del primer lanzamiento

**Entra:** tienda con pago real, pedidos guardados, confirmación al cliente y aviso al negocio, zona de entrega
Ciudad Juárez, avisos legales reales, WhatsApp como respaldo, móvil primero.

**No entra** (para no apretar el calendario): inglés/El Paso, 3D, agente de ventas con IA, reseñas reales
(llegan tras las primeras ventas), otros estilos de cerveza ("Próximamente" se queda).

## Revisión semanal

Cada lunes (o al cierre de cada semana):
1. Marcar lo hecho en el documento de la fase (casillas `[x]`).
2. Mover lo que se atrasó a la semana siguiente y anotar el motivo en "Bitácora" abajo.
3. Revisar [pendientes del cliente](pendientes-cliente.md): ¿qué sigue sin llegar y a qué fase bloquea?
4. Decidir si el lanzamiento sigue en fecha o se activa el plan B (ver riesgos).

## Bitácora

| Fecha | Nota |
|---|---|
| 2026-11-21 | Plan inicial creado. Preview ya cubre las 11 secciones; falta cierre de calidad y datos del cliente. |
| 2026-11-21 | Fase 1 avanzada: build, lint y capturas OK; Lighthouse móvil home 85 / tienda 80. Falta desplegar a Vercel y enviar al cliente. |
| 2026-12-02 | **Backend de Fase 3 terminado** (y servidor de Fase 4: avisos y estados): checkout real con 3 modos (`preview`/`manual`/`mercadopago`), webhook con firma e idempotencia, apartado de inventario sin sobreventa, `/pedido/[token]`, API de admin, cron, avisos n8n/correo, límite de peticiones. 26 pruebas (incluye Postgres real). Falta UI del paso de entrega y credenciales/decisiones del cliente. |
| 2026-12-04 | **Compra completa en el sitio**: paso de datos de entrega con total en vivo, panel del negocio `/admin`, borradores de términos y aviso de privacidad, resumen diario por Telegram, cabeceras de seguridad, robots/sitemap y 404/error. 33 pruebas y compra de punta a punta en navegador (modo `manual`). Para cobrar solo falta lo del cliente: credenciales, precios, datos fiscales y validación legal. |
| 2026-12-07 | **Versión en inglés** en `/en` (`/en/shop`, `/en/shop/[slug]`, `/en/order/[token]`, `/en/privacy`, `/en/terms`) con su propio `<html lang>`, selector ES/EN, hreflang y sitemap bilingüe. Catálogo traducible desde el panel (`translations.en`, cae al español si falta); el pedido guarda su idioma y el comprador recibe mensajes, correos y errores de la API en inglés. El negocio sigue todo en español. Ver [catálogo](catalogo-cervezas.md#textos-en-inglés). |
| 2026-12-08 | **Acceso al panel sin pegar el `ADMIN_TOKEN`**: entrar con Face ID / huella (passkeys), sesión con cookie HttpOnly que se puede recordar 30 días, clave propia del negocio que se cambia en *Ajustes* (el `ADMIN_TOKEN` queda como llave maestra) y lista de dispositivos para cerrarlos a distancia. Ver [backend-api](backend-api.md#acceso-al-panel). |
| 2026-12-08 | **Rediseño híbrido claro y catálogo con próximas**: páginas en papel claro, hero/pedidos/footer en oscuro; header nuevo con menú de cervezas (escritorio) y menú a pantalla completa (móvil); columna de cervezas en el footer; 3 cervezas *Próximamente* de ejemplo (Lager de la Frontera, IPA del Desierto, Ámbar de Piloncillo) con su página; títulos, descripciones, keywords, `manifest` y `theme-color` para buscadores. Falta encender la indexación (`SITE_INDEXABLE=1`). |
| 2026-12-08 | **Pulido para celular**: barra del carrito al alcance del pulgar, próximas cervezas en tarjetas compactas (la tienda en celular pasó de ~6,500 px a la mitad), beneficios en una sola tarjeta, zonas seguras de iPhone, toques de 44 px y etiquetas de 12 px. |
| 2026-12-08 | **Animación y detalle**: vuelo de la botella al carrito con vibración, menú móvil escalonado, reseñas en carrusel con puntos, línea de progreso de lectura, respuesta al tocar y brillo en el CTA de WhatsApp. |

## Reglas que se mantienen durante todo el proyecto

- `content/` sigue siendo la única fuente de datos hasta que la Fase 2 la pase a base de datos; los componentes no cambian de forma.
- Los precios y el inventario **se recalculan siempre en servidor**; el cliente (navegador) nunca es fuente de verdad.
- Ninguna credencial en el repo: todo en variables de entorno de Vercel.
- Antes de decir "listo" en cualquier fase: `npm run build` sin errores y revisión visual a 375, 768, 1280 y 1920 px.
- Todo el copy en español, con la voz de la marca. Nada de reseñas ni nombres inventados que parezcan reales.
- Next.js de este repo puede traer cambios incompatibles con lo que se conoce: leer la guía en `node_modules/next/dist/docs/` antes de tocar rutas, handlers o configuración (ver `AGENTS.md`).
