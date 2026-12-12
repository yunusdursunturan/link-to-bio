import { afterAll, beforeAll, expect, test } from "bun:test";
import profile from "../../api/tests/fixtures/profile.json";
import fixture from "../../api/tests/fixtures/sample-profile.json";

// Builds the site and runs the real server against a stub API.
const webDir = new URL("..", import.meta.url).pathname;
let respond: () => Response;
const api = Bun.serve({ port: 0, fetch: () => respond() });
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

async function load(handler: () => Response) {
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

  const links = await select(html, "main a");
  const expected = fixture.groups.flatMap<{ url: string }>((group) => group.links);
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
  const prices = await select(html, "main .price");
  expect(prices.map((price) => price.text)).toEqual([
    "$1,350",
    "$350",
    "$350",
    "$350",
  ]);
  expect(await select(html, "main a p")).toHaveLength(4);
});

test("sets the title and meta description and ships no JavaScript", async () => {
  const { html } = await load(() => Response.json(fixture));
  expect((await select(html, "title"))[0]?.text).toBe("Example Person | Links");
  const [meta] = await select(html, 'meta[name="description"]');
  expect(meta?.attrs.content).toBe(fixture.bio);
  expect(await select(html, "script")).toEqual([]);
});

test("does not render a group with no links", async () => {
  const copy = structuredClone(fixture);
  copy.groups[1]!.links = [];
  const { html } = await load(() => Response.json(copy));
  const headings = await select(html, "h2");
  expect(headings.map((heading) => heading.text)).toEqual([
    "Featured",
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
  expect((await select(html, "main p"))[0]?.text).toBe("Yazılımcıyım.");
  expect(await select(html, "section")).toEqual([]);
  expect(await select(html, "main a")).toEqual([]);
});
