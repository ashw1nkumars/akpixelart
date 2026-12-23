import { appendFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DEFAULT_SCALE, generate } from "./generate.js";
import { parseThresholds } from "./themes/cosmos/stage.js";

type Env = Record<string, string | undefined>;

/** The runner passes each input as INPUT_<NAME> with the name upper-cased. */
function input(env: Env, name: string): string {
  return (env[`INPUT_${name.toUpperCase()}`] ?? "").trim();
}

export async function runAction(env: Env, log: (line: string) => void, fetchImpl?: typeof fetch): Promise<number> {
  const token = input(env, "token") || env.GITHUB_TOKEN;
  if (token) log(`::add-mask::${token}`);
  const user = input(env, "user") || env.GITHUB_REPOSITORY_OWNER;
  try {
    const result = await generate({
      user,
      out: input(env, "out") || "activity.gif",
      theme: input(env, "theme") || undefined,
      thresholds: input(env, "thresholds") ? parseThresholds(input(env, "thresholds")) : undefined,
      ink: input(env, "ink") || undefined,
      background: input(env, "background") || undefined,
      scale: Number(input(env, "scale") || DEFAULT_SCALE),
      token,
      fetchImpl,
    });
    log(`wrote ${result.path} for ${result.login} (${result.bytes} bytes)`);
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `path=${result.path}\n`);
    return 0;
  } catch (error) {
    log(`::error::${(error as Error).message}`);
    return 1;
  }
}

// Resolve symlinks so the check still passes when run through an npm bin link.
const entry = process.argv[1] === undefined ? undefined : realpathSync(process.argv[1]);
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await runAction(process.env, (line) => console.log(line));
}
