"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { input, type Api } from "./styles";

/**
 * Ajustes de acceso al panel:
 *  - Face ID / huella (passkeys) por dispositivo, con opción de quitar la de un celular perdido.
 *  - La clave propia del negocio (la llave maestra del hosting sigue sirviendo si se olvida).
 *  - Dispositivos con sesión abierta, para cerrarlos a distancia.
 */
interface Passkey {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

interface SessionRow {
  id: number;
  label: string;
  method: "master" | "password" | "passkey";
  remember: boolean;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
}

const METHOD: Record<SessionRow["method"], string> = { master: "llave maestra", password: "clave", passkey: "Face ID / huella" };

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { timeZone: "America/Ciudad_Juarez", day: "numeric", month: "short", year: "numeric" });
const moment = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", { timeZone: "America/Ciudad_Juarez", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const card = "rounded-md border border-foam/10 bg-stout/60 p-5 sm:p-6";
const ghostBtn =
  "min-h-11 cursor-pointer rounded-md border border-foam/20 px-4 text-sm text-foam transition-colors hover:border-gold/60 disabled:cursor-not-allowed disabled:opacity-50";
const dangerBtn = "min-h-11 cursor-pointer rounded-md px-3 text-sm text-ruby-bright hover:underline disabled:opacity-50";

export default function AccessPanel({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [method, setMethod] = useState<SessionRow["method"] | null>(null);
  useEffect(() => {
    api<{ method: SessionRow["method"] }>("/api/admin/session").then((d) => setMethod(d.method), () => {});
  }, [api, reloadKey]);

  return (
    <div className="mt-8 grid gap-6">
      <Passkeys api={api} reloadKey={reloadKey} />
      <Password api={api} reloadKey={reloadKey} viaPasskey={method === "passkey"} />
      <Sessions api={api} reloadKey={reloadKey} />
    </div>
  );
}

function Passkeys({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [list, setList] = useState<Passkey[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [supported] = useState(() => typeof window !== "undefined" && "PublicKeyCredential" in window);

  const load = useCallback(() => {
    api<{ passkeys: Passkey[] }>("/api/admin/passkeys").then(
      (d) => setList(d.passkeys),
      (e: Error) => setMsg({ ok: false, text: e.message }),
    );
  }, [api]);
  useEffect(load, [load, reloadKey]);

  const add = async () => {
    setBusy("add");
    setMsg(null);
    try {
      const { startRegistration } = await import("@simplewebauthn/browser");
      const optionsJSON = await api<Parameters<typeof startRegistration>[0]["optionsJSON"]>("/api/admin/passkeys/options", { method: "POST" });
      const response = await startRegistration({ optionsJSON });
      await api("/api/admin/passkeys", { method: "POST", body: JSON.stringify({ response, name: name.trim() || null }) });
      setName("");
      setMsg({ ok: true, text: "Listo. La próxima vez entra con “Entrar con Face ID o huella”." });
      load();
    } catch (e) {
      const err = e as Error;
      setMsg({
        ok: false,
        text:
          err.name === "InvalidStateError"
            ? "Este dispositivo ya tiene su llave registrada."
            : err.name === "NotAllowedError" || err.name === "AbortError"
              ? "Se canceló. Intenta de nuevo."
              : err.message,
      });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (p: Passkey) => {
    if (!window.confirm(`¿Quitar la llave “${p.name}”? Ese dispositivo ya no podrá entrar con Face ID o huella.`)) return;
    setBusy(p.id);
    try {
      await api(`/api/admin/passkeys/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="acc-passkeys" className={card}>
      <h2 id="acc-passkeys" className="font-display text-2xl font-light">
        Face ID y huella
      </h2>
      <p className="mt-2 max-w-prose text-sm text-foam-muted">
        Entra sin escribir clave: con la cara, la huella o el PIN de tu celular. La llave se guarda en el dispositivo y no sale de
        él; activa uno por uno los que uses.
      </p>

      {list && list.length > 0 && (
        <ul className="mt-5 divide-y divide-foam/10 border-y border-foam/10">
          {list.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-foam">{p.name}</p>
                <p className="text-xs text-foam-faint">
                  Desde el {day(p.created_at)} · {p.last_used_at ? `último uso ${moment(p.last_used_at)}` : "sin usar todavía"}
                </p>
              </div>
              <button type="button" className={dangerBtn} disabled={busy !== null} onClick={() => remove(p)}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && <p className="mt-5 text-sm text-foam-faint">Todavía no hay ningún dispositivo con Face ID o huella.</p>}

      {supported ? (
        <div className="mt-5 grid gap-3 sm:flex sm:items-end">
          <label className="text-sm text-foam-muted sm:max-w-xs sm:flex-1">
            Nombre (opcional)
            <input className={input} value={name} maxLength={60} placeholder="Ej. iPhone de Enrique" onChange={(e) => setName(e.target.value)} />
          </label>
          <button
            type="button"
            onClick={add}
            disabled={busy !== null}
            className="min-h-11 cursor-pointer rounded-md bg-gold px-5 text-sm font-semibold text-ink transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy === "add" ? "Esperando…" : "Activar en este dispositivo"}
          </button>
        </div>
      ) : (
        <p className="mt-5 text-sm text-foam-faint">Este navegador no admite Face ID ni huella. Ábrelo desde Safari o Chrome en tu celular.</p>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-sm ${msg.ok ? "text-gold" : "text-ruby-bright"}`}>
          {msg.text}
        </p>
      )}
    </section>
  );
}

function Password({ api, reloadKey, viaPasskey }: { api: Api; reloadKey: number; viaPasskey: boolean }) {
  const [info, setInfo] = useState<{ hasPassword: boolean; updatedAt: string | null } | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    api<{ hasPassword: boolean; updatedAt: string | null }>("/api/admin/password").then(setInfo, () => {});
  }, [api]);
  useEffect(load, [load, reloadKey]);

  const mismatch = repeat.length > 0 && repeat !== next;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ closedSessions: number }>("/api/admin/password", {
        method: "PUT",
        body: JSON.stringify({ current: viaPasskey ? undefined : current, next }),
      });
      setCurrent("");
      setNext("");
      setRepeat("");
      setMsg({
        ok: true,
        text: `Clave guardada.${r.closedSessions ? ` Se cerró la sesión en ${r.closedSessions} dispositivo${r.closedSessions === 1 ? "" : "s"} más.` : ""}`,
      });
      load();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="acc-password" className={card}>
      <h2 id="acc-password" className="font-display text-2xl font-light">
        Tu clave
      </h2>
      <p className="mt-2 max-w-prose text-sm text-foam-muted">
        {info?.hasPassword
          ? `Clave propia del negocio, cambiada el ${day(info.updatedAt!)}.`
          : "Todavía entras con la llave maestra del hosting. Pon una clave propia, fácil de recordar para ti y difícil de adivinar."}{" "}
        Si la olvidas, la llave maestra sigue abriendo el panel.
      </p>
      <form onSubmit={submit} className="mt-5 grid max-w-md gap-4">
        <input type="text" name="username" autoComplete="username" value="Panel Drunk G.O.A.T." readOnly hidden />
        {!viaPasskey && (
          <label className="text-sm text-foam-muted">
            {info?.hasPassword ? "Clave actual" : "Llave maestra"}
            <input
              type="password"
              autoComplete="current-password"
              className={input}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
        )}
        <div>
          <label className="text-sm text-foam-muted">
            Clave nueva
            <input
              type="password"
              autoComplete="new-password"
              minLength={10}
              aria-describedby="acc-pw-hint"
              className={input}
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </label>
          <p id="acc-pw-hint" className="mt-1 text-xs text-foam-faint">
            Mínimo 10 caracteres. Una frase corta funciona bien, como “cabra-negra-en-el-desierto”.
          </p>
        </div>
        <label className="text-sm text-foam-muted">
          Repite la clave nueva
          <input
            type="password"
            autoComplete="new-password"
            className={input}
            aria-invalid={mismatch}
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
          {mismatch && <span className="mt-1 block text-xs text-ruby-bright">No coincide.</span>}
        </label>
        <button
          type="submit"
          disabled={busy || next.length < 10 || repeat !== next || (!viaPasskey && !current)}
          className="min-h-11 cursor-pointer rounded-md bg-gold px-5 text-sm font-semibold text-ink transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Guardando…" : "Guardar clave"}
        </button>
        <p className="text-xs text-foam-faint">Al guardarla se cierra la sesión en los demás dispositivos (este se queda dentro).</p>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-gold" : "text-ruby-bright"}`}>
            {msg.text}
          </p>
        )}
      </form>
    </section>
  );
}

function Sessions({ api, reloadKey }: { api: Api; reloadKey: number }) {
  const [list, setList] = useState<SessionRow[] | null>(null);
  const [busy, setBusy] = useState<number | "others" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ sessions: SessionRow[] }>("/api/admin/sessions").then(
      (d) => setList(d.sessions),
      (e: Error) => setError(e.message),
    );
  }, [api]);
  useEffect(load, [load, reloadKey]);

  const close = async (target: number | "others") => {
    setBusy(target);
    setError(null);
    try {
      await api("/api/admin/sessions", { method: "DELETE", body: JSON.stringify(target === "others" ? { others: true } : { id: target }) });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const others = list?.filter((s) => !s.current).length ?? 0;

  return (
    <section aria-labelledby="acc-sessions" className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="acc-sessions" className="font-display text-2xl font-light">
          Dispositivos con sesión
        </h2>
        {others > 0 && (
          <button type="button" className={ghostBtn} disabled={busy !== null} onClick={() => close("others")}>
            {busy === "others" ? "Cerrando…" : "Cerrar todos los demás"}
          </button>
        )}
      </div>
      <p className="mt-2 max-w-prose text-sm text-foam-muted">¿Perdiste el celular o entraste en uno prestado? Ciérralo desde aquí.</p>
      {list && (
        <ul className="mt-5 divide-y divide-foam/10 border-y border-foam/10">
          {list.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-foam">
                  {s.label}
                  {s.current && <span className="ml-2 rounded-pill bg-gold/15 px-2 py-0.5 text-xs text-gold">este</span>}
                </p>
                <p className="text-xs text-foam-faint">
                  Con {METHOD[s.method]} · activo {moment(s.last_seen_at)} ·{" "}
                  {s.remember ? `recordado hasta el ${day(s.expires_at)}` : "solo esta visita"}
                </p>
              </div>
              {!s.current && (
                <button type="button" className={dangerBtn} disabled={busy !== null} onClick={() => close(s.id)}>
                  Cerrar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-ruby-bright">
          {error}
        </p>
      )}
    </section>
  );
}
