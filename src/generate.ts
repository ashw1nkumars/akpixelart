import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { scalePixels } from "./art/canvas.js";
import { parseHexColor } from "./art/color.js";
import { encodeGif, type Rgb } from "./gif/index.js";
import { ActivityError, fetchActivity, parseActivity, type Activity } from "./github/index.js";
import { DEFAULT_THEME, getTheme, type ThemeOptions } from "./themes/index.js";

export const DEFAULT_SCALE = 2;
export const MAX_SCALE = 4;

export interface GenerateOptions {
  /** GitHub login to draw. Optional when a fixture is given. */
  user?: string;
  /** Saved GraphQL response to read instead of calling the API. */
  fixture?: string;
  out: string;
  scale?: number;
  /** Name of the theme to draw with. */
  theme?: string;
  /** Stage thresholds for the cosmos theme. */
  thresholds?: readonly number[];
  /** Glyph color as hex, default #e9e9e9. */
  ink?: string;
  /** Background color as hex, default #0a0a0c. */
  background?: string;
  token?: string;
  fetchImpl?: typeof fetch;
}

export interface Generated {
  path: string;
  bytes: number;
  login: string;
}

/** Reads a hex color option, with a clear error when it is not one. */
export function parseColorOption(name: string, text: string | undefined): Rgb | undefined {
  if (text === undefined || text === "") return undefined;
  const rgb = parseHexColor(text);
  if (rgb === null) throw new ActivityError(`${name} must be a hex color such as #e9e9e9`);
  return rgb;
}

export function renderGif(
  activity: Activity,
  scale: number,
  themeName = DEFAULT_THEME,
  options: ThemeOptions = {},
): Uint8Array {
  const animation = getTheme(themeName).render(activity, options);
  return encodeGif({
    width: animation.width * scale,
    height: animation.height * scale,
    palette: animation.palette,
    frames: animation.frames.map((pixels) => ({
      pixels: scalePixels(pixels, animation.width, animation.height, scale),
      delayMs: animation.delayMs,
    })),
  });
}

async function loadActivity(options: GenerateOptions): Promise<Activity> {
  if (options.fixture !== undefined) {
    let body: unknown;
    try {
      body = JSON.parse(readFileSync(options.fixture, "utf8"));
    } catch (error) {
      throw new ActivityError(`cannot read fixture ${options.fixture}: ${(error as Error).message}`);
    }
    return parseActivity(body);
  }
  if (!options.user) throw new ActivityError("a user is required unless a fixture is given");
  return fetchActivity(options.user, { token: options.token, fetchImpl: options.fetchImpl });
}

/** The whole pipeline shared by the CLI and the Action: activity in, GIF file out. */
export async function generate(options: GenerateOptions): Promise<Generated> {
  const scale = options.scale ?? DEFAULT_SCALE;
  if (!Number.isInteger(scale) || scale < 1 || scale > MAX_SCALE) {
    throw new ActivityError(`scale must be a whole number from 1 to ${MAX_SCALE}`);
  }
  const theme = getTheme(options.theme ?? DEFAULT_THEME).name;
  const activity = await loadActivity(options);
  const gif = renderGif(activity, scale, theme, {
    thresholds: options.thresholds,
    ink: parseColorOption("ink", options.ink),
    background: parseColorOption("background", options.background),
  });
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, gif);
  return { path: options.out, bytes: gif.length, login: activity.login };
}
