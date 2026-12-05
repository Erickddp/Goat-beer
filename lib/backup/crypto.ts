/**
 * Cifrado de respaldos. Puro (solo node:crypto y node:zlib): se prueba con `node --test`.
 *
 * Formato del archivo `.goatbk`:
 *   "GOATBK1\n" (8 bytes) · sal (16) · iv (12) · etiqueta GCM (16) · datos (gzip del JSON) cifrados con AES-256-GCM
 * La llave sale de BACKUP_ENCRYPTION_KEY con scrypt y la sal del archivo, así que cualquier frase larga sirve.
 * Si alguien consigue el archivo sin la llave, no puede leer nombres, teléfonos ni direcciones.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("GOATBK1\n");
const SALT = 16;
const IV = 12;
const TAG = 16;
const HEADER = MAGIC.length + SALT + IV + TAG;

/** Mínimo de caracteres de la llave: una frase corta se adivina por fuerza bruta. */
export const MIN_KEY_LENGTH = 24;

export class BackupKeyError extends Error {}

const derive = (secret: string, salt: Buffer) => scryptSync(secret, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

function checkKey(secret: string) {
  if (secret.length < MIN_KEY_LENGTH) throw new BackupKeyError(`La llave de respaldo debe tener al menos ${MIN_KEY_LENGTH} caracteres.`);
}

export function encryptBackup(plain: Uint8Array, secret: string): Buffer {
  checkKey(secret);
  const salt = randomBytes(SALT);
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", derive(secret, salt), iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(gzipSync(plain, { level: 9 })), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export const isBackupFile = (data: Uint8Array) =>
  data.length >= HEADER && Buffer.from(data.subarray(0, MAGIC.length)).equals(MAGIC);

/** Lanza `BackupKeyError` si la llave no es la correcta o el archivo se alteró. */
export function decryptBackup(data: Uint8Array, secret: string): Buffer {
  if (!isBackupFile(data)) throw new Error("No es un archivo de respaldo de Drunk G.O.A.T. (.goatbk).");
  const buf = Buffer.from(data);
  let o = MAGIC.length;
  const salt = buf.subarray(o, (o += SALT));
  const iv = buf.subarray(o, (o += IV));
  const tag = buf.subarray(o, (o += TAG));
  const decipher = createDecipheriv("aes-256-gcm", derive(secret, salt), iv);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);
  let zipped: Buffer;
  try {
    zipped = Buffer.concat([decipher.update(buf.subarray(o)), decipher.final()]);
  } catch {
    throw new BackupKeyError("La llave no corresponde a este respaldo (o el archivo está dañado).");
  }
  return gunzipSync(zipped);
}
