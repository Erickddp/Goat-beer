/**
 * Copia texto al portapapeles. El navegador interno de Instagram (por donde llega casi todo el mundo) a veces
 * no da permiso a `navigator.clipboard`: ahí se usa el método viejo con un campo temporal.
 */
export async function copyText(text: string): Promise<boolean> {
  // El método viejo va primero porque necesita el gesto del usuario, que se pierde después de un `await`.
  if (legacyCopy(text)) return true;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function legacyCopy(text: string): boolean {
  const previous = document.activeElement as HTMLElement | null;
  const area = document.createElement("textarea");
  area.value = text;
  area.readOnly = true;
  area.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
  // Dentro del diálogo abierto: fuera de él, un <dialog> modal no deja enfocar nada.
  (previous?.closest("dialog, [role='dialog']") ?? document.body).appendChild(area);
  try {
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    previous?.focus({ preventScroll: true });
  }
}
