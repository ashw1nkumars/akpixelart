import { GLYPH_H, GLYPH_W, type Bitmap } from "../../art/font.js";
import { hashSeed, Rng } from "../../art/prng.js";
import type { Rgb } from "../../gif/index.js";
import { computeStreaks, topLanguages } from "../../github/index.js";
import type { Theme } from "../theme.js";
import { background, bodyField, clamp01, CENTER_X, CENTER_Y, ellipseDistance, HEIGHT, WIDTH } from "./field.js";
import { BUCKETS, buildBuckets } from "./glyphs.js";
import { hash3 } from "./hash.js";
import { BUMP_ACROSS, BUMP_ALONG, BUMP_CAP, INNER_ORBIT, makeParticles, particleAt, ROLL, SQUASH, tangentAt } from "./orbit.js";
import { BOTTOM_ROW, COLS, readout, readoutGlyph, ROWS, TOP_ROW } from "./readout.js";
import { STAGE_NAMES, stageIndex } from "./stage.js";

export { STAGE_NAMES } from "./stage.js";
export const FRAMES = 48;
export const CELL_W = GLYPH_W + 1;
export const CELL_H = GLYPH_H + 1;
export const DEFAULT_INK: Rgb = [0xe9, 0xe9, 0xe9];
export const DEFAULT_BACKGROUND: Rgb = [0x0a, 0x0a, 0x0c];
/** Palette entries: background, dim ink (45 percent), full ink. */
export const BG = 0;
export const DIM = 1;
export const INK = 2;
const FRAME_DELAY_MS = 80;
/** One cell in eight picks a new glyph every this many frames. */
const REROLL_FRAMES = 12;
const TAU = Math.PI * 2;
const DIM_SHARE = 0.45;
const STREAK_AMOUNT = 0.3;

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

/** I(x, y, t) at every cell center, row by row. */
export function intensityGrid(
  stage: number,
  seed: number,
  t: number,
  particles: ReturnType<typeof makeParticles>,
  streakRadius: number,
  streakAmount: number,
): { values: Float32Array; cut: Uint8Array } {
  const values = new Float32Array(COLS * ROWS);
  const cut = new Uint8Array(COLS * ROWS);
  const bumps = new Float32Array(COLS * ROWS);
  const px = (c: number) => c * CELL_W + (GLYPH_W - 1) / 2;
  const py = (r: number) => r * CELL_H + (GLYPH_H - 1) / 2;

  // Particles: a small gaussian bump each, summed and capped below.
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
        const dx = px(c) - at.x;
        const dy = py(r) - at.y;
        const along = dx * dir.x + dy * dir.y;
        const across = -dx * dir.y + dy * dir.x;
        bumps[r * COLS + c]! += p.height * Math.exp(-((along / BUMP_ALONG) ** 2 + (across / BUMP_ACROSS) ** 2));
      }
    }
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = px(c);
      const y = py(r);
      const body = bodyField(stage, x, y, t);
      let v = Math.max(background(seed, x, y, t, stage === 4), body.value);
      v += Math.min(BUMP_CAP, bumps[r * COLS + c]!);
      if (streakAmount > 0) {
        const ring = ellipseDistance(x, y, CENTER_X, CENTER_Y, streakRadius, streakRadius * SQUASH, ROLL);
        v += streakAmount * Math.exp(-((ring.distance / 3.5) ** 2)) * (0.75 + 0.25 * Math.sin(2 * ring.angle - TAU * t));
      }
      values[r * COLS + c] = clamp01(v);
      if (body.cut) cut[r * COLS + c] = 1;
    }
  }
  return { values, cut };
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
      const version = hash3(c + seed, r, 1000 + epoch) % 8 === 0 ? 1 + epoch : 0;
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
