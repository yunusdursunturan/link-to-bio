import { renderSVG } from "uqr";

export interface Qr {
  viewBox: string;
  d: string;
}

/** Server-side QR code data. The template builds the `<svg>`, so Astro escapes the label. */
export function qrData(url: string): Qr {
  const svg = renderSVG(url, { border: 1 });
  const viewBox = svg.match(/viewBox="([\d. ]+)"/)?.[1] ?? "0 0 0 0";
  const d = svg.match(/<path[^>]* d="([^"]*)"/)?.[1] ?? "";
  return { viewBox, d };
}
