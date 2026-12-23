import { bonsai } from "./bonsai/index.js";
import { cosmos } from "./cosmos/index.js";
import type { Theme } from "./theme.js";

export type { Animation, Theme, ThemeOptions } from "./theme.js";

const ALL: readonly Theme[] = [bonsai, cosmos];

export const DEFAULT_THEME = "bonsai";

export function themeNames(): string[] {
  return ALL.map((t) => t.name);
}

export function getTheme(name: string): Theme {
  const theme = ALL.find((t) => t.name === name);
  if (!theme) throw new RangeError(`unknown theme "${name}", choose one of: ${themeNames().join(", ")}`);
  return theme;
}
