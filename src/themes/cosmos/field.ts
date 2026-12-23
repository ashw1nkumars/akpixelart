// The scene as a scalar intensity field I(x, y, t) in [0, 1], in logical pixels, t in [0, 1).
// Everything moves by a whole number of cycles per loop so the animation closes without a seam.
import { hash3 } from "./hash.js";

export const WIDTH = 480;
export const HEIGHT = 300;
export const CENTER_X = 240;
export const CENTER_Y = 150;

const TAU = Math.PI * 2;
export const HOLE_RADIUS = 40;
const HOLE_RING = 7;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const gauss = (d: number, sigma: number): number => Math.exp(-((d / sigma) ** 2));

function lattice(seed: number, ix: number, iy: number): number {
  return hash3(ix, iy, seed) / 4294967296;
}

/** Smooth value noise in [0, 1] on a lattice of the given spacing in pixels. */
export function valueNoise(seed: number, x: number, y: number, spacing: number): number {
  const fx = x / spacing;
  const fy = y / spacing;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smooth(0, 1, fx - ix);
  const ty = smooth(0, 1, fy - iy);
  const top = lattice(seed, ix, iy) * (1 - tx) + lattice(seed, ix + 1, iy) * tx;
  const bottom = lattice(seed, ix, iy + 1) * (1 - tx) + lattice(seed, ix + 1, iy + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/** Roughly how far a point is from a tilted ellipse outline, and which half of it the point is on. */
export function ellipseDistance(px: number, py: number, cx: number, cy: number, a: number, b: number, tilt: number) {
  const dx = px - cx;
  const dy = py - cy;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const x = dx * c + dy * s;
  const y = -dx * s + dy * c;
  const q = (x / a) ** 2 + (y / b) ** 2;
  const g = 2 * Math.hypot(x / (a * a), y / (b * b));
  return { distance: g === 0 ? b : Math.abs(q - 1) / g, angle: Math.atan2(y / b, x / a), front: y > 0, inside: q < 1 };
}

/** The low, uneven field under everything. Raised for the black hole so the hole reads as a cut-out. */
export function background(seed: number, x: number, y: number, t: number, raised: boolean): number {
  const n = 0.6 * valueNoise(seed, x, y, 26) + 0.4 * valueNoise(seed + 1, x, y, 11);
  const drift = 0.012 * Math.sin(TAU * t + 6.3 * lattice(seed + 2, Math.floor(x / 6), Math.floor(y / 8)));
  return raised ? 0.3 + 0.055 * n + drift : 0.1 + 0.12 * n + drift;
}

export interface Sample {
  value: number;
  /** True inside the black hole: the cell stays empty whatever else is drawn there. */
  cut?: boolean;
}

const dust = (x: number, y: number, t: number): number => {
  const dx = (x - CENTER_X) / 32;
  const dy = (y - CENTER_Y) / 22;
  return (0.6 + 0.04 * Math.sin(TAU * t)) * Math.exp(-(dx * dx + dy * dy));
};

const COMET_X = 326;
const COMET_Y = 100;
const COMET_DIR = [-0.9, 0.44] as const;

const comet = (x: number, y: number, t: number): number => {
  const dx = x - COMET_X;
  const dy = y - COMET_Y;
  const s = dx * COMET_DIR[0] + dy * COMET_DIR[1]; // distance along the tail
  const w = -dx * COMET_DIR[1] + dy * COMET_DIR[0]; // distance across it
  const d = Math.hypot(dx, dy);
  let v = d < 15 ? 1 : 0.95 * gauss(d - 15, 11);
  v = Math.max(v, 0.6 * gauss(d, 32));
  if (s > 0) {
    const flow = 0.82 + 0.18 * Math.sin(TAU * (s / 50 - 2 * t));
    v = Math.max(v, 1.05 * Math.exp(-s / 150) * flow * gauss(w, 10 + 0.17 * s));
    v = Math.max(v, 0.45 * Math.exp(-s / 170) * gauss(w, 16 + 0.32 * s));
  }
  return v;
};

const PLANET_R = 62;
const PLANET_RING = { a: 126, b: 30, tilt: -0.3 };
const LIGHT = (() => {
  const v = [-0.7, -0.5, 0.45];
  const n = Math.hypot(...v);
  return v.map((c) => c / n) as [number, number, number];
})();

const planet = (x: number, y: number, t: number): number => {
  const dx = x - CENTER_X;
  const dy = y - CENTER_Y;
  const d = Math.hypot(dx, dy);
  let v = 0;
  const ring = ellipseDistance(x, y, CENTER_X, CENTER_Y, PLANET_RING.a, PLANET_RING.b, PLANET_RING.tilt);
  const onDisc = d <= PLANET_R;
  if (onDisc) {
    const nx = dx / PLANET_R;
    const ny = dy / PLANET_R;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const lit = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const bands = 0.05 * Math.sin(ny * 9 + TAU * t);
    v = 0.6 + 0.4 * lit ** 0.8 + bands * lit;
    // A bright limb on the lit side and a faint rim on the dark one.
    const rim = smooth(PLANET_R - 9, PLANET_R - 2, d);
    const side = clamp01(0.5 + 0.5 * ((dx * LIGHT[0] + dy * LIGHT[1]) / (d * 0.83 + 0.001)));
    v = Math.max(v, rim * (0.8 + 0.2 * side));
  }
  // The ring passes in front of the disc on its lower half and behind it on the upper half.
  if (!onDisc || ring.front) {
    const sweep = 0.78 + 0.22 * Math.sin(3 * ring.angle - TAU * t);
    v = Math.max(v, sweep * gauss(ring.distance, 5.5));
  }
  return v;
};

const STAR_R = 38;
const star = (x: number, y: number, t: number): number => {
  const dx = x - CENTER_X;
  const dy = y - CENTER_Y;
  const d = Math.hypot(dx, dy);
  const pulse = 1 + 0.08 * Math.sin(TAU * t);
  let v = d < STAR_R ? 1 - 0.15 * smooth(STAR_R - 12, STAR_R, d) : 0.72 * Math.exp(-(d - STAR_R) / (17 * pulse));
  // Eight thin rays that turn a quarter turn per loop; every other ray is longer.
  const angle = Math.atan2(dy, dx) - (TAU / 4) * t;
  const sector = TAU / 8;
  const k = Math.round(angle / sector);
  const perp = Math.abs(Math.sin(angle - k * sector)) * d;
  const reach = Math.abs(k) % 2 === 0 ? 190 : 120;
  if (d > STAR_R - 4) v = Math.max(v, 0.85 * gauss(perp, 3.4) * Math.exp(-(d - STAR_R) / (reach / 2.2)));
  return v;
};

const HOLE_DISK = { a: 112, b: 28, tilt: -0.3 };
const hole = (x: number, y: number, t: number): Sample => {
  const d = Math.hypot(x - CENTER_X, y - CENTER_Y);
  if (d < HOLE_RADIUS) return { value: 0, cut: true };
  if (d < HOLE_RADIUS + HOLE_RING) return { value: 1 };
  const disk = ellipseDistance(x, y, CENTER_X, CENTER_Y, HOLE_DISK.a, HOLE_DISK.b, HOLE_DISK.tilt);
  const sweep = 0.8 + 0.2 * Math.sin(2 * disk.angle - TAU * t);
  const v = (disk.front ? 1 : 0.75) * sweep * gauss(disk.distance, 4.5);
  // A faint halo just outside the ring.
  return { value: Math.max(v, 0.62 * Math.exp(-(d - HOLE_RADIUS - HOLE_RING) / 7)) };
};

export const STAGE_COUNT = 5;

/** Intensity of the body alone (0 where there is none) for stage 0 to 4. */
export function bodyField(stage: number, x: number, y: number, t: number): Sample {
  switch (stage) {
    case 0:
      return { value: dust(x, y, t) };
    case 1:
      return { value: comet(x, y, t) };
    case 2:
      return { value: planet(x, y, t) };
    case 3:
      return { value: star(x, y, t) };
    default:
      return hole(x, y, t);
  }
}
