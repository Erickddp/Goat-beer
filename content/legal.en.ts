/**
 * Courtesy English translation of the legal texts. The Spanish version (`legal.ts`) prevails.
 * Keep the same section ids and order as the Spanish documents when either one changes.
 */
import { site } from "./site";
import type { LegalDoc } from "./legal";

const PENDING = "[to be confirmed]";
const b = site.legal.business;
const legalName = b.legalName ?? `${site.brand} ${PENDING}`;
const contactEmail = b.privacyEmail ?? site.contact.email ?? PENDING;
const whatsapp = site.contact.whatsappNumber ? `+${site.contact.whatsappNumber}` : PENDING;
const zones = site.delivery.zones.join(", ");
const prevails = "This is a courtesy translation. In case of any difference, the Spanish version prevails.";

export const privacyNoticeEn: LegalDoc = {
  title: "Privacy notice",
  intro: `${legalName} ("${site.shortName}") is responsible for processing your personal data. This notice explains what data we ask for when you buy on this site, what we use it for and how you can exercise your rights, under Mexico's Federal Law on the Protection of Personal Data Held by Private Parties. ${prevails}`,
  sections: [
    {
      id: "responsable",
      title: "Who is responsible",
      blocks: [
        { list: [`Legal name: ${legalName}`, `Tax ID (RFC): ${b.rfc ?? PENDING}`, `Address: ${b.address ?? PENDING}`, `Contact email: ${contactEmail}`] },
      ],
    },
    {
      id: "datos",
      title: "What data we collect",
      blocks: [
        "Only what we need to sell and deliver your order:",
        {
          list: [
            "Identification and contact: name, phone number and, if you provide it, email address.",
            "Delivery: street and number, neighborhood, postal code, landmarks and order notes.",
            "Order: products, quantities, amounts, order and payment status.",
            "Confirmation that you are 18 or older and acceptance of these texts.",
            "Reviews, only if you choose to leave one: display name, opinion and, if you add them, city, Instagram username, photo and profile photo.",
          ],
        },
        "We do not collect sensitive data. Your card details are captured and stored by Mercado Pago; we never see or keep them.",
        "To protect the site from abuse we temporarily keep an encrypted fingerprint (hash) of your IP address; we do not store the IP itself, and the fingerprint is deleted within a day.",
      ],
    },
    {
      id: "finalidades",
      title: "What we use it for",
      blocks: [
        "Necessary purposes (without them we cannot handle your purchase):",
        {
          list: [
            "Recording your order, charging for it and issuing receipts.",
            "Delivering it to your address and verifying you are of legal age on delivery.",
            "Updating you on your order by WhatsApp, email or the tracking page.",
            "Handling questions, cancellations, refunds and invoicing.",
            "Complying with legal and tax obligations.",
          ],
        },
        "If you leave a review and authorize us, we publish it on this site with the details and photos you added. We remove location and other metadata from the photos. You can ask us to delete it at any time.",
        "We do not use your data for advertising and we do not sell it. If we ever want to send you promotions, we will ask for your consent separately.",
      ],
    },
    {
      id: "transferencias",
      title: "Who we share it with",
      blocks: [
        "Only with those who help us run your purchase, and only what is necessary:",
        {
          list: [
            "Mercado Pago, to process your payment.",
            "The person delivering your order (name, phone number and address).",
            "Technology providers that host the site and database and send order notifications (WhatsApp messaging, the business's Telegram and email).",
            "Authorities, when a law or court order requires it.",
          ],
        },
        "These providers process your data on our behalf and may not use it for their own purposes.",
      ],
    },
    {
      id: "conservacion",
      title: "How long we keep it",
      blocks: [
        "While your order is being handled and then for the period required by tax and commercial law (generally five years). After that, it is deleted or anonymized.",
      ],
    },
    {
      id: "arco",
      title: "Your rights (ARCO)",
      blocks: [
        "You can access, correct or delete your data, object to its use, revoke your consent or limit its use by writing to:",
        { list: [`Email: ${contactEmail}`, `WhatsApp: ${whatsapp}`] },
        "Include your name, your order number or the phone number you used, and what you are requesting. We will reply within 20 business days. If you are not satisfied, you can go to Mexico's data protection authority.",
      ],
    },
    {
      id: "navegador",
      title: "What is stored in your browser",
      blocks: [
        "The site stores in your own browser (local storage) your cart, that you confirmed you are of legal age, your sound preference and, for your next purchase, your delivery details. We do not use third-party advertising or tracking cookies. You can delete all of this from your browser settings.",
        "To know how many people visit us and which pages work, we count visits with our own cookieless system: we record the page, which site you came from, the device type and actions such as adding to cart. From your IP and browser we compute a code that changes every day and we do not store the IP, so we cannot tell who you are or follow you from one day to the next. If you turn on \"Do Not Track\" or Global Privacy Control in your browser, nothing is counted. These records are deleted after 13 months.",
      ],
    },
    {
      id: "cambios",
      title: "Changes to this notice",
      blocks: ["Any change is published on this same page with its update date."],
    },
  ],
};

export const salesTermsEn: LegalDoc = {
  title: "Terms of sale",
  intro: `These terms apply to purchases made on this site from ${legalName}. By placing an order you confirm that you have read them and that you are of legal age. ${prevails}`,
  sections: [
    {
      id: "edad",
      title: "Sales to adults 18 and over only",
      blocks: [
        `We sell alcoholic beverages only to people aged ${site.legal.minimumAge} or older, the legal drinking age in Mexico, where we sell and deliver. The person receiving the order must show a valid government-issued ID. If they do not, or are under age, we do not deliver and the order is cancelled; the refund deducts the delivery cost.`,
        "Drink responsibly. Sale to minors is prohibited.",
      ],
    },
    {
      id: "precios",
      title: "Prices and availability",
      blocks: [
        "Prices are in Mexican pesos (MXN) and include applicable taxes. If you pay with a card issued outside Mexico, your bank applies its own exchange rate and fees. Shipping is not included: the buyer pays it, and its cost is shown before you pay.",
        "The price charged is the one our system calculates when the order is confirmed. If a product sells out while you shop, we let you know before charging.",
        "There may be a minimum order amount per area; it is shown in the delivery step.",
      ],
    },
    {
      id: "pago",
      title: "Payment methods",
      blocks: [
        {
          list: [
            "Online with Mercado Pago: credit or debit card, Mercado Pago balance and, when available, OXXO or SPEI.",
            "When the site says so, bank transfer or cash on delivery, arranged by WhatsApp.",
          ],
        },
        "Your order is held while you pay. If payment is not completed within the stated time (or before the OXXO/SPEI slip expires), the hold is released and the order expires at no cost.",
      ],
    },
    {
      id: "entrega",
      title: "Delivery",
      blocks: [
        `We deliver to your door in: ${zones} (Mexico). We cannot accept orders outside that area, including addresses in the United States.`,
        "Once payment is confirmed we contact you on WhatsApp to arrange a time. You can track your order with the link we give you at checkout.",
        "If nobody is there to receive it at the agreed time, we try to reschedule with you. A second attempt may carry an additional delivery cost.",
      ],
    },
    {
      id: "cancelaciones",
      title: "Cancellations and refunds",
      blocks: [
        "You can cancel at no cost as long as your order has not gone out for delivery: we refund the full amount to the same payment method.",
        "Because these are food and beverages, we do not accept returns of opened products or products delivered in good condition.",
        "If something arrives broken, incomplete or in poor condition, let us know within 48 hours with a photo and we will replace it or refund that part.",
        "Card refunds are processed by Mercado Pago and the time they take to show up depends on your bank.",
      ],
    },
    {
      id: "facturacion",
      title: "Invoicing",
      blocks: [
        `If you need a Mexican tax invoice (CFDI), request it within the same month as your purchase by WhatsApp (${whatsapp}) or email (${contactEmail}) with your order number and tax details.`,
      ],
    },
    {
      id: "contacto",
      title: "Questions and complaints",
      blocks: [
        { list: [`WhatsApp: ${whatsapp}`, `Email: ${contactEmail}`, `Address: ${b.address ?? PENDING}`] },
        "As a consumer, you can also contact Mexico's Federal Consumer Protection Agency (PROFECO).",
        "These terms are governed by the laws of Mexico. For any dispute, the parties submit to the courts of Ciudad Juárez, Chihuahua.",
      ],
    },
  ],
};
