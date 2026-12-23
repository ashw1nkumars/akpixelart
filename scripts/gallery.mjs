// Renders the README gallery from the synthetic fixtures with the built CLI.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

const SHOTS = [
  ["dust", "sparse", "cosmos"],
  ["comet", "comet", "cosmos"],
  ["planet", "planet", "cosmos"],
  ["star", "medium", "cosmos"],
  ["black-hole", "heavy", "cosmos"],
  ["bonsai", "heavy", "bonsai"],
];

rmSync("docs/gallery", { recursive: true, force: true });
mkdirSync("docs/gallery", { recursive: true });
for (const [name, fixture, theme] of SHOTS) {
  execFileSync(
    "node",
    ["dist/cli.js", "render", "--fixture", `fixtures/${fixture}.json`, "--theme", theme, "--out", `docs/gallery/${name}.gif`, "--scale", "2"],
    { stdio: "inherit" },
  );
}
