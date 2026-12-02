"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Mientras el pedido no esté entregado, pregunta su estado cada pocos segundos y refresca la página
 * en cuanto cambia: el comprador ve "Pago confirmado" sin recargar. Más lento con la pestaña oculta.
 */
export function LiveRefresh({ token, status }: { token: string; status: string }) {
  const router = useRouter();
  useEffect(() => {
    if (["delivered", "cancelled", "refunded", "expired", "rejected"].includes(status)) return;
    let stop = false;
    let timer: number | undefined;
    const started = Date.now();
    const tick = async () => {
      if (stop) return;
      try {
        const res = await fetch(`/api/orders/${token}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { status?: string };
          if (data.status && data.status !== status) {
            router.refresh();
            return;
          }
        }
      } catch {
        /* sin red: se reintenta */
      }
      // 4 s los primeros 10 minutos (esperando pago), luego cada minuto.
      const fast = status === "pending" && Date.now() - started < 10 * 60_000;
      const delay = document.hidden ? 60_000 : fast ? 4_000 : 60_000;
      timer = window.setTimeout(tick, delay);
    };
    timer = window.setTimeout(tick, 3_000);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [token, status, router]);
  return null;
}
