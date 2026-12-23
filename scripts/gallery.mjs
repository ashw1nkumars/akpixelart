// Renders the README gallery from the synthetic fixtures with the built CLI.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

const SHOTS = [
  ["dust", "sparse"],
  ["comet", "comet"],
  ["planet", "planet"],
  ["star", "medium"],
  ["black-hole", "heavy"],
];

rmSync("docs/gallery", { recursive: true, force: true });
mkdirSync("docs/gallery", { recursive: true });
for (const [name, fixture] of SHOTS) {
  execFileSync(
    "node",
    ["dist/cli.js", "render", "--fixture", `fixtures/${fixture}.json`, "--out", `docs/gallery/${name}.gif`, "--scale", "2"],
    { stdio: "inherit" },
  );
}
