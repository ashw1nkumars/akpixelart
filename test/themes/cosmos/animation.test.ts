import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Rng } from "../../../src/art/prng.js";
import { parseActivity, type Activity } from "../../../src/github/index.js";
import { cosmos, FRAMES, intensityGrid } from "../../../src/themes/cosmos/index.js";
import { makeParticles } from "../../../src/themes/cosmos/orbit.js";

function fixture(name: string): Activity {
  return parseActivity(JSON.parse(readFileSync(new URL(`../../../fixtures/${name}.json`, import.meta.url), "utf8")));
}

const STAGE_FIXTURES = ["sparse", "comet", "planet", "medium", "heavy"] as const;

function cellInk(pixels: Uint8Array, col: number, row: number): number {
  let lit = 0;
  for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) if (pixels[(row * 8 + y) * 480 + col * 6 + x] !== 0) lit++;
  return lit;
}

describe("cosmos glyph field", () => {
  const animations = STAGE_FIXTURES.map((name) => cosmos.render(fixture(name)));

  it("draws 480x300 frames with exactly three colors, looping", () => {
    expect(FRAMES).toBe(36);
    for (const a of animations) {
      expect([a.width, a.height]).toEqual([480, 300]);
      expect(a.frames).toHaveLength(FRAMES);
      expect(a.palette).toEqual([[10, 10, 12], [Math.round(10 + 0.45 * 223), Math.round(10 + 0.45 * 223), Math.round(12 + 0.45 * 221)], [233, 233, 233]]);
      for (const f of a.frames) expect(f.reduce((m, v) => Math.max(m, v), 0)).toBeLessThanOrEqual(2);
    }
  });

  it("is deterministic", () => {
    const again = cosmos.render(fixture("sparse"));
    expect(again.frames.every((f, i) => Buffer.compare(f, animations[0]!.frames[i]!) === 0)).toBe(true);
  });

  it("only moves intensity: gutters stay empty and glyph dots stay on the 5x7 grid", () => {
    for (const a of animations) {
      for (const f of a.frames) {
        let stray = 0;
        for (let y = 0; y < 300; y++) {
          for (let x = 0; x < 480; x++) {
            if ((x % 6 === 5 || y % 8 === 7 || y >= 296) && f[y * 480 + x] !== 0) stray++;
          }
        }
        expect(stray).toBe(0);
      }
    }
  });

  it("changes between frames but keeps the field full", () => {
    for (const a of animations) {
      const first = a.frames[0]!;
      expect(a.frames.some((f) => f.some((v, i) => v !== first[i]))).toBe(true);
    }
    // The first row under the readout strip always has a glyph in nearly every cell: the background is never empty.
    const frame = animations[0]!.frames[5]!;
    let filled = 0;
    for (let c = 0; c < 80; c++) if (cellInk(frame, c, 3) > 0) filled++;
    expect(filled).toBeGreaterThanOrEqual(78);
  });

  it("keeps strips of empty cells at the top and the bottom around the readout", () => {
    const frame = animations[0]!.frames[0]!;
    for (const row of [0, 2, 34, 36]) for (let c = 0; c < 80; c++) expect(cellInk(frame, c, row)).toBe(0);
    let top = 0;
    let bottom = 0;
    for (let c = 0; c < 80; c++) {
      top += cellInk(frame, c, 1);
      bottom += cellInk(frame, c, 35);
    }
    expect(top).toBeGreaterThan(20);
    expect(bottom).toBeGreaterThan(20);
    // Readout is full ink only.
    let dim = 0;
    for (let y = 8; y < 15; y++) for (let x = 0; x < 480; x++) if (frame[y * 480 + x] === 1) dim++;
    expect(dim).toBe(0);
  });

  it("leaves the black hole empty: its disc is pure background in every frame", () => {
    const hole = animations[4]!;
    let stray = 0;
    for (const f of hole.frames) {
      for (let y = 150 - 36; y <= 150 + 36; y++) {
        for (let x = 240 - 36; x <= 240 + 36; x++) {
          if (Math.hypot(x - 240, y - 150) < 33 && f[y * 480 + x] !== 0) stray++;
        }
      }
    }
    expect(stray).toBe(0);
  });

  it("draws the five stages differently", () => {
    const sums = animations.map((a) => a.frames[0]!.reduce((s, v) => s + (v === 2 ? 1 : 0), 0));
    expect(new Set(sums).size).toBe(5);
  });

  it("applies custom ink and background colors", () => {
    const a = cosmos.render(fixture("sparse"), { ink: [255, 0, 0], background: [0, 0, 0] });
    expect(a.palette[0]).toEqual([0, 0, 0]);
    expect(a.palette[1]).toEqual([115, 0, 0]);
    expect(a.palette[2]).toEqual([255, 0, 0]);
  });

  it("closes the loop for every stage: the field at t=1 equals the field at t=0", () => {
    const activity = fixture("heavy");
    for (let stage = 0; stage < 5; stage++) {
      const particles = makeParticles(activity, 150, new Rng(3));
      const a = intensityGrid(stage, 9, 0, particles, 140, 0.3);
      const b = intensityGrid(stage, 9, 1, particles, 140, 0.3);
      let worst = 0;
      for (let i = 0; i < a.values.length; i++) worst = Math.max(worst, Math.abs(b.values[i]! - a.values[i]!));
      expect(worst).toBeLessThan(1e-4);
    }
  });

  it("caps a busy year so the field stays within [0, 1] with room to read", () => {
    const heavy = fixture("heavy");
    const particles = makeParticles(heavy, 150, new Rng(3));
    const grid = intensityGrid(3, 9, 0, particles, 140, 0);
    let bright = 0;
    expect(grid.values.reduce((m, v) => Math.max(m, v), 0)).toBeLessThanOrEqual(1);
    for (const v of grid.values) if (v > 0.6) bright++;
    expect(bright / grid.values.length).toBeLessThan(0.4);
  });

  it("keeps a one-cell empty moat around the planet and a hard edge on its disc", () => {
    const particles = makeParticles(fixture("planet"), 156, new Rng(3));
    const grid = intensityGrid(2, 9, 0, particles, 142, 0);
    const at = (x: number, y: number) => {
      const c = Math.round((x - 2.5) / 6);
      const r = Math.round((y - 3.5) / 8);
      return { value: grid.values[r * 80 + c]!, cut: grid.cut[r * 80 + c]! };
    };
    const lit = at(200, 150);
    expect(lit.cut).toBe(0);
    expect(Math.round(lit.value * 7)).toBe(7);
    const dark = at(276, 145);
    expect(Math.round(dark.value * 7)).toBeGreaterThanOrEqual(4);
    expect(Math.round(dark.value * 7)).toBeLessThan(7);
    // Just outside the disc, the cell is empty.
    const edge = at(302, 148);
    expect(edge.cut).toBe(1);
  });

  it("keeps the background one even dim bucket away from the bodies", () => {
    const particles = makeParticles(fixture("sparse"), 50, new Rng(3));
    const grid = intensityGrid(0, 9, 0, particles, 36, 0);
    const buckets = new Set<number>();
    for (let r = 3; r < 6; r++) for (let c = 0; c < 80; c++) buckets.add(Math.round(grid.values[r * 80 + c]! * 7));
    expect([...buckets]).toEqual([1]);
  });

  it("raises the ring of the current streak", () => {
    const activity = fixture("medium");
    const particles = makeParticles(activity, 110, new Rng(3));
    const off = intensityGrid(3, 9, 0, particles, 100, 0);
    const on = intensityGrid(3, 9, 0, particles, 100, 0.15);
    expect(on.values.some((v, i) => v > off.values[i]! + 0.1)).toBe(true);
    expect(on.values.every((v, i) => v >= off.values[i]!)).toBe(true);
  });
});
