import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  platform: "browser",
  dts: true,
  sourcemap: true,
  target: "es2022",
  // three is the consumer's: the core and its addons subpaths must stay imports, never be bundled.
  deps: { neverBundle: [/^three(\/|$)/] },
});
