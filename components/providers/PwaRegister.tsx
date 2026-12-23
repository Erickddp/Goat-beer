"use client";

import { useEffect } from "react";
import { startPwa } from "@/lib/pwa";

/** Registra el service worker y prepara el botón "Instalar app". No pinta nada. */
export default function PwaRegister() {
  useEffect(() => startPwa(), []);
  return null;
}
