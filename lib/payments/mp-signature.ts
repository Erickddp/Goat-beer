/**
 * Verificación de la firma de los webhooks de Mercado Pago (cabecera `x-signature`).
 * https://www.mercadopago.com.mx/developers/es/docs/your-integrations/notifications/webhooks
 *
 *   x-signature: ts=1704908010,v1=618c8534…
 *   manifiesto:  id:{data.id};request-id:{x-request-id};ts:{ts};
 *   v1 = HMAC-SHA256(manifiesto, clave secreta del webhook) en hex
 *
 * Si `data.id` es alfanumérico, Mercado Pago lo firma en minúsculas.
 * Las partes ausentes se omiten del manifiesto.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface SignatureInput {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
}

export function parseXSignature(header: string | null): { ts: string; v1: string } | null {
  if (!header) return null;
  let ts = "";
  let v1 = "";
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map((s) => s?.trim());
    if (k === "ts" && v) ts = v;
    if (k === "v1" && v) v1 = v;
  }
  return ts && v1 ? { ts, v1 } : null;
}

export function buildManifest(dataId: string | null, requestId: string | null, ts: string): string {
  let m = "";
  if (dataId) m += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (requestId) m += `request-id:${requestId};`;
  m += `ts:${ts};`;
  return m;
}

export function signManifest(manifest: string, secret: string): string {
  return createHmac("sha256", secret).update(manifest).digest("hex");
}

export function verifyMpSignature({ xSignature, xRequestId, dataId, secret }: SignatureInput): boolean {
  const parsed = parseXSignature(xSignature);
  if (!parsed) return false;
  const expected = Buffer.from(signManifest(buildManifest(dataId, xRequestId, parsed.ts), secret), "hex");
  const got = Buffer.from(parsed.v1, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}
