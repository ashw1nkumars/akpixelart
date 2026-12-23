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

/** A way of drawing an activity. A new theme only needs to implement this and be registered. */
export interface Theme {
  name: string;
  description: string;
  render(activity: Activity): Animation;
}
