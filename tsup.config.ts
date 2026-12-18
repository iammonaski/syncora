import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["server.ts"],
  format: ["cjs"],
  target: "node22",
  platform: "node",
  outDir: "dist",
  clean: true,
  sourcemap: true,
});
