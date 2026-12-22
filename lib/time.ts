/** Fechas del negocio: Ciudad Juárez cambia de horario junto con El Paso, así que el desfase se calcula. */
const ZONE = "America/Ciudad_Juarez";

/** Hoy en Ciudad Juárez, como AAAA-MM-DD. */
export const todayJuarez = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(now);

/** 23:59:59 de ese día (AAAA-MM-DD) en Ciudad Juárez, en ISO. No depende de la zona del navegador. */
export function endOfDayJuarez(day: string): string {
  const guess = new Date(`${day}T23:59:59Z`);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, timeZoneName: "longOffset" }).formatToParts(guess);
  const offset = parts.find((p) => p.type === "timeZoneName")!.value.replace("GMT", "");
  return new Date(`${day}T23:59:59${offset || "Z"}`).toISOString();
}
