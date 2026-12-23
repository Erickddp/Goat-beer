/** Clases compartidas por los formularios del panel. */
export const input =
  "mt-1 block w-full rounded-md border border-foam/15 bg-ink/60 px-3 py-2 text-foam focus:border-gold focus:outline-none aria-[invalid=true]:border-ruby-bright";

export const saveBtn =
  "mt-4 min-h-11 w-full cursor-pointer rounded-md bg-gold px-4 text-sm font-semibold text-ink transition-colors hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-40";

export const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

export type Api = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Avisa al panel que algo se guardó (con su nombre, para el aviso) y recarga los datos. */
export type OnSaved = (what?: string) => void;
