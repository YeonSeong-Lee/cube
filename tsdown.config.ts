import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: "esm",
  platform: "browser",
  dts: true,
  clean: true,
  sourcemap: true,
  // three is the consumer's: the core and its addons subpaths must stay imports, never be bundled.
  target: "es2022",
  deps: { neverBundle: [/^three(\/|$)/] },
});
