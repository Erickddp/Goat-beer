"use client";

import { useEffect } from "react";
import { useCart } from "@/lib/cart/store";

/** Vacía el carrito cuando el pedido ya quedó registrado (pagado o enviado por WhatsApp). */
export function ClearCart() {
  useEffect(() => {
    useCart.persist.rehydrate();
    useCart.getState().clear();
  }, []);
  return null;
}
