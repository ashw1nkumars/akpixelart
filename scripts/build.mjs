import { build } from "esbuild";

await build({
  entryPoints: { cli: "src/cli.ts", index: "src/action.ts" },
  outdir: "dist",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "info",
});
