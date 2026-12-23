import { realpathSync } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { DEFAULT_SCALE, generate, MAX_SCALE } from "./generate.js";
import { DEFAULT_THEME, themeNames } from "./themes/index.js";
import { parseThresholds } from "./themes/cosmos/stage.js";
import { ActivityError } from "./github/index.js";

export const VERSION = "0.1.0";

const USAGE = `akpixelart - your GitHub activity as an animated glyph field

Usage:
  akpixelart render --user <login> [--theme <name>] [--out activity.gif] [--scale ${DEFAULT_SCALE}]
  akpixelart render --fixture <file.json> [--theme <name>] [--out activity.gif]
  akpixelart --version
  akpixelart --help

Options:
  --user     GitHub login to draw. Reads the token from GITHUB_TOKEN.
  --fixture  Saved GraphQL response to draw instead of calling the API.
  --theme    Artwork to draw: ${themeNames().join(", ")} (default ${DEFAULT_THEME}).
  --thresholds  Cosmos stage limits as four increasing numbers (default 30,135,600,2700).
  --ink      Glyph color as hex (default #e9e9e9).
  --background  Background color as hex (default #0a0a0c).
  --out      Where to write the GIF (default activity.gif).
  --scale    Whole-number pixel scale, 1 to ${MAX_SCALE} (default ${DEFAULT_SCALE}).
`;

export interface CliIo {
  out: (text: string) => void;
  err: (text: string) => void;
}

export interface CliContext {
  env: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

async function render(args: string[], io: CliIo, ctx: CliContext): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        user: { type: "string" },
        fixture: { type: "string" },
        theme: { type: "string", default: DEFAULT_THEME },
        thresholds: { type: "string" },
        ink: { type: "string" },
        background: { type: "string" },
        out: { type: "string", default: "activity.gif" },
        scale: { type: "string", default: String(DEFAULT_SCALE) },
      },
      allowPositionals: false,
    }));
  } catch (error) {
    io.err(`akpixelart: ${(error as Error).message}\n\n${USAGE}`);
    return 2;
  }
  if (values.user === undefined && values.fixture === undefined) {
    io.err(`akpixelart: pass --user or --fixture\n\n${USAGE}`);
    return 2;
  }
  try {
    const result = await generate({
      user: values.user,
      fixture: values.fixture,
      out: values.out ?? "activity.gif",
      theme: values.theme,
      thresholds: values.thresholds === undefined ? undefined : parseThresholds(values.thresholds),
      ink: values.ink,
      background: values.background,
      scale: Number(values.scale),
      token: ctx.env.GITHUB_TOKEN,
      fetchImpl: ctx.fetchImpl,
    });
    io.out(`wrote ${result.path} for ${result.login} (${result.bytes} bytes)\n`);
    return 0;
  } catch (error) {
    if (error instanceof ActivityError || error instanceof RangeError) {
      io.err(`akpixelart: ${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

// Returns the process exit code instead of exiting, so tests can call it directly.
export async function run(
  argv: string[],
  io: CliIo,
  ctx: CliContext = { env: process.env },
): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "--help" || command === "-h") {
    io.out(USAGE);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    io.out(`${VERSION}\n`);
    return 0;
  }
  if (command === "render") return render(rest, io, ctx);
  io.err(`unknown command: ${command}\n\n${USAGE}`);
  return 2;
}

// Resolve symlinks so the check still passes when run through an npm bin link.
const entry = process.argv[1] === undefined ? undefined : realpathSync(process.argv[1]);
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await run(process.argv.slice(2), {
    out: (t) => process.stdout.write(t),
    err: (t) => process.stderr.write(t),
  });
}
