"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Mientras el pedido no esté entregado, pregunta su estado cada pocos segundos y refresca la página
 * en cuanto cambia: el comprador ve "Pago confirmado" sin recargar. Más lento con la pestaña oculta.
 */
export function LiveRefresh({ token, status, paymentId }: { token: string; status: string; paymentId?: string | null }) {
  const router = useRouter();

  // Regreso de Mercado Pago: pedir al servidor que consulte ese pago ya, sin esperar el webhook.
  useEffect(() => {
    if (!paymentId) return;
    let alive = true;
    fetch(`/api/orders/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentId }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { status?: string; lastPaymentRejected?: boolean; paymentPending?: boolean } | null) => {
        if (alive && data && (data.status !== status || data.lastPaymentRejected || data.paymentPending)) router.refresh();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [token, paymentId, status, router]);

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
