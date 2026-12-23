import type { Rgb } from "../gif/index.js";
import type { Activity } from "../github/index.js";

/** A looping animation as palette-index frames, before any scaling. */
export interface Animation {
  width: number;
  height: number;
  palette: Rgb[];
  /** One image per frame; the last frame leads back into the first. */
  frames: Uint8Array[];
  delayMs: number;
}

/** Settings a theme may read; themes ignore the ones that do not apply to them. */
export interface ThemeOptions {
  /** Contributions at which the cosmos body moves to its next stage. */
  thresholds?: readonly number[];
  /** Ink color of the glyphs. */
  ink?: Rgb;
  /** Background color. */
  background?: Rgb;
}

/** A way of drawing an activity. A new theme only needs to implement this and be registered. */
export interface Theme {
  name: string;
  description: string;
  render(activity: Activity, options?: ThemeOptions): Animation;
}
