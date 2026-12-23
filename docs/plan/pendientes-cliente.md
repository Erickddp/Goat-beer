# Pendientes del cliente

Lo que hay que pedirle y qué fase bloquea. **Enviar esta lista junto con la preview (Fase 1).**
Estado: `⬜ pendiente` · `🟨 en camino` · `✅ recibido`.

## Críticos (bloquean pagos o lanzamiento)

| # | Pendiente | Bloquea | Fecha límite | Estado |
|---|---|---|---|---|
| 1 | **Permisos/licencias** para vender y repartir cerveza a domicilio (confirmación escrita) | Fase 4 / lanzamiento | 6 dic | ⬜ |
| 2 | **Cuenta de la pasarela** (Mercado Pago o Stripe): alta con datos fiscales y bancarios del negocio | Fase 3 | 29 nov (iniciar) | ⬜ |
| 3 | **Precios definitivos** en MXN: botella, six pack, caja de 12. Botella $60 (22 dic); faltan six y caja | Fase 2–3 | 4 dic | 🟨 |
| 4 | **Zonas de entrega**, costo de envío, mínimo de compra, horarios y quién reparte. Mínimo 12 botellas y envío aprox. $500 (22 dic); falta quién paga el envío y a qué zona | Fase 3–4 | 11 dic | 🟨 |
| 5 | **Razón social, RFC y domicilio fiscal** (para avisos legales y facturación) | Fase 4 | 11 dic | ⬜ |
| 6 | **Número de WhatsApp** del negocio (con el que se atienden pedidos). Va en `NEXT_PUBLIC_WHATSAPP_NUMBER` | Fase 2 / 4 | 4 dic | ✅ |

## Diseño y marca

| # | Pendiente | Bloquea | Fecha límite | Estado |
|---|---|---|---|---|
| 7 | **Diseño final de botella y etiqueta** (texto correcto: "Drunk G.O.A.T. Brewery"). La misma para todos los estilos; solo cambian estilo, alcohol e IBU (22 dic). Falta el archivo | Fase 2 | 4 dic | 🟨 |
| 8 | **Videos nuevos** con la botella final: `pour` (10 s, mismo encuadre) y `overflow` | Fase 2 | 4 dic | ⬜ |
| 9 | **Logo** en SVG o PNG transparente (≥ 1024 px) | Fase 2 | 4 dic | ⬜ |
| 10 | **Foto de producto** con fondo transparente (botella; ideal también six pack y caja de 12) | Fase 2 | 4 dic | ⬜ |
| 11 | Confirmar **foto del maridaje de mole** (la actual parece caldo de res) o enviar otra | Fase 2 | 4 dic | ⬜ |
| 12 | `ambient-desert.mp4` y `texture-liquid.png` (opcionales; hay sustitutos) | — | — | ⬜ |

## Contenido y contacto

| # | Pendiente | Bloquea | Fecha límite | Estado |
|---|---|---|---|---|
| 13 | URLs de **Instagram y Facebook** (y TikTok si aplica) | Fase 4 | 11 dic | ⬜ |
| 14 | **Correo** de contacto del negocio y dominio deseado. Quiere `cervezagoat.com` (22 dic); falta el correo | Fase 4 | 11 dic | 🟨 |
| 15 | Revisión y aprobación de **copy**: historia, notas de cata, maridajes | Fase 4 | 11 dic | ⬜ |
| 16 | **Leyendas** legales/sanitarias que deban ir en el sitio y en el empaque | Fase 4 | 11 dic | ⬜ |
| 17 | **Inventario inicial** por presentación y quién lo actualiza | Fase 2 | 4 dic | ⬜ |
| 18 | **Ficha para Google**: ¿hay punto de venta o recogida con dirección pública? Horario, coordenadas, y quién crea el Perfil de Negocio de Google | Lanzamiento | antes de lanzar | ⬜ |
| 19 | **Quién guarda la frase de los respaldos** (`BACKUP_ENCRYPTION_KEY`) y en qué gestor de contraseñas; sin ella no se pueden abrir | Lanzamiento | antes de lanzar | ⬜ |
| 20 | **Versión en inglés** (`/en`): revisar el copy en inglés y decidir si se cobra/entrega a clientes de El Paso (la edad legal en EE. UU. es 21; el sitio dice 18+ porque vende y entrega en México) | Lanzamiento /en | antes de lanzar | ⬜ |
| 21 | **Traducción legal** de aviso de privacidad y términos: el sitio aclara que prevalece la versión en español; que el abogado confirme o entregue una versión oficial | Lanzamiento /en | antes de lanzar | ⬜ |
| 22 | **Plantillas de WhatsApp en inglés** en Meta (mismos nombres que las de español, idioma `en_US`) para avisar a quien compra desde `/en` | Avisos en inglés | con WhatsApp | ⬜ |
| 23 | **Próximas cervezas**: ahora son las que la marca enseña en Instagram (GOAT IPA, Lager de la Casa, Blonde Ale de Melón); confirmar nombres finales, números (ABV, IBU, SRM) y fechas. GOAT IPA: 5% ABV, 55 IBU y descripción recibidos (22 dic); faltan color, precio y fecha | Tienda / catálogo | antes de lanzar | ⬜ |

## Decisiones que necesitamos del cliente
- ¿Cobro con **tarjeta, OXXO, SPEI**? ¿Solo tarjeta al inicio?
- ¿Se acepta **pago contra entrega/transferencia** por WhatsApp como respaldo?
- ¿Cómo prefiere **recibir los pedidos**: WhatsApp, correo, panel?
- ¿Fecha **objetivo de lanzamiento** y días sin entregas en festividades?
- ¿Habrá **venta a El Paso** (USD) o solo Ciudad Juárez? (Hoy el plan asume solo Juárez.)

## Qué hacemos si no llega a tiempo
Cada pendiente crítico tiene un sustituto temporal anotado en el plan de su fase. Si el 4 de diciembre faltan los
puntos 7–10, se continúa con la Fase 2 parte B (base de datos) y se integra el diseño en cuanto llegue.
