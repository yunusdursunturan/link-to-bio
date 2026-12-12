import { z } from "astro/zod";

const linkSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  price_usd: z.number().int().nonnegative().nullable(),
  url: z.url({ protocol: /^(https?|mailto)$/ }),
});

// Any consumer of embed URLs must filter them through `isAllowedEmbed`.
// Embed URLs are checked by the allowlist at render time, so one bad embed
// skips itself instead of failing the whole page.
const embedLinkSchema = linkSchema.extend({ url: z.string() });

const groupSchema = z.discriminatedUnion("layout", [
  z.object({
    id: z.string(),
    title: z.string(),
    layout: z.literal("embed"),
    links: z.array(embedLinkSchema),
  }),
  z.object({
    id: z.string(),
    title: z.string(),
    layout: z.enum(["featured", "cards", "pills"]),
    links: z.array(linkSchema),
  }),
]);

const profileSchema = z.object({
  username: z.string(),
  name: z.string(),
  bio: z.string(),
  groups: z.array(groupSchema),
});

export type Link = z.infer<typeof linkSchema>;
export type Group = z.infer<typeof groupSchema>;
export type Profile = z.infer<typeof profileSchema>;

export type ProfileResult =
  | { state: "ok"; profile: Profile }
  | { state: "not_found" }
  | { state: "unavailable"; cause: unknown };

const countSchema = z.object({
  value: z.string().nullable(),
  clicks: z.number().int().nonnegative(),
});

const analyticsSchema = z.object({
  username: z.string(),
  total_clicks: z.number().int().nonnegative(),
  unique_visitors: z.number().int().nonnegative(),
  links: z.array(
    z.object({
      link_id: z.string(),
      title: z.string(),
      clicks: z.number().int().nonnegative(),
      unique_visitors: z.number().int().nonnegative(),
    }),
  ),
  referrers: z.array(countSchema),
  utm_sources: z.array(countSchema),
  utm_mediums: z.array(countSchema),
  utm_campaigns: z.array(countSchema),
});

export type Analytics = z.infer<typeof analyticsSchema>;

export type AnalyticsResult =
  | { state: "ok"; analytics: Analytics }
  | { state: "not_found" }
  | { state: "unavailable"; cause: unknown };

const TIMEOUT_MS = 5000;

function apiBase(): string {
  return process.env.API_URL ?? "http://127.0.0.1:8083";
}

/** Where the browser beacons clicks to. */
export function clickEndpoint(): string {
  return new URL("/api/click", apiBase()).href;
}

export async function getProfile(username: string): Promise<ProfileResult> {
  try {
    const response = await fetch(
      new URL(`/api/profiles/${encodeURIComponent(username)}`, apiBase()),
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    if (response.status === 404) return { state: "not_found" };
    if (!response.ok) throw new Error(`API returned ${response.status}`);
    return { state: "ok", profile: profileSchema.parse(await response.json()) };
  } catch (cause) {
    return { state: "unavailable", cause };
  }
}

export async function getAnalytics(username: string): Promise<AnalyticsResult> {
  try {
    const url = new URL("/api/analytics", apiBase());
    url.searchParams.set("username", username);
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status === 404) return { state: "not_found" };
    if (!response.ok) throw new Error(`API returned ${response.status}`);
    return { state: "ok", analytics: analyticsSchema.parse(await response.json()) };
  } catch (cause) {
    return { state: "unavailable", cause };
  }
}
