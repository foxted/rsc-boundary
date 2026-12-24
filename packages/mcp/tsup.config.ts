import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "es2022",
  dts: true,
  sourcemap: true,
  splitting: false,
  clean: true,
  treeshake: true,
  banner: {
    js: "#!/usr/bin/env node",
  },
  external: ["@rsc-boundary/analyzer", "zod", /@modelcontextprotocol\/sdk/],
});
