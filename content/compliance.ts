/**
 * Reglas de venta y permisos: la página a la que lleva el escudo verde (`/reglas-de-venta`).
 *
 * BORRADOR TÉCNICO investigado el 2026-12-09, no es asesoría legal. Las leyes citadas existen y se
 * resumen en lenguaje claro; el cliente debe validarlas con su abogado o contador. Los números de
 * permiso del cliente NO se inventan: mientras valgan `null` se muestra "por confirmar".
 *
 * Fuentes revisadas:
 * - Ley General de Salud, art. 220 (prohíbe vender o suministrar alcohol a menores).
 * - NOM-142-SSA1/SCFI-2014 (especificaciones sanitarias y etiquetado de bebidas alcohólicas; leyenda
 *   "El abuso en el consumo de este producto es nocivo para la salud").
 * - Ley de Alcoholes del Estado de Chihuahua (POE 20-dic-2017): licencias de la Dirección de Gobernación,
 *   art. 33 (no vender a menores y pedir credencial para votar, pasaporte o licencia de conducir).
 * - Ley para el Desarrollo y Producción de la Cerveza Artesanal para el Estado de Chihuahua (POE 17-ago-2024):
 *   Registro Estatal de Productores de Cerveza.
 * - TABC (Texas), Personal Importation FAQ: 21 años, máx. 288 oz de cerveza por persona cada 30 días, impuesto
 *   estatal + cargo administrativo de 3 USD.
 */
import type { LegalDoc } from "./legal";
import { site } from "./site";

/** Datos de permisos del cliente. Llenar con los números reales; `null` = "por confirmar". */
export interface Permits {
  /** Aviso de funcionamiento ante COFEPRIS / Secretaría de Salud del estado (fabricación de cerveza). */
  cofeprisNotice: string | null;
  /** Licencia o permiso de la Dirección de Gobernación de Chihuahua para vender alcohol. */
  stateAlcoholLicense: string | null;
  /** Folio en el Registro Estatal de Productores de Cerveza (Chihuahua). */
  craftBrewerRegistry: string | null;
  /** RFC con la obligación de IEPS ante el SAT. */
  rfc: string | null;
}

export const permits: Permits = {
  cofeprisNotice: null,
  stateAlcoholLicense: null,
  craftBrewerRegistry: null,
  rfc: site.legal.business.rfc,
};

const zones = site.delivery.zones.join(", ");

function permitLines(pending: string, labels: Record<keyof Permits, string>): string[] {
  return (Object.keys(labels) as (keyof Permits)[]).map((k) => `${labels[k]}: ${permits[k] ?? pending}`);
}

const PENDING_ES = "[por confirmar]";

export const salesRules: LegalDoc = {
  title: "Reglas de venta y permisos",
  intro: `En ${site.brand} vendemos cerveza con orgullo y con responsabilidad. Aquí está, sin letra chiquita, a quién le vendemos, dónde entregamos, qué dice la ley de cada lado de la frontera y qué permisos respaldan nuestra venta.`,
  sections: [
    {
      id: "mayores",
      title: "Solo vendemos a mayores de 18 años",
      blocks: [
        "En México la Ley General de Salud (artículo 220) prohíbe vender o suministrar bebidas alcohólicas a menores de edad, en cualquier caso y de cualquier forma. La Ley de Alcoholes del Estado de Chihuahua obliga además a pedir identificación.",
        "Así lo cumplimos:",
        {
          list: [
            "Al pagar, confirmas que eres mayor de 18 años. Sin esa confirmación el pedido no avanza.",
            "Al entregar, pedimos una identificación oficial con foto: credencial para votar, pasaporte o licencia de conducir.",
            "Si quien recibe no acredita su mayoría de edad, o se ve en estado de ebriedad, no entregamos el pedido y te reembolsamos.",
            "No vendemos a nombre de menores ni dejamos el pedido con ellos, aunque un adulto lo haya pagado.",
          ],
        },
      ],
    },
    {
      id: "zona",
      title: "Dónde vendemos",
      blocks: [
        `Entregamos solo en ${zones}, Chihuahua. No enviamos a otros estados ni a Estados Unidos.`,
        "Las entregas se hacen en los horarios de venta que autorice la autoridad local; en días de ley seca o de suspensión ordenada por el Gobierno del Estado no entregamos.",
      ],
    },
    {
      id: "estados-unidos",
      title: "Si vives en El Paso o cruzas a Estados Unidos",
      blocks: [
        "En Estados Unidos la edad mínima para comprar y beber alcohol es 21 años, también en Texas.",
        "Si compras en Juárez y cruzas con tu cerveza, Texas (TABC) permite pasarla solo para consumo personal y con estas condiciones:",
        {
          list: [
            "Tener 21 años o más y no ir en estado de ebriedad.",
            "Hasta 288 onzas de cerveza por persona (24 botellas de 355 ml), una vez cada 30 días.",
            "Declararla en el puerto de entrada y pagar el impuesto estatal más el cargo administrativo de TABC.",
          ],
        },
        "Las reglas pueden cambiar; antes de cruzar, revisa la información vigente de TABC y de la aduana de Estados Unidos (CBP).",
      ],
    },
    {
      id: "consumo",
      title: "Consumo responsable",
      blocks: [
        {
          list: [
            "El abuso en el consumo de este producto es nocivo para la salud.",
            "Evita el exceso. Si tomas, no manejes.",
            "No se recomienda su consumo durante el embarazo ni la lactancia.",
          ],
        },
        "Nuestra publicidad, incluida la de redes sociales, no se dirige a menores de edad.",
      ],
    },
    {
      id: "permisos",
      title: "Permisos y registros",
      blocks: [
        "La cerveza que vendemos se elabora y comercializa con estos permisos. Si quieres verificar alguno, escríbenos y te compartimos el documento.",
        {
          list: permitLines(PENDING_ES, {
            cofeprisNotice: "Aviso de funcionamiento ante COFEPRIS / Secretaría de Salud",
            stateAlcoholLicense: "Licencia de alcoholes (Dirección de Gobernación, Gobierno del Estado de Chihuahua)",
            craftBrewerRegistry: "Registro Estatal de Productores de Cerveza de Chihuahua",
            rfc: "RFC con obligaciones de IEPS (SAT)",
          }),
        },
        "Nuestras etiquetas siguen la NOM-142-SSA1/SCFI-2014: contenido alcohólico, contenido neto, lote, datos del fabricante y la leyenda precautoria obligatoria.",
      ],
    },
    {
      id: "fuentes",
      title: "Leyes que aplicamos",
      blocks: [
        {
          list: [
            "Ley General de Salud, artículo 220.",
            "NOM-142-SSA1/SCFI-2014, Bebidas alcohólicas: especificaciones sanitarias y etiquetado sanitario y comercial.",
            "Ley de Alcoholes del Estado de Chihuahua.",
            "Ley para el Desarrollo y Producción de la Cerveza Artesanal para el Estado de Chihuahua.",
            "Ley Federal de Protección al Consumidor (PROFECO).",
            "Texas Alcoholic Beverage Code y reglas de importación personal de TABC, para quien cruza a Estados Unidos.",
          ],
        },
        "Este resumen es informativo y no sustituye el texto de las leyes.",
      ],
    },
  ],
};

const PENDING_EN = "[to be confirmed]";

export const salesRulesEn: LegalDoc = {
  title: "Sales rules and permits",
  intro: `At ${site.brand} we sell beer with pride and with responsibility. Here, with no fine print, is who we sell to, where we deliver, what the law says on each side of the border and which permits back our sales. This is a courtesy translation; the Spanish version prevails.`,
  sections: [
    {
      id: "mayores",
      title: "We only sell to adults 18 and over",
      blocks: [
        "In Mexico, the General Health Law (article 220) prohibits selling or supplying alcoholic beverages to minors in any case and in any form. The Chihuahua State Alcohol Law also requires checking ID.",
        "How we comply:",
        {
          list: [
            "At checkout you confirm you are 18 or older. Without that confirmation the order does not go through.",
            "On delivery we ask for an official photo ID: voter card (INE), passport or driver's license.",
            "If the person receiving the order can't prove they are of age, or appears intoxicated, we don't deliver and we refund you.",
            "We don't sell to or leave orders with minors, even if an adult paid for them.",
          ],
        },
      ],
    },
    {
      id: "zona",
      title: "Where we sell",
      blocks: [
        `We deliver only in ${zones}, Chihuahua. We don't ship to other Mexican states or to the United States.`,
        "Deliveries follow the sales hours set by local authorities; we don't deliver on dry days or suspensions ordered by the State Government.",
      ],
    },
    {
      id: "estados-unidos",
      title: "If you live in El Paso or cross into the US",
      blocks: [
        "In the United States the minimum age to buy and drink alcohol is 21, including Texas.",
        "If you buy in Juárez and cross with your beer, Texas (TABC) allows it only for personal use and under these conditions:",
        {
          list: [
            "Be 21 or older and not intoxicated.",
            "Up to 288 ounces of beer per person (24 bottles of 355 ml / 12 oz), once every 30 days.",
            "Declare it at the port of entry and pay the state tax plus TABC's administrative fee.",
          ],
        },
        "Rules can change; before crossing, check the current information from TABC and US Customs (CBP).",
      ],
    },
    {
      id: "consumo",
      title: "Drink responsibly",
      blocks: [
        {
          list: [
            "Excessive consumption of this product is harmful to your health.",
            "Avoid excess. Don't drink and drive.",
            "Not recommended during pregnancy or breastfeeding.",
          ],
        },
        "Our advertising, including social media, is not aimed at minors.",
      ],
    },
    {
      id: "permisos",
      title: "Permits and registrations",
      blocks: [
        "The beer we sell is brewed and sold under these permits. If you'd like to verify one, write to us and we'll share the document.",
        {
          list: permitLines(PENDING_EN, {
            cofeprisNotice: "Operating notice with COFEPRIS / State Health Department",
            stateAlcoholLicense: "Alcohol license (Dirección de Gobernación, State of Chihuahua)",
            craftBrewerRegistry: "Chihuahua State Registry of Beer Producers",
            rfc: "Tax ID (RFC) with IEPS obligations (SAT)",
          }),
        },
        "Our labels follow NOM-142-SSA1/SCFI-2014: alcohol content, net content, lot, producer details and the mandatory health warning.",
      ],
    },
    {
      id: "fuentes",
      title: "Laws we follow",
      blocks: [
        {
          list: [
            "Mexican General Health Law, article 220.",
            "NOM-142-SSA1/SCFI-2014, Alcoholic beverages: health specifications and labeling.",
            "Chihuahua State Alcohol Law.",
            "Chihuahua State Law for the Development and Production of Craft Beer.",
            "Federal Consumer Protection Law (PROFECO).",
            "Texas Alcoholic Beverage Code and TABC personal importation rules, for anyone crossing into the US.",
          ],
        },
        "This summary is for information only and does not replace the text of the law.",
      ],
    },
  ],
};

export function salesRulesDoc(locale: "es" | "en"): LegalDoc {
  return locale === "en" ? salesRulesEn : salesRules;
}
