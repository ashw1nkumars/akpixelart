import { CENTER_X, SOIL_Y, WIDTH } from "./stage.js";
import { MAX_LEAF_GROUPS } from "./palette.js";
import { Rng } from "../../art/prng.js";

export interface Pt {
  x: number;
  y: number;
}

/** A tapering curved stick: the trunk or a branch. */
export interface Limb {
  points: Pt[];
  startRadius: number;
  endRadius: number;
}

/** A flat cloud of foliage, the unit a bonsai is styled in. */
export interface Pad {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  group: number;
}

/** A seat for a spirit. `swayY` is the height whose sway the seat follows. */
export interface Perch extends Pt {
  swayY: number;
}

export interface Tree {
  limbs: Limb[];
  pads: Pad[];
  /** Places where a spirit can sit, best first. */
  perches: Perch[];
}

export interface TreeParams {
  seed: string;
  /** 0 is a seedling, 1 is a fully grown tree. */
  growth: number;
  leafGroups: number;
}

const MIN_PERCH_GAP = 14;
const TABLE_SEAT_Y = 101;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rad = (deg: number) => (deg * Math.PI) / 180;

function trunkLimb(rng: Rng, g: number): Limb {
  const height = lerp(13, 46, g);
  const steps = Math.max(4, Math.ceil(height / 3));
  const amp = lerp(2, 7, g) * rng.range(0.7, 1.2);
  const phase = rng.range(0, Math.PI * 2);
  const slant = rng.range(-6, 6) * g;
  const points: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // The sine is zeroed at the base so the trunk always leaves the soil upright.
    const sway = amp * (Math.sin(t * Math.PI * 1.6 + phase) - Math.sin(phase)) * t;
    points.push({ x: CENTER_X + sway + slant * t, y: SOIL_Y - t * height });
  }
  return { points, startRadius: lerp(1.6, 5, g), endRadius: lerp(0.9, 1.5, g) };
}

function branchLimb(rng: Rng, from: Pt, side: number, length: number, rise: number): Limb {
  const steps = 6;
  const points: Pt[] = [from];
  let { x, y } = from;
  for (let i = 1; i <= steps; i++) {
    // Starts almost flat and lifts toward the tip, the usual bonsai branch line.
    const angle = rad(rise + (i / steps - 0.5) * 30);
    x += side * Math.cos(angle) * (length / steps);
    y -= Math.sin(angle) * (length / steps);
    points.push({ x, y });
  }
  return { points, startRadius: Math.max(1, length / 14), endRadius: 0.6 };
}

function pointAlong(limb: Limb, t: number): Pt {
  const f = t * (limb.points.length - 1);
  const i = Math.min(limb.points.length - 2, Math.floor(f));
  const a = limb.points[i]!;
  const b = limb.points[i + 1]!;
  return { x: lerp(a.x, b.x, f - i), y: lerp(a.y, b.y, f - i) };
}

const clampPad = (pad: Pad): Pad => ({
  ...pad,
  cx: Math.min(WIDTH - 6 - pad.rx, Math.max(6 + pad.rx, pad.cx)),
  cy: Math.max(8 + pad.ry, pad.cy),
});

/** Builds the structure of the tree. Pure geometry; drawing happens elsewhere. */
export function generateTree(params: TreeParams): Tree {
  const g = Math.min(1, Math.max(0, params.growth));
  const root = new Rng(`tree:${params.seed}`);
  const shape = root.fork("shape");
  const style = root.fork("style");

  const trunk = trunkLimb(shape, g);
  const limbs: Limb[] = [trunk];
  const pads: Pad[] = [];
  const groups = Math.max(1, Math.min(MAX_LEAF_GROUPS, params.leafGroups));
  const nextGroup = (first: boolean): number => {
    if (first || groups === 1) return 0;
    const roll = style.float();
    return roll < 0.5 ? 0 : roll < 0.8 ? Math.min(1, groups - 1) : groups - 1;
  };

  const top = trunk.points[trunk.points.length - 1]!;
  const crownRx = lerp(7, 19, g) * style.range(0.9, 1.1);
  pads.push(clampPad({ cx: top.x, cy: top.y - 3, rx: crownRx, ry: crownRx * 0.55, group: nextGroup(true) }));

  const branches = Math.round(lerp(0, 6, Math.min(1, g * 1.15)));
  const firstSide = shape.chance(0.5) ? 1 : -1;
  for (let i = 0; i < branches; i++) {
    const side = i % 2 === 0 ? firstSide : -firstSide;
    const t = lerp(0.3, 0.82, (i + shape.range(0.2, 0.8)) / branches);
    const anchor = pointAlong(trunk, t);
    const length = lerp(8, 24, g) * (1.2 - 0.55 * t) * shape.range(0.85, 1.15);
    const limb = branchLimb(shape, anchor, side, length, shape.range(24, 42));
    limbs.push(limb);
    const tip = limb.points[limb.points.length - 1]!;
    const rx = lerp(5.5, 14, g) * (1.1 - 0.35 * t) * style.range(0.85, 1.15);
    pads.push(clampPad({ cx: tip.x, cy: tip.y - 2, rx, ry: rx * style.range(0.5, 0.62), group: nextGroup(false) }));

    if (g > 0.4 && style.chance(0.65)) {
      const from = pointAlong(limb, 0.55);
      const twig = branchLimb(shape, from, side, length * 0.45, shape.range(45, 65));
      limbs.push(twig);
      const end = twig.points[twig.points.length - 1]!;
      const trx = rx * 0.6;
      pads.push(clampPad({ cx: end.x, cy: end.y - 2, rx: trx, ry: trx * 0.55, group: nextGroup(false) }));
    }
  }

  const perchRng = root.fork("perches");
  const order = perchRng.shuffle(pads);
  const candidates: Perch[] = [
    ...order.map((pad) => ({ x: pad.cx + perchRng.range(-0.3, 0.3) * pad.rx, y: pad.cy - pad.ry * 0.45, swayY: pad.cy })),
    ...order.map((pad) => ({ x: pad.cx - 0.7 * pad.rx, y: pad.cy + pad.ry * 0.1, swayY: pad.cy })),
  ];
  // Spread spirits out first; crowded spots are only used once the good ones run out.
  const spaced: Perch[] = [];
  const crowded: Perch[] = [];
  for (const spot of candidates) {
    const far = spaced.every((p) => Math.hypot(p.x - spot.x, p.y - spot.y) >= MIN_PERCH_GAP);
    (far ? spaced : crowded).push(spot);
  }
  // The table beside the pot is a fallback seat for spirits that do not fit in the tree.
  const table: Perch[] = [
    { x: CENTER_X - 34, y: TABLE_SEAT_Y, swayY: SOIL_Y },
    { x: CENTER_X + 34, y: TABLE_SEAT_Y, swayY: SOIL_Y },
  ];
  const perches = [...spaced, ...table, ...crowded];
  return { limbs, pads, perches };
}
