/**
 * Comandos que el dueño le escribe al WhatsApp de la tienda. Puros: se prueban con `node --test`.
 */
/** WhatsApp a veces reporta los celulares de México como 521 + 10 dígitos: se comparan sin ese 1. */
export const samePhone = (a: string, b: string) => {
  const n = (x: string) => x.replace(/\D/g, "").replace(/^521(\d{10})$/, "52$1");
  return n(a) === n(b);
};

export type WhatsAppCommand = "resumen" | "semana" | "inventario" | "ayuda";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .trim();

/** Entiende frases cortas y comunes ("ventas de hoy", "pendientes", "cómo va la semana"). */
export function parseCommand(text: string): WhatsAppCommand {
  const t = norm(text);
  if (/\b(semana|semanal)\b/.test(t)) return "semana";
  if (/\b(inventario|stock|existencias|quedan)\b/.test(t)) return "inventario";
  if (/\b(hoy|ventas|venta|resumen|pendientes|pedidos|dia)\b/.test(t)) return "resumen";
  return "ayuda";
}

export const HELP_TEXT = [
  "🐐 *Tienda Drunk G.O.A.T.*",
  "Escríbeme cualquiera de estas:",
  "• *hoy*: ventas de las últimas 24 h y pedidos por entregar",
  "• *semana*: reporte de la semana pasada",
  "• *inventario*: lo que está por agotarse",
].join("\n");
