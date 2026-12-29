/**
 * Textos legales: términos de venta y aviso de privacidad.
 *
 * BORRADOR TÉCNICO, no es asesoría legal. Describe lo que el sitio hace de verdad con los datos
 * (ver lib/orders, lib/notify, lib/security). El cliente debe validarlo con su abogado o contador
 * antes de vender en línea. Los datos del negocio salen de `site.legal.business`; mientras sean
 * `null` se muestra "por confirmar".
 */
import { site } from "./site";
import { privacyNoticeEn, salesTermsEn } from "./legal.en";

export type LegalBlock = string | { list: string[] };

export interface LegalSection {
  id: string;
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  title: string;
  intro: string;
  sections: LegalSection[];
}

const PENDING = "[por confirmar]";
const b = site.legal.business;
const legalName = b.legalName ?? `${site.brand} ${PENDING}`;
const contactEmail = b.privacyEmail ?? site.contact.email ?? PENDING;
const whatsapp = site.contact.whatsappNumber ? `+${site.contact.whatsappNumber}` : PENDING;
const zones = site.delivery.zones.join(", ");

export const privacyNotice: LegalDoc = {
  title: "Aviso de privacidad",
  intro: `${legalName} (en adelante, "${site.shortName}") es responsable del tratamiento de tus datos personales. Este aviso explica qué datos pedimos al comprar en este sitio, para qué los usamos y cómo puedes ejercer tus derechos, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares.`,
  sections: [
    {
      id: "responsable",
      title: "Quién es el responsable",
      blocks: [
        { list: [`Razón social: ${legalName}`, `RFC: ${b.rfc ?? PENDING}`, `Domicilio: ${b.address ?? PENDING}`, `Correo de contacto: ${contactEmail}`] },
      ],
    },
    {
      id: "datos",
      title: "Qué datos recabamos",
      blocks: [
        "Solo los necesarios para venderte y entregarte tu pedido:",
        {
          list: [
            "Identificación y contacto: nombre, teléfono y, si lo das, correo electrónico.",
            "Entrega: calle y número, colonia, código postal, referencias y notas del pedido.",
            "Pedido: productos, cantidades, montos, estado del pedido y del pago.",
            "Confirmación de que eres mayor de 18 años y aceptación de estos textos.",
            "Reseñas, solo si decides dejar una: nombre a mostrar, opinión y, si las agregas, ciudad, usuario de Instagram, foto y foto de perfil.",
          ],
        },
        "No recabamos datos sensibles. Los datos de tu tarjeta los captura y resguarda Mercado Pago; nosotros nunca los vemos ni los guardamos.",
        "Para proteger el sitio contra abusos guardamos temporalmente una huella cifrada (hash) de tu dirección IP; no guardamos la IP en claro y la huella se borra en un día.",
      ],
    },
    {
      id: "finalidades",
      title: "Para qué los usamos",
      blocks: [
        "Finalidades necesarias (sin ellas no podemos atender tu compra):",
        {
          list: [
            "Registrar tu pedido, cobrarlo y emitir comprobantes.",
            "Entregarlo en tu domicilio y verificar tu mayoría de edad al recibirlo.",
            "Avisarte del estado de tu pedido por WhatsApp, correo o la página de seguimiento.",
            "Atender aclaraciones, cancelaciones, reembolsos y facturación.",
            "Cumplir obligaciones legales y fiscales.",
          ],
        },
        "Si dejas una reseña y nos autorizas, la publicamos en este sitio con los datos y fotos que agregaste. A las fotos les quitamos la ubicación y demás metadatos. Puedes pedirnos que la borremos en cualquier momento.",
        "No usamos tus datos para publicidad ni los vendemos. Si algún día queremos mandarte promociones, te pediremos tu consentimiento por separado.",
      ],
    },
    {
      id: "transferencias",
      title: "Con quién los compartimos",
      blocks: [
        "Solo con quienes nos ayudan a operar tu compra, y únicamente lo necesario:",
        {
          list: [
            "Mercado Pago, para procesar tu pago.",
            "La persona que reparte tu pedido (nombre, teléfono y dirección).",
            "Proveedores de tecnología que alojan el sitio y la base de datos, y que envían los avisos del pedido (mensajería de WhatsApp, Telegram del negocio y correo).",
            "Autoridades, cuando una ley o una orden lo exija.",
          ],
        },
        "Estos proveedores tratan tus datos por cuenta nuestra y no pueden usarlos para fines propios.",
      ],
    },
    {
      id: "conservacion",
      title: "Cuánto tiempo los guardamos",
      blocks: [
        "Mientras se atiende tu pedido y después durante el plazo que exigen las leyes fiscales y de comercio (generalmente cinco años). Al terminar ese plazo se eliminan o se anonimizan.",
      ],
    },
    {
      id: "arco",
      title: "Tus derechos (ARCO)",
      blocks: [
        "Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su uso, así como revocar tu consentimiento o limitar su uso, escribiendo a:",
        { list: [`Correo: ${contactEmail}`, `WhatsApp: ${whatsapp}`] },
        "Incluye tu nombre, el número de pedido o el teléfono con el que compraste y lo que solicitas. Te respondemos en un máximo de 20 días hábiles. Si no quedas conforme, puedes acudir a la autoridad en materia de protección de datos personales.",
      ],
    },
    {
      id: "navegador",
      title: "Lo que se guarda en tu navegador",
      blocks: [
        "El sitio guarda en tu propio navegador (almacenamiento local) tu carrito, que confirmaste ser mayor de edad, tu preferencia de sonido y, para tu siguiente compra, tus datos de entrega. No usamos cookies de publicidad ni de rastreo de terceros. Puedes borrar todo esto desde la configuración de tu navegador.",
        "Para saber cuántas personas nos visitan y qué páginas funcionan, contamos visitas con un sistema propio y sin cookies: registramos la página, de qué sitio llegaste, el tipo de dispositivo y acciones como agregar al carrito. Con tu IP y tu navegador calculamos un código que cambia cada día y no guardamos la IP, así que no podemos saber quién eres ni seguirte de un día a otro. Si activas \"No rastrear\" o Global Privacy Control en tu navegador, no se cuenta nada. Estos registros se borran a los 13 meses.",
      ],
    },
    {
      id: "cambios",
      title: "Cambios a este aviso",
      blocks: ["Cualquier cambio se publica en esta misma página con su fecha de actualización."],
    },
  ],
};

export const salesTerms: LegalDoc = {
  title: "Términos de venta",
  intro: `Estos términos aplican a las compras hechas en este sitio a ${legalName}. Al hacer un pedido confirmas que los leíste y que eres mayor de edad.`,
  sections: [
    {
      id: "edad",
      title: "Venta solo a mayores de 18 años",
      blocks: [
        `Vendemos bebidas alcohólicas únicamente a personas de ${site.legal.minimumAge} años o más. Al recibir el pedido, quien lo reciba debe mostrar una identificación oficial vigente. Si no la muestra o es menor de edad, no entregamos y el pedido se cancela; el reembolso descuenta el costo de envío.`,
        `${site.legal.responsibleDrinking} ${site.legal.underageNotice}`,
      ],
    },
    {
      id: "precios",
      title: "Precios y disponibilidad",
      blocks: [
        "Los precios están en pesos mexicanos (MXN) e incluyen los impuestos aplicables. El envío no está incluido: lo paga quien compra y su costo se muestra antes de pagar.",
        "El precio que se cobra es el que calcula nuestro sistema al confirmar el pedido. Si algún producto se agota mientras compras, te avisamos antes de cobrar.",
        "Puede haber un monto mínimo de compra por zona; se indica en el paso de entrega.",
      ],
    },
    {
      id: "pago",
      title: "Formas de pago",
      blocks: [
        {
          list: [
            "En línea con Mercado Pago: tarjeta de crédito o débito, saldo de Mercado Pago y, si están disponibles, OXXO o SPEI.",
            "Cuando el sitio lo indique, transferencia o pago al recibir, acordados por WhatsApp.",
          ],
        },
        "Tu pedido queda apartado mientras pagas. Si el pago no se completa dentro del plazo indicado (o antes de que venza la ficha de OXXO/SPEI), el apartado se libera y el pedido vence sin costo.",
      ],
    },
    {
      id: "entrega",
      title: "Entregas",
      blocks: [
        `Entregamos a domicilio en: ${zones}. Fuera de esa zona no podemos aceptar el pedido.`,
        "Una vez confirmado el pago te contactamos por WhatsApp para acordar el horario. Puedes seguir tu pedido en el enlace que te damos al comprar.",
        "Si no hay nadie para recibir en el horario acordado, intentamos reprogramar contigo. Un segundo intento puede tener costo de envío adicional.",
      ],
    },
    {
      id: "cancelaciones",
      title: "Cancelaciones y reembolsos",
      blocks: [
        "Puedes cancelar sin costo mientras tu pedido no haya salido a ruta: te reembolsamos el total por el mismo medio de pago.",
        "Por tratarse de alimentos y bebidas, no aceptamos devoluciones de producto abierto o entregado en buen estado.",
        "Si algo llega roto, incompleto o en mal estado, avísanos dentro de las 48 horas siguientes con una foto y lo reponemos o te reembolsamos esa parte.",
        "Los reembolsos con tarjeta los procesa Mercado Pago y el tiempo en que se reflejan depende de tu banco.",
      ],
    },
    {
      id: "facturacion",
      title: "Facturación",
      blocks: [
        `Si necesitas factura, pídela dentro del mismo mes de tu compra por WhatsApp (${whatsapp}) o correo (${contactEmail}) con tu número de pedido y tus datos fiscales.`,
      ],
    },
    {
      id: "contacto",
      title: "Dudas y aclaraciones",
      blocks: [
        { list: [`WhatsApp: ${whatsapp}`, `Correo: ${contactEmail}`, `Domicilio: ${b.address ?? PENDING}`] },
        "Como consumidor, también puedes acudir a la Procuraduría Federal del Consumidor (PROFECO).",
        "Estos términos se rigen por las leyes de México. Para cualquier controversia, las partes se someten a los tribunales de Ciudad Juárez, Chihuahua.",
      ],
    },
  ],
};

/** Documento legal por idioma. El inglés es traducción de cortesía; prevalece el español. */
export function legalDoc(locale: "es" | "en", kind: "privacy" | "terms"): LegalDoc {
  if (locale === "en") return kind === "privacy" ? privacyNoticeEn : salesTermsEn;
  return kind === "privacy" ? privacyNotice : salesTerms;
}
