import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The demo imports the built package, not the source, so it exercises what would be published.
// `pnpm build:demo` writes both pages to site/ with relative URLs, so it can be served from any path (GitHub Pages
// serves it under /cube/).
export default defineConfig({
  base: "./",
  resolve: { alias: { "screen-cube": here("../dist/index.js") } },
  server: { host: "127.0.0.1", port: 5188, strictPort: true },
  build: {
    outDir: here("../site"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 700, // three.js
    rollupOptions: { input: { index: here("index.html"), playground: here("playground/index.html") } },
  },
});
