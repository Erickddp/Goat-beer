/**
 * CSV de pedidos para contabilidad (Excel / Google Sheets). Puro, para probarse con `node --test`.
 * Una fila por artículo; los totales del pedido se repiten en cada fila de ese pedido.
 */

export interface CsvOrderRow {
  number: string;
  createdAt: Date;
  paidAt: Date | null;
  status: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  fulfillment: "delivery" | "pickup";
  zone: string | null;
  neighborhood: string;
  paymentProvider: string | null;
  paymentId: string | null;
  couponCode: string | null;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  item: { name: string; quantity: number; unitPriceCents: number; listPriceCents: number | null };
}

const HEADER = [
  "Pedido", "Creado", "Pagado", "Estado", "Cliente", "Teléfono", "Correo", "Entrega", "Zona", "Colonia",
  "Pago", "Id de pago", "Cupón", "Producto", "Cantidad", "Precio unitario", "Precio de lista", "Importe",
  "Subtotal pedido", "Descuento pedido", "Envío pedido", "Total pedido",
];

/**
 * Escapa para CSV y evita "inyección de fórmulas": un nombre como `=HYPERLINK(...)` se abre como texto en Excel.
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const money = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));

/** Fecha y hora local del negocio, "2026-12-04 18:30". */
export function localStamp(d: Date | null, timeZone: string): string {
  if (!d) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** Con BOM para que Excel lea bien los acentos. */
export function ordersCsv(rows: readonly CsvOrderRow[], timeZone: string): string {
  const lines = [HEADER.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.number, localStamp(r.createdAt, timeZone), localStamp(r.paidAt, timeZone), r.status, r.customerName, r.customerPhone,
        r.customerEmail, r.fulfillment === "pickup" ? "Recoge" : "A domicilio", r.zone, r.neighborhood, r.paymentProvider, r.paymentId,
        r.couponCode, r.item.name, r.item.quantity, money(r.item.unitPriceCents), money(r.item.listPriceCents),
        money(r.item.unitPriceCents * r.item.quantity), money(r.subtotalCents), money(r.discountCents), money(r.shippingCents),
        money(r.totalCents),
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** "2026-12-04" ± n días. */
export const shiftDay = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Medianoche de ese día en la zona del negocio, como instante UTC. */
export function startOfDay(day: string, timeZone: string): Date {
  const guess = new Date(`${day}T00:00:00Z`);
  const local = new Date(guess.toLocaleString("en-US", { timeZone }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() + (utc.getTime() - local.getTime()));
}
