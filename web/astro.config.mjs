import node from "@astrojs/node";
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  server: { host: "127.0.0.1", port: 8082 },
  output: "server",
  adapter: node({ mode: "standalone" }),
  // Only the weights the page uses. Files are self-hosted at build time.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: "Inter",
      cssVariable: "--font-sans",
      weights: [400, 500, 700],
      styles: ["normal"],
      fallbacks: ["system-ui", "sans-serif"],
    },
    {
      provider: fontProviders.fontsource(),
      name: "JetBrains Mono",
      cssVariable: "--font-mono",
      weights: [500],
      styles: ["normal"],
      fallbacks: ["ui-monospace", "monospace"],
    },
  ],
});
