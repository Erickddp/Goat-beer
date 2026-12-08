"use client";

import dynamic from "next/dynamic";

/** El panel vive solo en el navegador (la sesión es una cookie; nada que prerenderizar). */
const AdminPanel = dynamic(() => import("./AdminPanel"), {
  ssr: false,
  loading: () => <p className="text-foam-muted">Cargando…</p>,
});

export default function AdminClient() {
  return <AdminPanel />;
}
