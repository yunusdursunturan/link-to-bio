import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import profile from "../../api/tests/fixtures/profile.json";
import fixture from "../../api/tests/fixtures/sample-profile.json";
import analytics from "../../api/tests/fixtures/analytics.json";
import { getAnalytics, getProfile } from "../src/lib/api";
import { formatPrice } from "../src/lib/price";

let respond: (request: Request) => Response;
const api = Bun.serve({ port: 0, fetch: (request) => respond(request) });

beforeEach(() => {
  process.env.API_URL = api.url.href;
});
afterAll(() => {
  delete process.env.API_URL;
  return api.stop(true);
});

describe("getProfile", () => {
  test("W1 parses the API fixture without losing a field", async () => {
    respond = () => Response.json(fixture);
    expect<unknown>(await getProfile("yunus-turan")).toEqual({
      state: "ok",
      profile: fixture,
    });
  });

  test("W1 parses the real profile, which has no groups yet", async () => {
    respond = () => Response.json(profile);
    expect<unknown>(await getProfile("yunus-turan")).toEqual({
      state: "ok",
      profile,
    });
  });

  test("encodes the username into one path segment", async () => {
    let path = "";
    respond = (request) => {
      path = new URL(request.url).pathname;
      return Response.json({}, { status: 404 });
    };
    await getProfile("a/b?c");
    expect(path).toBe("/api/profiles/a%2Fb%3Fc");
  });

  test("W2 maps 404 to not_found", async () => {
    respond = () =>
      Response.json({ error: "profile_not_found" }, { status: 404 });
    expect(await getProfile("nobody")).toEqual({ state: "not_found" });
  });

  const withUrl = (url: string) => {
    const copy = structuredClone(fixture);
    copy.groups[0]!.links[0]!.url = url;
    return copy;
  };

  test.each<[string, () => Response]>([
    ["500", () => new Response("boom", { status: 500 })],
    ["503", () => new Response("boom", { status: 503 })],
    ["malformed JSON", () => new Response("{")],
    ["the wrong shape", () => Response.json({ username: "x" })],
    ["a script URL", () => Response.json(withUrl("javascript:alert(1)"))],
  ])("W2 maps %s to unavailable", async (_name, handler) => {
    respond = handler;
    expect((await getProfile("yunus-turan")).state).toBe("unavailable");
  });

  test("W2 maps a network failure to unavailable", async () => {
    const closed = Bun.serve({ port: 0, fetch: () => new Response() });
    process.env.API_URL = closed.url.href;
    await closed.stop(true);
    expect((await getProfile("yunus-turan")).state).toBe("unavailable");
  });
});

test("W3 formats prices", () => {
  expect(formatPrice(350)).toBe("$350");
  expect(formatPrice(1350)).toBe("$1,350");
  expect(formatPrice(null)).toBeNull();
});

describe("getAnalytics", () => {
  test("C16 parses the API fixture without losing a field", async () => {
    respond = () => Response.json(analytics);
    expect<unknown>(await getAnalytics("example")).toEqual({ state: "ok", analytics });
  });

  test("C16 maps 404 to not_found", async () => {
    respond = () => Response.json({ error: "profile_not_found" }, { status: 404 });
    expect<unknown>(await getAnalytics("nobody")).toEqual({ state: "not_found" });
  });

  test("C16 maps failures to unavailable", async () => {
    const bad: (() => Response)[] = [
      () => new Response("boom", { status: 500 }),
      () => new Response("{not json"),
      () => Response.json({ username: "example" }),
    ];
    for (const handler of bad) {
      respond = handler;
      expect((await getAnalytics("example")).state).toBe("unavailable");
    }
    process.env.API_URL = "http://127.0.0.1:1";
    expect((await getAnalytics("example")).state).toBe("unavailable");
  });

  test("C16 encodes the username as a query value", async () => {
    let query = "";
    respond = (request) => {
      query = new URL(request.url).search;
      return Response.json({}, { status: 404 });
    };
    await getAnalytics("a&b");
    expect(query).toBe("?username=a%26b");
    expect(new URLSearchParams(query).get("username")).toBe("a&b");
  });
});
