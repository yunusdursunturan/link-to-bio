import { expect, test } from "bun:test";
import { qrData } from "../src/lib/qr";
import { buildShareLinks } from "../src/lib/share";

const url = "https://example.com/yunus-turan";

test("C1 builds the four share URLs", () => {
  const e = encodeURIComponent;
  const text = "Yunus Turan | Links";
  expect(buildShareLinks(url, "Yunus Turan")).toEqual({
    x: `https://x.com/intent/post?url=${e(url)}&text=${e(text)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`,
    whatsapp: `https://wa.me/?text=${e(`${text} ${url}`)}`,
    email: `mailto:?subject=${e(text)}&body=${e(url)}`,
  });
});

test("C2 special characters cannot break out of a parameter", () => {
  const name = 'A & B "C" #1?';
  const text = `${name} | Links`;
  const links = buildShareLinks(url, name);
  const x = new URL(links.x).searchParams;
  expect(x.get("url")).toBe(url);
  expect(x.get("text")).toBe(text);
  expect(new URL(links.linkedin).searchParams.get("url")).toBe(url);
  expect(new URL(links.whatsapp).searchParams.get("text")).toBe(`${text} ${url}`);
  const mail = new URL(links.email);
  expect(mail.searchParams.get("subject")).toBe(text);
  expect(mail.searchParams.get("body")).toBe(url);
});

test("C5 the QR data comes from the given URL only", () => {
  const qr = qrData(url);
  expect(qr.d.startsWith("M")).toBe(true);
  expect(qr.viewBox).toMatch(/^0 0 \d+ \d+$/);
  expect(qr).not.toEqual(qrData("https://example.com/other"));
  expect(qrData(url)).toEqual(qr);
});

test("C6 no hostname is hard-coded in share code", async () => {
  const root = new URL("../src/", import.meta.url).pathname;
  for (const file of ["lib/qr.ts", "components/ShareModal.astro", "pages/[username].astro"]) {
    expect(await Bun.file(root + file).text()).not.toMatch(/example\.com|yunus-turan|localhost|127\.0\.0\.1/);
  }
});

test("C9 uqr is the only new dependency", async () => {
  const pkg = await Bun.file(new URL("../package.json", import.meta.url)).json();
  expect(Object.keys(pkg.dependencies).sort()).toEqual(["@astrojs/node", "astro", "uqr"]);
});
