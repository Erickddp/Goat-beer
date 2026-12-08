import "server-only";
/**
 * Llaves de acceso (passkeys / WebAuthn): Face ID, huella o PIN del celular.
 * La llave queda atada al dominio desde el que se registró (rpID): si el sitio cambia de dominio,
 * hay que registrar las llaves otra vez (la clave y la llave maestra siguen funcionando).
 */
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { db } from "../db/index.ts";
import { deviceLabel } from "./device.ts";

const CHALLENGE_SECONDS = 300;
const USER_ID = new TextEncoder().encode("goat-beer-admin");

/** Dominio y origen tal como los ve el navegador (detrás de Vercel, la cabecera reenviada). */
export function relyingParty(request: Request): { rpID: string; origin: string } {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return { rpID: host.replace(/:\d+$/, ""), origin: `${proto}://${host}` };
}

async function saveChallenge(challenge: string, kind: "register" | "login") {
  await db()`delete from admin_challenges where expires_at < now()`;
  await db()`
    insert into admin_challenges (challenge, kind, expires_at)
    values (${challenge}, ${kind}, now() + make_interval(secs => ${CHALLENGE_SECONDS}))`;
}

/** Un reto sirve una sola vez: se borra al usarlo. */
const consumeChallenge = (kind: "register" | "login") => async (challenge: string) => {
  const rows = await db()`
    delete from admin_challenges where challenge = ${challenge} and kind = ${kind} and expires_at > now() returning 1`;
  return rows.length === 1;
};

export interface PasskeyRow {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

export async function listPasskeys(): Promise<PasskeyRow[]> {
  return db()<PasskeyRow[]>`select id, name, created_at, last_used_at from admin_passkeys order by created_at`;
}

export async function deletePasskey(id: string): Promise<boolean> {
  const r = await db()`delete from admin_passkeys where id = ${id}`;
  return r.count > 0;
}

export async function registrationOptions(request: Request) {
  const { rpID } = relyingParty(request);
  const existing = await db()<{ id: string; transports: string[] }[]>`select id, transports from admin_passkeys`;
  const options = await generateRegistrationOptions({
    rpName: "Drunk G.O.A.T. · Panel",
    rpID,
    userID: USER_ID,
    userName: "Negocio",
    userDisplayName: "Panel Drunk G.O.A.T.",
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.id, transports: c.transports })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  await saveChallenge(options.challenge, "register");
  return options;
}

export async function registerPasskey(
  request: Request,
  response: RegistrationResponseJSON,
  name: string | null,
): Promise<{ ok: true; passkey: PasskeyRow } | { ok: false; error: string }> {
  const { rpID, origin } = relyingParty(request);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: consumeChallenge("register"),
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch {
    return { ok: false, error: "No se pudo verificar la llave. Intenta de nuevo." };
  }
  if (!verification.verified) return { ok: false, error: "No se pudo verificar la llave." };
  const { credential } = verification.registrationInfo;
  const label = (name?.trim() || deviceLabel(request.headers.get("user-agent"))).slice(0, 60);
  const [row] = await db()<PasskeyRow[]>`
    insert into admin_passkeys (id, public_key, counter, transports, name)
    values (${credential.id}, ${Buffer.from(credential.publicKey)}, ${credential.counter}, ${credential.transports ?? []}, ${label})
    on conflict (id) do nothing
    returning id, name, created_at, last_used_at`;
  if (!row) return { ok: false, error: "Esa llave ya estaba registrada." };
  return { ok: true, passkey: row };
}

export async function loginOptions(request: Request) {
  const { rpID } = relyingParty(request);
  // Sin lista de llaves: el celular ofrece la que tenga para este sitio (llave "descubrible").
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  await saveChallenge(options.challenge, "login");
  return options;
}

export async function verifyLogin(request: Request, response: AuthenticationResponseJSON): Promise<boolean> {
  const { rpID, origin } = relyingParty(request);
  if (typeof response?.id !== "string" || response.id.length > 512) return false;
  const [key] = await db()<{ id: string; public_key: Buffer; counter: string; transports: string[] }[]>`
    select id, public_key, counter, transports from admin_passkeys where id = ${response.id}`;
  if (!key) return false;
  try {
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: consumeChallenge("login"),
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: Number(key.counter), transports: key.transports },
    });
    if (!result.verified) return false;
    await db()`
      update admin_passkeys set counter = ${result.authenticationInfo.newCounter}, last_used_at = now() where id = ${key.id}`;
    return true;
  } catch {
    return false;
  }
}
