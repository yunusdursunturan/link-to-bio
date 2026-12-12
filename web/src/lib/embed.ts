// Mirrors `is_allowed_embed` in api/src/profile.rs. Keep the two in step.
export type EmbedProvider = "youtube" | "substack" | "calendly";

const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export function embedProvider(url: string): EmbedProvider | null {
  if (!url.startsWith("https://")) return null;
  const rest = url.slice("https://".length);
  if (/[?#@\\]/.test(rest)) return null;
  const slash = rest.indexOf("/");
  const host = slash === -1 ? rest : rest.slice(0, slash);
  const path = slash === -1 ? "" : rest.slice(slash);
  if (host === "www.youtube.com" || host === "www.youtube-nocookie.com") {
    return path.startsWith("/embed/") && path.length > "/embed/".length
      ? "youtube"
      : null;
  }
  if (host === "calendly.com") return path.length > 1 ? "calendly" : null;
  if (host.endsWith(".substack.com") && path === "/embed") {
    const name = host.slice(0, -".substack.com".length);
    if (LABEL.test(name)) return "substack";
  }
  return null;
}

export function isAllowedEmbed(url: string): boolean {
  return embedProvider(url) !== null;
}
