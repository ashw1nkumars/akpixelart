import type { Rgb } from "../gif/index.js";
import { Canvas } from "./canvas.js";
import { swayOffset, swayTree } from "./motion.js";
import { buildPalette, LEAF_LIGHT, LEAF_MID, leafColor, MAX_LEAF_GROUPS, C, type Weather } from "./palette.js";
import {
  paintBlossom,
  paintFaller,
  paintLimb,
  paintPad,
  paintSpirit,
  placeBlossoms,
  type Blossom,
  type Faller,
} from "./paint.js";
import { Rng } from "./prng.js";
import { HEIGHT, paintStage, SOIL_Y, WIDTH } from "./stage.js";
import { generateTree, type Pad, type Perch, type Tree } from "./tree.js";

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

export interface Animation {
  width: number;
  height: number;
  palette: Rgb[];
  /** One palette-index image per frame; the last frame leads back into the first. */
  frames: Uint8Array[];
  delayMs: number;
}

export const MAX_SPIRITS = 6;
export const DEFAULT_FRAMES = 36;
const FRAME_DELAY_MS = 100;
const POT_LEFT = 59;
const POT_RIGHT = 101;
const TABLE_SURFACE = 99;

interface Spirit {
  perch: Perch;
  tiltPhase: number;
  blinkAt: number;
}

interface Prepared {
  params: SceneParams;
  background: Canvas;
  tree: Tree;
  /** Pad indices from back to front. */
  padOrder: number[];
  blossoms: Blossom[];
  spirits: Spirit[];
  fallers: Faller[];
}

function makeFallers(rng: Rng, pads: readonly Pad[], growth: number, blossoms: number): Faller[] {
  const out: Faller[] = [];
  const petals = Math.round(blossoms * 8);
  const leaves = 2 + Math.round(growth * 4);
  for (let i = 0; i < petals + leaves; i++) {
    const pad = rng.pick(pads);
    const petal = i < petals;
    const x = pad.cx + rng.range(-0.8, 0.8) * pad.rx;
    const overPot = x > POT_LEFT && x < POT_RIGHT;
    out.push({
      x,
      fromY: pad.cy + pad.ry * 0.5,
      toY: overPot ? SOIL_Y - 1 : TABLE_SURFACE + rng.int(0, 5),
      drift: rng.range(2, 5) * (rng.chance(0.5) ? 1 : -1),
      phase: rng.float(),
      color: petal ? C.PETAL : leafColor(pad.group, rng.chance(0.5) ? LEAF_LIGHT : LEAF_MID),
      petal,
    });
  }
  return out;
}

function prepare(params: SceneParams): Prepared {
  const root = new Rng(`scene:${params.seed}`);
  const background = new Canvas(WIDTH, HEIGHT);
  paintStage(background, root.fork("stage"), params.weather);

  const groups = Math.min(MAX_LEAF_GROUPS, Math.max(1, params.leafColors.length));
  const tree = generateTree({ seed: params.seed, growth: params.growth, leafGroups: groups });
  const padOrder = tree.pads.map((_, i) => i).sort((a, b) => tree.pads[a]!.cy - tree.pads[b]!.cy);
  const count = Math.min(MAX_SPIRITS, Math.max(0, Math.floor(params.spirits)), tree.perches.length);
  const mood = root.fork("spirits");
  return {
    params,
    background,
    tree,
    padOrder,
    blossoms: placeBlossoms(root.fork("blossoms"), tree.pads, params.blossoms),
    spirits: tree.perches.slice(0, count).map((perch) => ({
      perch,
      tiltPhase: mood.float(),
      blinkAt: mood.float(),
    })),
    fallers: makeFallers(root.fork("fall"), tree.pads, params.growth, params.blossoms),
  };
}

function tiltAt(spirit: Spirit, t: number): -1 | 0 | 1 {
  const wave = Math.sin(2 * Math.PI * (t + spirit.tiltPhase));
  return wave > 0.45 ? 1 : wave < -0.45 ? -1 : 0;
}

function drawFrame(p: Prepared, frame: number, frames: number): Canvas {
  const t = frame / frames;
  const canvas = new Canvas(WIDTH, HEIGHT);
  canvas.pixels.set(p.background.pixels);
  const paint = new Rng(`paint:${p.params.seed}`);
  const swayed = swayTree(p.tree, t);

  swayed.limbs.forEach((limb, i) => paintLimb(canvas, paint.fork(`limb:${i}`), limb));
  for (const i of p.padOrder) paintPad(canvas, paint.fork(`pad:${i}`), swayed.pads[i]!);
  for (const b of p.blossoms) paintBlossom(canvas, b, swayOffset(b.swayY, t));
  p.spirits.forEach((s) => {
    const at = { x: s.perch.x + swayOffset(s.perch.swayY, t), y: s.perch.y };
    const blink = frame === Math.floor(s.blinkAt * frames);
    paintSpirit(canvas, at, tiltAt(s, t), blink);
  });
  for (const f of p.fallers) paintFaller(canvas, f, t);
  return canvas;
}

/** A looping animation of the bonsai. */
export function renderAnimation(params: SceneParams, frames = DEFAULT_FRAMES): Animation {
  if (!Number.isInteger(frames) || frames < 1) throw new RangeError("frames must be a positive integer");
  const prepared = prepare(params);
  return {
    width: WIDTH,
    height: HEIGHT,
    palette: buildPalette(params.weather, params.leafColors),
    frames: Array.from({ length: frames }, (_, i) => drawFrame(prepared, i, frames).pixels),
    delayMs: FRAME_DELAY_MS,
  };
}
