/** Nombre corto del dispositivo a partir del user-agent, para la lista de sesiones ("iPhone · Safari"). */
export function deviceLabel(ua: string | null | undefined): string {
  const s = ua ?? "";
  const device = /iPhone/.test(s)
    ? "iPhone"
    : /iPad/.test(s)
      ? "iPad"
      : /Android/.test(s)
        ? "Android"
        : /Macintosh|Mac OS X/.test(s)
          ? "Mac"
          : /Windows/.test(s)
            ? "Windows"
            : /Linux/.test(s)
              ? "Linux"
              : "Dispositivo";
  const browser = /Edg\//.test(s)
    ? "Edge"
    : /OPR\/|Opera/.test(s)
      ? "Opera"
      : /SamsungBrowser/.test(s)
        ? "Samsung Internet"
        : /CriOS|Chrome\//.test(s)
          ? "Chrome"
          : /FxiOS|Firefox\//.test(s)
            ? "Firefox"
            : /Safari\//.test(s)
              ? "Safari"
              : "";
  return browser ? `${device} · ${browser}` : device;
}
