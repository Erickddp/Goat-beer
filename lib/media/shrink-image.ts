/**
 * Reduce una foto en el navegador y la entrega como JPEG (data URL). Volver a dibujarla también le quita la
 * ubicación y demás metadatos antes de salir del celular. JPEG y no WebP: Safari no sabe codificar WebP.
 */
export async function shrinkToJpeg(file: File, { maxSide, maxBytes, square = false }: { maxSide: number; maxBytes: number; square?: boolean }) {
  const bmp = await createImageBitmap(file);
  try {
    // Cuadrada: recorte al centro.
    const side = Math.min(bmp.width, bmp.height);
    const src = square
      ? { x: (bmp.width - side) / 2, y: (bmp.height - side) / 2, w: side, h: side }
      : { x: 0, y: 0, w: bmp.width, h: bmp.height };
    const scale = Math.min(1, maxSide / Math.max(src.w, src.h));
    const width = Math.round(src.w * scale);
    const height = Math.round(src.h * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    // Los PNG transparentes saldrían con fondo negro.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bmp, src.x, src.y, src.w, src.h, 0, 0, width, height);
    for (const quality of [0.82, 0.7, 0.55, 0.4]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if ((url.length * 3) / 4 <= maxBytes) return { src: url, width, height };
    }
    throw new Error("size");
  } finally {
    bmp.close();
  }
}
