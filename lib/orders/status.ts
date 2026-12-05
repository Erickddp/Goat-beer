/**
 * Estados del pedido y transiciones permitidas. Pura, para probarse con `node --test`.
 *
 *   pending ─┬─> paid ──> preparing ──> shipped ──> delivered
 *            ├─> rejected / expired / cancelled
 *   paid, preparing ──> cancelled | refunded   (regresa el stock)
 *   shipped, delivered ──> refunded            (no regresa stock: la cerveza ya salió)
 *   expired ──> paid   (pago tardío, p. ej. OXXO: se acepta y se marca para revisión)
 */

export const ORDER_STATUSES = [
  "pending",
  "paid",
  "rejected",
  "expired",
  "preparing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type InventoryState = "reserved" | "committed" | "released";

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["paid", "rejected", "expired", "cancelled"],
  paid: ["preparing", "shipped", "delivered", "cancelled", "refunded"],
  preparing: ["shipped", "delivered", "cancelled", "refunded"],
  shipped: ["delivered", "refunded"],
  delivered: ["refunded"],
  expired: ["paid", "cancelled"],
  rejected: ["paid", "cancelled"],
  cancelled: [],
  refunded: [],
};

export const isOrderStatus = (s: unknown): s is OrderStatus =>
  typeof s === "string" && (ORDER_STATUSES as readonly string[]).includes(s);

export const canTransition = (from: OrderStatus, to: OrderStatus) => TRANSITIONS[from].includes(to);

export const allowedNext = (from: OrderStatus): readonly OrderStatus[] => TRANSITIONS[from];

export type InventoryEffect =
  /** Apartado → descontado del stock. */
  | "commit"
  /** Ya no estaba apartado (pago tardío): descontar lo que alcance del stock libre. */
  | "commit-late"
  /** Soltar el apartado. */
  | "release"
  /** Regresar al stock lo que se había descontado. */
  | "restock"
  | "none";

/** Qué le pasa al inventario al pasar a `to`, según cómo está hoy el pedido. */
export function inventoryEffect(from: OrderStatus, to: OrderStatus, state: InventoryState): InventoryEffect {
  if (to === "paid") return state === "reserved" ? "commit" : state === "released" ? "commit-late" : "none";
  if (state === "reserved" && (to === "expired" || to === "rejected" || to === "cancelled")) return "release";
  if (state === "committed" && (to === "cancelled" || to === "refunded") && (from === "paid" || from === "preparing")) {
    return "restock";
  }
  return "none";
}

export const nextInventoryState = (effect: InventoryEffect, state: InventoryState): InventoryState => {
  switch (effect) {
    case "commit":
    case "commit-late":
      return "committed";
    case "release":
    case "restock":
      return "released";
    case "none":
      return state;
  }
};

/** Texto para el cliente en /pedido/[token]. */
export const STATUS_LABEL_ES: Record<OrderStatus, string> = {
  pending: "Esperando pago",
  paid: "Pagado",
  rejected: "Pago rechazado",
  expired: "Vencido",
  preparing: "Preparando tu pedido",
  shipped: "En camino",
  delivered: "Entregado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
};

/** Estados en los que el pedido ya se cobró y el negocio debe atenderlo. */
export const isPaidLike = (s: OrderStatus) => s === "paid" || s === "preparing" || s === "shipped" || s === "delivered";
