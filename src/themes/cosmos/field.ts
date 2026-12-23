// The scene as one intensity value per cell, in [0, 1], for a time t in [0, 1).
// Bodies are drawn as layers: a layer clears a one-cell empty moat around itself, then paints its
// cells, so every shape has a hard edge and stands off from the field around it. Everything moves
// by a whole number of cycles per loop so the animation closes without a seam.
import { hash3 } from "./hash.js";

export const WIDTH = 480;
export const HEIGHT = 300;
export const CENTER_X = 240;
export const CENTER_Y = 150;
export const CELL_W = 6;
export const CELL_H = 8;
export const COLS = 80;
export const ROWS = 37;

const TAU = Math.PI * 2;
export const HOLE_RADIUS = 40;
const HOLE_RING = 7;
/** Half the thickness of a one-cell band, in pixels, as measured by `ellipseDistance`. */
const BAND = 3.6;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Center of a cell in logical pixels. */
export const cellX = (c: number): number => c * CELL_W + 2.5;
export const cellY = (r: number): number => r * CELL_H + 3.5;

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
  return { distance: g === 0 ? b : Math.abs(q - 1) / g, angle: Math.atan2(y / b, x / a), front: y > 0 };
}

/** One even dim bucket of texture. Raised for the black hole so the hole reads as a cut-out. */
export function background(seed: number, x: number, y: number, raised: boolean): number {
  const n = valueNoise(seed, x, y, 30);
  return raised ? 0.3 + 0.05 * n : 0.1 + 0.04 * n;
}

export const FREE = 0;
export const BODY = 1;
export const EMPTY = 2;

export class CellGrid {
  readonly values = new Float32Array(COLS * ROWS);
  /** FREE, BODY (painted by a layer) or EMPTY (a moat or the hole). */
  readonly state = new Uint8Array(COLS * ROWS);

  /**
   * Paints the cells `shape` returns a value for. A cell outside the shape but next to it is
   * emptied first, unless `keep` marks it. `moat: false` paints without the empty border.
   */
  layer(shape: (x: number, y: number) => number | null, options: { moat?: boolean; keep?: Uint8Array } = {}): Uint8Array {
    const painted = new Float32Array(COLS * ROWS).fill(Number.NaN);
    const members = new Uint8Array(COLS * ROWS);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = shape(cellX(c), cellY(r));
        if (v !== null) {
          painted[r * COLS + c] = v;
          members[r * COLS + c] = 1;
        }
      }
    }
    if (options.moat !== false) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (!members[r * COLS + c]) continue;
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              const rr = r + dr;
              const cc = c + dc;
              if (rr < 0 || cc < 0 || rr >= ROWS || cc >= COLS) continue;
              const i = rr * COLS + cc;
              if (members[i] || options.keep?.[i]) continue;
              this.values[i] = 0;
              this.state[i] = EMPTY;
            }
          }
        }
      }
    }
    for (let i = 0; i < members.length; i++) {
      if (!members[i]) continue;
      this.values[i] = painted[i]!;
      this.state[i] = BODY;
    }
    return members;
  }
}

const band = (x: number, y: number, a: number, b: number, tilt: number) => ellipseDistance(x, y, CENTER_X, CENTER_Y, a, b, tilt);
/** True where a brighter dash running around a band is. */
const flash = (angle: number, turns: number, t: number): boolean => Math.sin(turns * angle - TAU * t) > 0.3;

function dust(grid: CellGrid, t: number): void {
  grid.layer(
    (x, y) => {
      const dx = (x - CENTER_X) / 26;
      const dy = (y - CENTER_Y) / 18;
      const v = (0.6 + 0.04 * Math.sin(TAU * t)) * Math.exp(-(dx * dx + dy * dy));
      return v > 0.25 ? v : null;
    },
    { moat: false },
  );
}

const COMET_X = 332;
// On a cell row, so the streaks are straight lines of cells two rows apart.
const COMET_Y = cellY(13);
const COMET_DIR = [-1, 0] as const;
const STREAKS = [
  { offset: 0, length: 200, value: 1 },
  { offset: -17, length: 150, value: 0.86 },
  { offset: 17, length: 150, value: 0.86 },
] as const;
const DASH = 40;

function comet(grid: CellGrid, t: number): void {
  grid.layer((x, y) => {
    const dx = x - COMET_X;
    const dy = y - COMET_Y;
    const s = dx * COMET_DIR[0] + dy * COMET_DIR[1];
    const w = -dx * COMET_DIR[1] + dy * COMET_DIR[0];
    if (s < 26) return null;
    for (const streak of STREAKS) {
      if (Math.abs(w - streak.offset) > 4.4 || s > streak.length) continue;
      // Solid near the head, then dashes that thin out and slide away from the nucleus.
      const share = s / streak.length;
      const phase = (((s - DASH * t) % DASH) + DASH) % DASH;
      if (share > 0.35 && phase / DASH > 1.1 - share * 0.5) continue;
      return streak.value;
    }
    return null;
  });
  grid.layer((x, y) => (Math.hypot(x - COMET_X, y - COMET_Y) < 17 ? 1 : null));
}

const PLANET_R = 60;
const PLANET_RING = { a: 114, b: 22, tilt: -0.22 };
// The light comes from the upper left; the terminator is the straight line across the disc.
const LIGHT = [-0.76, -0.65] as const;

function planet(grid: CellGrid, t: number): void {
  const { a, b, tilt } = PLANET_RING;
  const ringValue = (x: number, y: number, front: boolean | null): number | null => {
    const e = band(x, y, a, b, tilt);
    if (e.distance > BAND || (front !== null && e.front !== front)) return null;
    return flash(e.angle, 3, t) ? 1 : 0.86;
  };
  const all = grid.layer((x, y) => ringValue(x, y, null));
  grid.layer((x, y) => {
    const dx = x - CENTER_X;
    const dy = y - CENTER_Y;
    if (Math.hypot(dx, dy) >= PLANET_R) return null;
    return dx * LIGHT[0] + dy * LIGHT[1] > 0 ? 1 : 0.71;
  });
  grid.layer((x, y) => ringValue(x, y, true), { keep: all });
}

const STAR_R = 36;
const RAY_LENGTH = [96, 74] as const;

function star(grid: CellGrid, t: number): void {
  grid.layer((x, y) => {
    const dx = x - CENTER_X;
    const dy = y - CENTER_Y;
    const d = Math.hypot(dx, dy);
    if (d <= STAR_R) return null;
    const sector = TAU / 8;
    const k = Math.round(Math.atan2(dy, dx) / sector);
    const perp = Math.abs(Math.sin(Math.atan2(dy, dx) - k * sector)) * d;
    const diagonal = Math.abs(k) % 2;
    if (perp > (diagonal ? 4.9 : 3.9) || d > RAY_LENGTH[diagonal]!) return null;
    return Math.sin(TAU * (d / 36 - t)) > 0.35 ? 1 : 0.86;
  });
  grid.layer((x, y) => (Math.hypot(x - CENTER_X, y - CENTER_Y) < STAR_R ? 1 : null));
}

const HOLE_DISK = { a: 112, b: 28, tilt: -0.3 };

function blackHole(grid: CellGrid, t: number): void {
  grid.layer((x, y) => {
    const e = band(x, y, HOLE_DISK.a, HOLE_DISK.b, HOLE_DISK.tilt);
    if (e.distance > BAND) return null;
    return flash(e.angle, 2, t) ? 1 : e.front ? 0.86 : 0.8;
  });
  grid.layer((x, y) => {
    const d = Math.hypot(x - CENTER_X, y - CENTER_Y);
    return d >= HOLE_RADIUS && d < HOLE_RADIUS + HOLE_RING ? 1 : null;
  });
  // The hole itself: empty, pure background, with a sharp edge.
  grid.layer((x, y) => (Math.hypot(x - CENTER_X, y - CENTER_Y) < HOLE_RADIUS ? 0 : null), { moat: false });
  for (let i = 0; i < grid.state.length; i++) if (grid.state[i] === BODY && grid.values[i] === 0) grid.state[i] = EMPTY;
}

export const STAGE_COUNT = 5;

/** Paints the body of stage 0 to 4 onto a grid already filled with the background. */
export function paintBody(grid: CellGrid, stage: number, t: number): void {
  [dust, comet, planet, star, blackHole][stage]!(grid, t);
}
