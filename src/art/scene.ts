import type { Rgb } from "../gif/index.js";
import { Canvas } from "./canvas.js";
import { buildPalette, MAX_LEAF_GROUPS, type Weather } from "./palette.js";
import { paintBlossoms, paintLimb, paintPad, paintSpirit } from "./paint.js";
import { Rng } from "./prng.js";
import { HEIGHT, paintStage, WIDTH } from "./stage.js";
import { generateTree } from "./tree.js";

export interface SceneParams {
  /** Usually the GitHub login: the same seed always grows the same tree. */
  seed: string;
  /** 0 to 1: how grown the tree is. */
  growth: number;
  /** Up to three leaf base colors, most used language first. */
  leafColors: readonly Rgb[];
  /** 0 to 1: how heavily the tree is in bloom. */
  blossoms: number;
  /** How many spirits sit in the tree. */
  spirits: number;
  weather: Weather;
}

export interface Scene {
  canvas: Canvas;
  palette: Rgb[];
}

export const MAX_SPIRITS = 6;

/** Draws one still frame of the bonsai. */
export function renderScene(params: SceneParams): Scene {
  const canvas = new Canvas(WIDTH, HEIGHT);
  const root = new Rng(`scene:${params.seed}`);
  paintStage(canvas, root.fork("stage"), params.weather);

  const groups = Math.min(MAX_LEAF_GROUPS, Math.max(1, params.leafColors.length));
  const tree = generateTree({ seed: params.seed, growth: params.growth, leafGroups: groups });
  const paint = root.fork("paint");
  for (const limb of tree.limbs) paintLimb(canvas, paint.fork("limb"), limb);
  for (const pad of [...tree.pads].sort((a, b) => a.cy - b.cy)) paintPad(canvas, paint.fork("pad"), pad);
  paintBlossoms(canvas, root.fork("blossoms"), tree.pads, params.blossoms);
  const spirits = Math.min(MAX_SPIRITS, Math.max(0, Math.floor(params.spirits)), tree.perches.length);
  for (const perch of tree.perches.slice(0, spirits)) paintSpirit(canvas, perch, 0);

  return { canvas, palette: buildPalette(params.weather, params.leafColors) };
}
