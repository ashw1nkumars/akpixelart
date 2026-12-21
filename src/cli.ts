import { pathToFileURL } from "node:url";

export const VERSION = "0.1.0";

const USAGE = `akpixelart - your GitHub activity as a pixel-art bonsai

Usage:
  akpixelart render --user <login> --out activity.gif [--fixture file.json] [--scale N]
  akpixelart --version
  akpixelart --help
`;

export interface CliIo {
  out: (text: string) => void;
  err: (text: string) => void;
}

// Returns the process exit code instead of exiting, so tests can call it directly.
export async function run(argv: string[], io: CliIo): Promise<number> {
  const [command] = argv;
  if (command === undefined || command === "--help" || command === "-h") {
    io.out(USAGE);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    io.out(`${VERSION}\n`);
    return 0;
  }
  io.err(`unknown command: ${command}\n\n${USAGE}`);
  return 2;
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  const code = await run(process.argv.slice(2), {
    out: (t) => process.stdout.write(t),
    err: (t) => process.stderr.write(t),
  });
  process.exitCode = code;
}
