"use client";

import { localeOfPath } from "@/lib/i18n/config";
import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import { findProduct, useCatalog } from "@/lib/catalog/store";
import { clampQty, computeTotals, maxQtyForLine, reconcileLines } from "./logic";
import { checkMix, lineKey, normalizeMix } from "./mix";
import { track } from "@/lib/analytics/client";
import type { CartLine, CartProvider, CartTotals, CheckoutResult } from "./types";

/** localStorage envuelto en try/catch: modo privado, cuota llena o almacenamiento bloqueado. */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      /* sin persistencia, el carrito sigue funcionando en memoria */
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      /* noop */
    }
  },
};

export interface CartNotice {
  removed: (string | null)[];
  reduced: string[];
}

/** Zona de entrega tal como la devuelve POST /api/checkout/quote (montos en centavos). */
export interface CheckoutZone {
  id: string;
  name: string;
  /** `pickup`: recoger en la cervecería (sin dirección ni envío). */
  kind: "delivery" | "pickup";
  shippingCents: number | null;
  minOrderCents: number | null;
  /** Botellas mínimas del pedido. */
  minUnits: number | null;
  /** Envío gratis desde este subtotal (ya con descuento). */
  freeShippingFromCents: number | null;
  /** Dirección y horario del punto de recogida, o notas de la zona. */
  details: string | null;
}

interface CartUI {
  isOpen: boolean;
  checkoutOpen: boolean;
  /** Paso de datos de entrega abierto (solo en modo `manual` o `mercadopago`). */
  detailsOpen: boolean;
  /** Modo de cobro que reportó el servidor y zonas activas, para el paso de datos. */
  checkoutMode: "manual" | "mercadopago" | null;
  zones: CheckoutZone[];
  checkoutMessage: string | null;
  /** Error del checkout que se muestra dentro del carrito (p. ej. algo se agotó). */
  checkoutError: string | null;
  /** Se incrementa en cada "Agregar" para animar el botón del carrito. */
  bump: number;
  /** Aviso cuando el carrito guardado cambió para ajustarse al catálogo. */
  notice: CartNotice | null;
  open(): void;
  close(): void;
  closeCheckout(): void;
  closeDetails(): void;
  /**
   * "Pagar" del carrito: pregunta al servidor el modo de cobro. Con pagos activos abre el paso
   * de datos de entrega; en la preview valida el carrito y muestra el modal "muy pronto".
   */
  startCheckout(): Promise<void>;
  dismissNotice(): void;
  /** Ajusta las líneas al catálogo vigente (al rehidratar y cuando llega el catálogo del servidor). */
  reconcile(): void;
}

export type CartStore = CartProvider & CartUI;

const catalog = () => useCatalog.getState().products;

export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      lines: [],
      isOpen: false,
      checkoutOpen: false,
      detailsOpen: false,
      checkoutMode: null,
      zones: [],
      checkoutMessage: null,
      checkoutError: null,
      bump: 0,
      notice: null,

      add: (productId, quantity = 1, rawMix) => {
        const product = findProduct(catalog(), productId);
        if (!product || product.status !== "available") return;
        const mix = rawMix ? normalizeMix(rawMix) : null;
        // Un paquete armable solo entra con una mezcla completa; uno normal, sin mezcla.
        const spec = product.mix ? { size: product.mix.size, options: product.mix.options.map((o) => o.id) } : null;
        if (checkMix(mix ?? undefined, spec)) return;
        const line = { productId, ...(mix && { mix }) };
        const key = lineKey(line);
        const max = maxQtyForLine(product, line);
        if (max === 0) return;
        set((s) => {
          const existing = s.lines.find((l) => lineKey(l) === key);
          const lines = existing
            ? s.lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.min(max, clampQty(l.quantity + quantity)) } : l))
            : [...s.lines, { ...line, quantity: Math.min(max, clampQty(quantity)) }];
          return { lines, bump: s.bump + 1 };
        });
        track("add_to_cart", { id: productId, q: Math.min(max, clampQty(quantity)) });
      },
      setQuantity: (key, quantity) => {
        set((s) => ({
          lines: s.lines
            .map((l) => {
              if (lineKey(l) !== key) return l;
              const product = findProduct(catalog(), l.productId);
              const max = product ? maxQtyForLine(product, l) : 0;
              return { ...l, quantity: Math.min(max, clampQty(quantity)) };
            })
            .filter((l) => l.quantity > 0),
        }));
      },
      remove: (key) => set((s) => ({ lines: s.lines.filter((l) => lineKey(l) !== key) })),
      clear: () => set({ lines: [] }),

      reconcile: () => {
        const { lines, removed, reduced } = reconcileLines(get().lines, catalog());
        const changed = removed.length > 0 || reduced.length > 0;
        set({ lines, ...(changed && { notice: { removed, reduced } }) });
      },

      checkout: async () => {
        let result: CheckoutResult;
        try {
          const res = await fetch("/api/checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lines: get().lines, locale: localeOfPath(window.location.pathname) }),
          });
          result = (await res.json()) as CheckoutResult;
        } catch {
          result = { status: "coming_soon", message: "" };
        }
        if (result.status === "redirect") {
          window.location.assign(result.url);
        } else if (result.status === "error") {
          set({ checkoutError: result.message });
        } else {
          set({ isOpen: false, checkoutOpen: true, checkoutMessage: result.message || null, checkoutError: null });
        }
        return result;
      },

      startCheckout: async () => {
        set({ checkoutError: null });
        track("checkout_start");
        try {
          const res = await fetch("/api/checkout/quote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lines: get().lines }),
          });
          if (res.ok) {
            const data = (await res.json()) as { mode?: string; zones?: CheckoutZone[] };
            const zones = Array.isArray(data.zones) ? data.zones : [];
            if ((data.mode === "manual" || data.mode === "mercadopago") && zones.length > 0) {
              set({ isOpen: false, detailsOpen: true, checkoutMode: data.mode, zones });
              return;
            }
          }
        } catch {
          /* sin red o servidor caído: se sigue con la validación del carrito */
        }
        await get().checkout();
      },

      open: () => set({ isOpen: true }),
      close: () => set({ isOpen: false, checkoutError: null }),
      closeCheckout: () => set({ checkoutOpen: false }),
      closeDetails: () => set({ detailsOpen: false }),
      dismissNotice: () => set({ notice: null }),
    }),
    {
      name: "goat-cart",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ lines: s.lines }),
      // Se rehidrata en el cliente (CartRoot) para evitar desajustes de hidratación.
      skipHydration: true,
      // Un carrito guardado puede traer productos que ya no existen o cantidades inválidas.
      // Solo si ya llegó el catálogo del servidor; si no, lo hace <CatalogSync/> al recibirlo.
      onRehydrateStorage: () => (state) => {
        if (useCatalog.getState().synced) state?.reconcile();
      },
    },
  ),
);

export const getTotals = (lines: CartLine[]): CartTotals => computeTotals(lines, catalog());

/** Hook: totales que se recalculan cuando cambian las líneas o el catálogo. */
export function useCartTotals(): CartTotals {
  const lines = useCart((s) => s.lines);
  const products = useCatalog((s) => s.products);
  return computeTotals(lines, products);
}
