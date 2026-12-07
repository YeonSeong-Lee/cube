import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The demo imports the built package, not the source, so it exercises what would be published.
export default defineConfig({
  resolve: { alias: { "screen-cube": fileURLToPath(new URL("../dist/index.js", import.meta.url)) } },
  server: { host: "127.0.0.1", port: 5188, strictPort: true },
});
