import { GLYPH_W, type Bitmap } from "../../art/font.js";
import { hashSeed, Rng } from "../../art/prng.js";
import type { Rgb } from "../../gif/index.js";
import { computeStreaks, topLanguages } from "../../github/index.js";
import type { Theme } from "../theme.js";
import { background, CellGrid, cellX, cellY, CELL_H, CELL_W, clamp01, CENTER_X, CENTER_Y, COLS, ellipseDistance, EMPTY, FREE, HEIGHT, paintBody, ROWS, WIDTH } from "./field.js";
import { BUCKETS, buildBuckets } from "./glyphs.js";
import { hash3 } from "./hash.js";
import { BUMP_ACROSS, BUMP_ALONG, BUMP_CAP, INNER_ORBIT, LANE_BASE, makeParticles, particleAt, ROLL, SQUASH, tangentAt } from "./orbit.js";
import { BOTTOM_ROW, readout, readoutGlyph, TOP_ROW } from "./readout.js";
import { STAGE_NAMES, stageIndex } from "./stage.js";

export { STAGE_NAMES } from "./stage.js";
export const FRAMES = 36;
export { CELL_H, CELL_W } from "./field.js";
const LANE_WIDTH = 4.2;
export const DEFAULT_INK: Rgb = [0xe9, 0xe9, 0xe9];
export const DEFAULT_BACKGROUND: Rgb = [0x0a, 0x0a, 0x0c];
/** Palette entries: background, dim ink (45 percent), full ink. */
export const BG = 0;
export const DIM = 1;
export const INK = 2;
const FRAME_DELAY_MS = 80;
/** One cell in 24 picks a new glyph every this many frames. */
const REROLL_FRAMES = 12;
const TAU = Math.PI * 2;
const DIM_SHARE = 0.45;
const STREAK_AMOUNT = 0.15;

function mix(a: Rgb, b: Rgb, share: number): Rgb {
  return [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * share)) as unknown as Rgb;
}

export const cosmos: Theme = {
  name: "cosmos",
  description: "A body that evolves from dust to comet, planet, star and black hole, drawn as a field of dot-matrix glyphs.",
  render(activity, options) {
    const ink = options?.ink ?? DEFAULT_INK;
    const bg = options?.background ?? DEFAULT_BACKGROUND;
    const stage = stageIndex(activity.total, options?.thresholds);
    const streaks = computeStreaks(activity.days);
    const seed = hashSeed(`glyph:${activity.login.toLowerCase()}`) & 0xffff;
    const buckets = buildBuckets(topLanguages(activity).map((l) => l.name));
    const inner = INNER_ORBIT[stage]!;
    const particles = makeParticles(activity, inner, new Rng(`orbit:${activity.login.toLowerCase()}`));
    const text = readout(activity.login, STAGE_NAMES[stage]!, activity.total);
    const streakRadius = inner - 9;
    const streakAmount = streaks.current <= 0 ? 0 : STREAK_AMOUNT * (0.6 + 0.4 * Math.min(1, streaks.current / 30));

    const frames = Array.from({ length: FRAMES }, (_, frame) => {
      const t = frame / FRAMES;
      const field = intensityGrid(stage, seed, t, particles, streakRadius, streakAmount);
      return paintCells(field, buckets, seed, frame, text);
    });
    return {
      width: WIDTH,
      height: HEIGHT,
      palette: [bg, mix(bg, ink, DIM_SHARE), ink],
      frames,
      delayMs: FRAME_DELAY_MS,
    };
  },
};

/** The intensity of every cell, row by row, and which cells are forced empty. */
export function intensityGrid(
  stage: number,
  seed: number,
  t: number,
  particles: ReturnType<typeof makeParticles>,
  streakRadius: number,
  streakAmount: number,
): { values: Float32Array; cut: Uint8Array } {
  const grid = new CellGrid();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) grid.values[r * COLS + c] = background(seed, cellX(c), cellY(r), stage === 4);
  paintBody(grid, stage, t);

  // Bumps of intensity moving along orbit lanes; they only show on the lane's own cells.
  const bumps = new Float32Array(COLS * ROWS);
  const reach = Math.ceil(2.6 * BUMP_ALONG);
  for (const p of particles) {
    const at = particleAt(p, t);
    const dir = tangentAt(p, t);
    const c0 = Math.max(0, Math.floor((at.x - reach) / CELL_W));
    const c1 = Math.min(COLS - 1, Math.ceil((at.x + reach) / CELL_W));
    const r0 = Math.max(0, Math.floor((at.y - reach) / CELL_H));
    const r1 = Math.min(ROWS - 1, Math.ceil((at.y + reach) / CELL_H));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const dx = cellX(c) - at.x;
        const dy = cellY(r) - at.y;
        const along = dx * dir.x + dy * dir.y;
        const across = -dx * dir.y + dy * dir.x;
        bumps[r * COLS + c]! += p.height * Math.exp(-((along / BUMP_ALONG) ** 2 + (across / BUMP_ACROSS) ** 2));
      }
    }
  }
  const lanes = [...new Set(particles.map((p) => p.radius))].sort((a, b) => a - b);
  const free = (i: number) => grid.state[i] === FREE;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (!free(i)) continue;
      const x = cellX(c);
      const y = cellY(r);
      for (const radius of lanes) {
        const e = ellipseDistance(x, y, CENTER_X, CENTER_Y, radius, radius * SQUASH, ROLL);
        if (e.distance > LANE_WIDTH) continue;
        // Dashes of about seven cells with a one cell gap.
        const dashes = Math.max(8, Math.round(radius / 9));
        if (Math.floor(((e.angle + Math.PI) / TAU) * dashes) % 8 === 7) continue;
        grid.values[i] = LANE_BASE + Math.min(BUMP_CAP, bumps[i]!);
        break;
      }
      if (streakAmount > 0 && grid.values[i]! < LANE_BASE) {
        const e = ellipseDistance(x, y, CENTER_X, CENTER_Y, streakRadius, streakRadius * SQUASH, ROLL);
        if (e.distance <= LANE_WIDTH) grid.values[i] = Math.sin(3 * e.angle - TAU * t) > 0.3 ? 1 : 0.57 + streakAmount;
      }
    }
  }
  const cut = new Uint8Array(COLS * ROWS);
  for (let i = 0; i < cut.length; i++) if (grid.state[i] === EMPTY) cut[i] = 1;
  return { values: grid.values.map(clamp01), cut };
}

/** Turns a field into palette indices: one glyph per cell, the readout strips kept empty. */
export function paintCells(
  field: { values: Float32Array; cut: Uint8Array },
  buckets: readonly Bitmap[][],
  seed: number,
  frame: number,
  text: ReturnType<typeof readout>,
): Uint8Array {
  const pixels = new Uint8Array(WIDTH * HEIGHT);
  const epoch = Math.floor(frame / REROLL_FRAMES);
  const blit = (bits: Bitmap, col: number, row: number, color: number) => {
    for (let i = 0; i < bits.length; i++) {
      if (bits[i]) pixels[(row * CELL_H + Math.floor(i / GLYPH_W)) * WIDTH + col * CELL_W + (i % GLYPH_W)] = color;
    }
  };
  for (let r = 0; r < ROWS; r++) {
    if (r <= TOP_ROW + 1 || r >= BOTTOM_ROW - 1) continue;
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (field.cut[i]) continue;
      const bucket = Math.min(BUCKETS - 1, Math.round(field.values[i]! * (BUCKETS - 1)));
      if (bucket === 0) continue;
      const options = buckets[bucket]!;
      const version = hash3(c + seed, r, 1000 + epoch) % 24 === 0 ? 1 + epoch : 0;
      blit(options[hash3(c + seed, r, version) % options.length]!, c, r, bucket <= 2 ? DIM : INK);
    }
  }
  for (const { col, row, text: line } of text) {
    [...line].forEach((ch, k) => {
      const bits = readoutGlyph(ch);
      if (bits) blit(bits, col + k, row, INK);
    });
  }
  return pixels;
}
