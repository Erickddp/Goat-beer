import "server-only";
/**
 * WhatsApp Business Cloud API (Meta): confirmación al comprador en cuanto paga y en cada cambio de estado.
 * Listo para cuando el cliente active su número. Sin variables, no hace nada.
 *
 *   WHATSAPP_TOKEN            token permanente del usuario del sistema (Meta Business)
 *   WHATSAPP_PHONE_NUMBER_ID  id del número del negocio
 *   WHATSAPP_API_VERSION      opcional (por defecto v21.0)
 *   WHATSAPP_TEMPLATE_LANG    opcional (por defecto es_MX)
 *   WHATSAPP_TEMPLATE_LANG_EN opcional (por defecto en_US): pedidos hechos en /en. Misma plantilla, traducida en Meta.
 *
 * Los mensajes que inicia el negocio requieren PLANTILLAS aprobadas por Meta. Crear estas tres
 * (categoría "Utilidad") con el texto de docs/plan/automatizacion-ventas.md:
 *   goat_pedido_recibido  {{1}} nombre, {{2}} número, {{3}} total, {{4}} enlace
 *   goat_pago_confirmado  {{1}} nombre, {{2}} total, {{3}} número, {{4}} enlace
 *   goat_pedido_estado    {{1}} número, {{2}} estado, {{3}} enlace
 */
import { config } from "../config.ts";
import { mxn, statusName, type MessageOrder } from "./messages.ts";

type Event = "order.created" | "order.paid" | "order.status_changed";

export function templateFor(event: Event, o: MessageOrder): { name: string; params: string[] } {
  switch (event) {
    case "order.created":
      return { name: "goat_pedido_recibido", params: [o.firstName, o.number, mxn(o.totalCents, o.locale), o.trackingUrl] };
    case "order.paid":
      return { name: "goat_pago_confirmado", params: [o.firstName, mxn(o.totalCents, o.locale), o.number, o.trackingUrl] };
    case "order.status_changed":
      return { name: "goat_pedido_estado", params: [o.number, statusName(o.status, o.fulfillment, o.locale), o.trackingUrl] };
  }
}

/** Estados que sí vale la pena avisar al comprador por WhatsApp (no se le spamea con cada cambio interno). */
const NOTIFY_STATUSES = new Set(["shipped", "delivered", "cancelled", "refunded"]);

export async function sendCustomerWhatsApp(event: Event, o: MessageOrder): Promise<boolean | null> {
  const token = config.whatsappToken();
  const phoneId = config.whatsappPhoneNumberId();
  if (!token || !phoneId) return null;
  if (event === "order.status_changed" && !NOTIFY_STATUSES.has(o.status)) return null;

  const t = templateFor(event, o);
  const res = await fetch(`${process.env.WHATSAPP_API_URL ?? "https://graph.facebook.com"}/${config.whatsappApiVersion()}/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: o.phone,
      type: "template",
      template: {
        name: t.name,
        language: { code: o.locale === "en" ? config.whatsappTemplateLangEn() : config.whatsappTemplateLang() },
        components: [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }],
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return true;
}
