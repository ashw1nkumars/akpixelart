import { SOIL_Y } from "./stage.js";
import type { Limb, Pad, Tree } from "./tree.js";

/** Height above the soil where the sway reaches its full strength. */
const SWAY_REACH = 50;
const MAX_SWAY = 2.6;

/**
 * Horizontal sway at a given height and loop position (0 to 1). The base stays put, the tips
 * swing furthest and lag a little behind the trunk, and the loop closes exactly.
 */
export function swayOffset(y: number, t: number): number {
  const h = Math.min(1.2, Math.max(0, (SOIL_Y - y) / SWAY_REACH));
  return MAX_SWAY * h ** 1.6 * Math.sin(2 * Math.PI * t - h * 0.9);
}

function swayLimb(limb: Limb, t: number): Limb {
  return { ...limb, points: limb.points.map((p) => ({ x: p.x + swayOffset(p.y, t), y: p.y })) };
}

function swayPad(pad: Pad, t: number): Pad {
  return { ...pad, cx: pad.cx + swayOffset(pad.cy, t) };
}

export function swayTree(tree: Tree, t: number): Pick<Tree, "limbs" | "pads"> {
  return { limbs: tree.limbs.map((l) => swayLimb(l, t)), pads: tree.pads.map((p) => swayPad(p, t)) };
}
