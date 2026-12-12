import { Glob } from "bun";
import { buildShareLinks } from "../src/lib/share";
import { qrData } from "../src/lib/qr";
import { afterAll, beforeAll, expect, test } from "bun:test";
import profile from "../../api/tests/fixtures/profile.json";
import fixture from "../../api/tests/fixtures/sample-profile.json";
import analytics from "../../api/tests/fixtures/analytics.json";

// Builds the site and runs the real server against a stub API.
const webDir = new URL("..", import.meta.url).pathname;
let respond: (request: Request) => Response;
const api = Bun.serve({ port: 0, fetch: (request) => respond(request) });
let server: Bun.Subprocess | undefined;
let origin = "";

async function freePort(): Promise<number> {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  await probe.stop(true);
  if (port === undefined) throw new Error("no free port");
  return port;
}

beforeAll(async () => {
  const build = Bun.spawnSync(["bun", "run", "build"], { cwd: webDir });
  if (!build.success) throw new Error(build.stderr.toString());

  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  respond = () => Response.json(fixture);
  server = Bun.spawn(["bun", "run", "start"], {
    cwd: webDir,
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      API_URL: api.url.href,
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await fetch(origin).catch(() => null)) return;
    await Bun.sleep(50);
  }
  throw new Error("web server did not start");
}, 60_000);

afterAll(async () => {
  server?.kill();
  await server?.exited;
  await api.stop(true);
});

async function load(handler: (request: Request) => Response) {
  respond = handler;
  const response = await fetch(`${origin}/yunus-turan`);
  return { status: response.status, html: await response.text() };
}

async function select(html: string, selector: string) {
  const found: { attrs: Record<string, string>; text: string }[] = [];
  await new HTMLRewriter()
    .on(selector, {
      element(element) {
        found.push({ attrs: Object.fromEntries(element.attributes), text: "" });
      },
      text(chunk) {
        const last = found.at(-1);
        if (last) last.text += chunk.text;
      },
    })
    .transform(new Response(html))
    .text();
  return found;
}

test("W4 renders the 9 links in order with href and rel", async () => {
  const { status, html } = await load(() => Response.json(fixture));
  expect(status).toBe(200);

  const links = await select(html, "section a");
  const expected = fixture.groups
    .filter((group) => group.layout !== "embed")
    .flatMap<{ url: string }>((group) => group.links);
  expect(expected).toHaveLength(9);
  expect(links.map((link) => link.attrs.href)).toEqual(
    expected.map((link) => link.url),
  );
  for (const { attrs } of links) {
    expect(attrs.rel).toBe("noopener noreferrer nofollow ugc");
    expect(attrs.target).toBeUndefined();
  }
});

test("renders prices and descriptions only where they exist", async () => {
  const { html } = await load(() => Response.json(fixture));
  const prices = await select(html, "section .price");
  expect(prices.map((price) => price.text)).toEqual([
    "$1,350",
    "$350",
    "$350",
    "$350",
  ]);
  expect(await select(html, "section a p")).toHaveLength(4);
});

test("sets the title and meta description and ships no inline JavaScript", async () => {
  const { html } = await load(() => Response.json(fixture));
  expect((await select(html, "title"))[0]?.text).toBe("Example Person | Links");
  const [meta] = await select(html, 'meta[name="description"]');
  expect(meta?.attrs.content).toBe(fixture.bio);
  // Only the small share-modal and click scripts, which have no QR encoder.
  const scripts = await select(html, "script");
  expect(scripts.length).toBeLessThanOrEqual(2);
  expect(scripts.map((script) => script.text).join("")).toContain("showModal");
});

test("does not render a group with no links", async () => {
  const copy = structuredClone(fixture);
  copy.groups[1]!.links = [];
  const { html } = await load(() => Response.json(copy));
  const headings = await select(html, "section h2");
  expect(headings.map((heading) => heading.text)).toEqual([
    "Featured",
    "Watch and book",
    "Find me online",
  ]);
});

test("W5 unknown username is a 404 page", async () => {
  const { status, html } = await load(() =>
    Response.json({ error: "profile_not_found" }, { status: 404 }),
  );
  expect(status).toBe(404);
  expect((await select(html, "h1"))[0]?.text).toBe("Profile not found");
});

test("W5 API failure is a 503 page with no internal detail", async () => {
  const { status, html } = await load(
    () => new Response("secret stack trace", { status: 500 }),
  );
  expect(status).toBe(503);
  expect((await select(html, "h1"))[0]?.text).toBe(
    "This page is unavailable. Try again shortly.",
  );
  expect(html).not.toContain("secret");
  expect(html).not.toContain("API returned");
});

test("the real profile renders its name and bio with no groups or links", async () => {
  const { status, html } = await load(() => Response.json(profile));
  expect(status).toBe(200);
  expect((await select(html, "title"))[0]?.text).toBe("Yunus Turan | Links");
  expect((await select(html, "h1"))[0]?.text).toBe("Yunus Turan");
  expect((await select(html, "p.bio"))[0]?.text).toBe("Yazılımcıyım.");
  expect(await select(html, "section")).toEqual([]);
  expect(await select(html, "section a")).toEqual([]);
});

test("C3 C4 C6 renders the share modal with the request origin", async () => {
  const { html } = await load(() => Response.json(fixture));
  const url = (await select(html, "[data-share-url]"))[0]?.text ?? "";
  expect(new URL(url).pathname).toBe(`/${fixture.username}`);
  expect(new URL(url).port).toBe(new URL(origin).port);
  const links = buildShareLinks(url, fixture.name);
  expect(html.indexOf(">Share</button>")).toBeLessThan(html.indexOf("<h1"));

  const [dialog] = await select(html, "dialog");
  expect(dialog?.attrs["aria-labelledby"]).toBe("share-heading");
  expect((await select(html, "#share-heading"))[0]?.text).toBe("Share");
  expect((await select(html, "[data-share-copy]"))[0]?.text).toBe("Copy link");
  expect((await select(html, "[aria-live]"))[0]?.attrs["aria-live"]).toBe("polite");

  const anchors = await select(html, "dialog ul a");
  expect(anchors.map((a) => a.attrs.href?.replaceAll("&amp;", "&"))).toEqual([
    links.x,
    links.linkedin,
    links.whatsapp,
    links.email,
  ]);
  for (const a of anchors.slice(0, 3)) {
    expect(a.attrs.target).toBe("_blank");
    expect(a.attrs.rel).toContain("noopener");
    expect(a.attrs.rel).toContain("noreferrer");
  }
  expect(anchors[3]?.attrs.target).toBeUndefined();

  const [svg] = await select(html, "dialog svg");
  expect(svg?.attrs["aria-label"]).toBe(`QR code for ${url}`);
  // C5: the QR is the encoder's output for the same URL the page shows.
  expect(html).toContain(`d="${qrData(url).d}"`);
});

test("C7 ships no QR encoder to the browser", async () => {
  const files = [...new Glob("**/*.{js,mjs}").scanSync(`${webDir}dist/client`)];
  for (const file of files) {
    expect(await Bun.file(`${webDir}dist/client/${file}`).text()).not.toMatch(/uqr/i);
  }
});

test("C11 not found has no share button", async () => {
  const { html } = await load(() => Response.json({ error: "x" }, { status: 404 }));
  expect(html).not.toContain("Share");
});

const embedGroup = fixture.groups.find((group) => group.layout === "embed");
if (!embedGroup) throw new Error("no embed group in the fixture");

test("C8 renders one sandboxed iframe per embed, in order", async () => {
  const { html } = await load(() => Response.json(fixture));
  const frames = await select(html, "section iframe");
  expect(frames).toHaveLength(3);
  expect(frames.map((f) => f.attrs.src)).toEqual(embedGroup.links.map((l) => l.url));
  expect(frames.map((f) => f.attrs.title)).toEqual(embedGroup.links.map((l) => l.title));
  for (const { attrs } of frames) {
    expect(attrs.loading).toBe("lazy");
    expect(attrs.referrerpolicy).toBe("strict-origin-when-cross-origin");
    expect(attrs.sandbox).toBe("allow-scripts allow-same-origin allow-popups allow-forms");
    expect(attrs.allowfullscreen).toBeDefined();
  }
  expect(await select(html, "a iframe")).toEqual([]);
});

test("C9 group headings are in order", async () => {
  const { html } = await load(() => Response.json(fixture));
  const headings = await select(html, "section h2");
  expect(headings.map((h) => h.text)).toEqual([
    "Featured",
    "Projects",
    "Watch and book",
    "Find me online",
  ]);
});

test("C11 embeds that fail the allowlist render nothing", async () => {
  const copy = structuredClone(fixture);
  const urls = [
    "https://evil.example/embed",
    "http://www.youtube.com/embed/x",
    "javascript:alert(1)",
  ];
  const group = copy.groups.find((g) => g.layout === "embed");
  if (!group) throw new Error("no embed group in the fixture");
  group.links.forEach((link, i) => {
    link.url = urls[i] ?? "";
  });
  const { status, html } = await load(() => Response.json(copy));
  expect(status).toBe(200);
  expect(await select(html, "iframe")).toEqual([]);
  expect(await select(html, "section a")).toHaveLength(9);
});

test("C13 never uses set:html", async () => {
  for (const file of new Glob("**/*").scanSync(`${webDir}src`)) {
    expect(await Bun.file(`${webDir}src/${file}`).text()).not.toContain("set:html");
  }
});

test("C17 every link anchor has its link id and the page names the click endpoint", async () => {
  const { html } = await load(() => Response.json(fixture));
  const anchors = await select(html, "section a");
  const expected = fixture.groups
    .filter((group) => group.layout !== "embed")
    .flatMap<{ id: string; url: string }>((group) => group.links);
  expect(anchors.map((a) => a.attrs["data-link-id"])).toEqual(expected.map((link) => link.id));
  for (const { attrs } of anchors) {
    expect(attrs.rel).toBe("noopener noreferrer nofollow ugc");
  }
  const [root] = await select(html, "[data-click-endpoint]");
  expect(root?.attrs["data-click-endpoint"]).toBe(new URL("/api/click", api.url).href);
  expect(root?.attrs["data-username"]).toBe(fixture.username);
});

async function loadStats(
  stats: () => Response,
  profileResponse: () => Response = () => Response.json(fixture),
) {
  respond = (request) =>
    new URL(request.url).pathname === "/api/analytics" ? stats() : profileResponse();
  const response = await fetch(`${origin}/${fixture.username}/stats`);
  return { status: response.status, html: await response.text() };
}

test("C18 stats page renders the totals and five tables with no script", async () => {
  const { status, html } = await loadStats(() => Response.json(analytics));
  expect(status).toBe(200);
  expect((await select(html, "title"))[0]?.text).toBe("Example Person | Stats");
  expect((await select(html, "h1"))[0]?.text).toBe("Example Person | Stats");
  const summary = (await select(html, ".summary dd")).map((dd) => dd.text);
  expect(summary).toEqual([String(analytics.total_clicks), String(analytics.unique_visitors)]);
  expect((await select(html, "caption")).map((c) => c.text)).toEqual([
    "Links",
    "Referrers",
    "Sources",
    "Mediums",
    "Campaigns",
  ]);
  expect(await select(html, "table")).toHaveLength(5);
  const headers = await select(html, "th");
  expect(headers.length).toBeGreaterThan(5);
  for (const th of headers) expect(th.attrs.scope).toBe("col");
  expect(html).toContain(">Direct<");
  expect(html).toContain(">None<");
  expect(html).not.toContain("<script");
  expect(html).not.toContain("No clicks yet.");
});

test("C19 stats page shows empty, not found and unavailable states", async () => {
  const empty = { ...analytics, total_clicks: 0, unique_visitors: 0, referrers: [], utm_sources: [], utm_mediums: [], utm_campaigns: [], links: analytics.links.map((link) => ({ ...link, clicks: 0, unique_visitors: 0 })) };
  const none = await loadStats(() => Response.json(empty));
  expect(none.status).toBe(200);
  expect(none.html).toContain("No clicks yet.");
  expect(none.html).toContain("No data yet.");
  expect(await select(none.html, "table")).toHaveLength(1);
  expect(await select(none.html, "tbody tr")).toHaveLength(12);

  const missing = await loadStats(
    () => Response.json({ error: "profile_not_found" }, { status: 404 }),
    () => Response.json({ error: "profile_not_found" }, { status: 404 }),
  );
  expect(missing.status).toBe(404);
  expect((await select(missing.html, "h1"))[0]?.text).toBe("Profile not found");

  const down = await loadStats(() => new Response("secret", { status: 500 }));
  expect(down.status).toBe(503);
  expect((await select(down.html, "h1"))[0]?.text).toBe("This page is unavailable. Try again shortly.");
  expect(down.html).not.toContain("secret");
});
