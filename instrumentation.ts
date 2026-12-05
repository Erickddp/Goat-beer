import type { Instrumentation } from "next";

/**
 * Errores que Next.js atrapa en el servidor (páginas, rutas de API, acciones) → lib/observability/report.ts.
 * Las rutas que atrapan su propio error (checkout, webhook, cron) llaman a reportError ellas mismas.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("./lib/observability/report");
  const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : null;
  await reportError({
    source: "server",
    scope: context.routeType,
    error: err,
    path: request.path,
    digest,
  });
};
