import { expect, test } from "bun:test";
import { Glob } from "bun";

const root = new URL("../..", import.meta.url).pathname;
const read = (path: string) => Bun.file(root + path).text();

test("tokens.css holds every CSS token in design.md", async () => {
  const tokens = await read("web/src/styles/tokens.css");
  const declared = [
    ...(await read("design.md")).matchAll(/^\s+(--[\w-]+: .+?;)/gm),
  ].map((match) => match[1] ?? "");
  expect(declared.length).toBeGreaterThan(30);
  expect(declared.filter((token) => !tokens.includes(token))).toEqual([]);
});

test("components use tokens, never raw values", async () => {
  const files = [...new Glob("**/*.astro").scanSync(`${root}web/src`)];
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const source = await read(`web/src/${file}`);
    const styles = source.match(/<style[\s\S]*?<\/style>/g)?.join("") ?? "";
    const raw = styles.match(/#[\da-f]{3,8}\b|\b[\d.]+(px|r?em|m?s)\b|rgba?\(/gi);
    expect({ file, raw }).toEqual({ file, raw: null });
  }
});

// Theme blocks of design.md, parsed into token -> hex.
function colors(css: string): Record<string, string> {
  return Object.fromEntries(
    [...css.matchAll(/^\s+(--[\w-]+): (#[\da-f]{6});/gim)].map((m) => [
      m[1] ?? "",
      m[2] ?? "",
    ]),
  );
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("R4 documented color pairs meet WCAG AA in light and dark", async () => {
  const blocks = [
    ...(await read("design.md")).matchAll(/```css\n([\s\S]*?)```/g),
  ].map((match) => match[1] ?? "");
  const dark = blocks.find((block) => block.includes("prefers-color-scheme"));
  const light = blocks.find((block) => block.includes("--bg-canvas") && block !== dark);
  expect(dark).toBeDefined();
  expect(light).toBeDefined();

  const surfaces = ["--bg-canvas", "--bg-surface", "--bg-accent-soft"];
  const pairs: [string, string, number][] = [
    ...["--text-primary", "--text-muted", "--text-accent"].flatMap((text) =>
      surfaces.map((bg): [string, string, number] => [text, bg, 4.5]),
    ),
    ["--focus-ring", "--bg-canvas", 3],
  ];
  for (const [theme, css] of [["light", light ?? ""], ["dark", dark ?? ""]]) {
    const palette = colors(css ?? "");
    for (const [fg, bg, minimum] of pairs) {
      const ratio = contrast(palette[fg] ?? "#000000", palette[bg] ?? "#000000");
      expect({ theme, fg, bg, ok: ratio >= minimum, ratio: ratio.toFixed(2) }).toMatchObject({ ok: true });
    }
  }
});

test("tokens.css uses the same breakpoint and dark media query as design.md", async () => {
  const [tokens, design] = [await read("web/src/styles/tokens.css"), await read("design.md")];
  for (const query of ["@media (min-width: 768px)", "@media (prefers-color-scheme: dark)"]) {
    expect(design).toContain(query);
    expect(tokens).toContain(query);
  }
});
