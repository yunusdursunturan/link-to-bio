import { expect, test } from "bun:test";
import { isAllowedEmbed } from "../src/lib/embed";

test("C7 allowlist accepts official embed URLs", () => {
  for (const url of [
    "https://www.youtube.com/embed/abc123",
    "https://www.youtube-nocookie.com/embed/abc123",
    "https://example.substack.com/embed",
    "https://calendly.com/example/30min",
  ]) {
    expect({ url, ok: isAllowedEmbed(url) }).toEqual({ url, ok: true });
  }
});

test("C7 allowlist rejects everything else", () => {
  for (const url of [
    "http://www.youtube.com/embed/abc123",
    "https://www.youtube.com/watch?v=abc123",
    "https://www.youtube.com/embed/",
    "https://evil.example/embed",
    "https://youtube.com.evil.example/embed/x",
    "https://substack.com/embed",
    "https://example.substack.com/p/post",
    "https://calendly.com/",
    "https://x:1.substack.com/embed",
    "https://a b.substack.com/embed",
    "javascript:alert(1)",
    "mailto:a@example.com",
  ]) {
    expect({ url, ok: isAllowedEmbed(url) }).toEqual({ url, ok: false });
  }
});
