import { renderSVG } from "uqr";

const escapeAttr = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Server-side QR code as inline SVG that follows `currentColor`. */
export function qrSvg(url: string): string {
  const svg = renderSVG(url, {
    blackColor: "currentColor",
    whiteColor: "transparent",
    border: 1,
  });
  return svg.replace(
    "<svg ",
    `<svg role="img" aria-label="${escapeAttr(`QR code for ${url}`)}" `,
  );
}
