// Mirrors `is_allowed_embed` in api/src/profile.rs. Keep the two in step.
export function isAllowedEmbed(url: string): boolean {
  if (!url.startsWith("https://")) return false;
  const rest = url.slice("https://".length);
  if (/[?#@\\]/.test(rest)) return false;
  const slash = rest.indexOf("/");
  const host = slash === -1 ? rest : rest.slice(0, slash);
  const path = slash === -1 ? "" : rest.slice(slash);
  if (host === "www.youtube.com" || host === "www.youtube-nocookie.com") {
    return path.startsWith("/embed/") && path.length > "/embed/".length;
  }
  if (host === "calendly.com") return path.length > 1;
  const name = host.endsWith(".substack.com")
    ? host.slice(0, -".substack.com".length)
    : "";
  return path === "/embed" && name !== "" && !name.includes(".");
}
