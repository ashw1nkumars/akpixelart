import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Canvas } from "../../../src/art/canvas.js";
import { Rng } from "../../../src/art/prng.js";
import { parseActivity, type Activity } from "../../../src/github/index.js";
import { paintBody } from "../../../src/themes/cosmos/bodies.js";
import { cosmos, FRAMES } from "../../../src/themes/cosmos/index.js";
import { P, particlePalette } from "../../../src/themes/cosmos/palette.js";
import {
  levelFor,
  makeParticles,
  paintParticle,
  paintStreakRing,
  radiusFor,
  revolutionsFor,
  sizeFor,
} from "../../../src/themes/cosmos/particles.js";
import { WIDTH, HEIGHT } from "../../../src/themes/cosmos/space.js";

function fixture(name: string): Activity {
  return parseActivity(JSON.parse(readFileSync(new URL(`../../../fixtures/${name}.json`, import.meta.url), "utf8")));
}

function count(pixels: Uint8Array, ...colors: number[]): number {
  return pixels.filter((p) => colors.includes(p)).length;
}

function days(counts: number[]): Activity {
  const first = Date.parse("2025-01-01T00:00:00Z");
  return {
    login: "synthetic",
    total: counts.reduce((a, b) => a + b, 0),
    languages: [],
    days: counts.map((c, i) => ({ date: new Date(first + i * 86_400_000).toISOString().slice(0, 10), count: c })),
  };
}

describe("particle rules", () => {
  it("maps a day's count to brightness and size", () => {
    expect([1, 2, 3, 6, 7, 40].map(levelFor)).toEqual([0, 0, 1, 1, 2, 2]);
    expect([1, 3, 4, 9, 10, 40].map(sizeFor)).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it("puts recent days on inner orbits and keeps the order strict", () => {
    const radii = [0, 1, 10, 100, 364].map((age) => radiusFor(age, 364, 20));
    expect(radii[0]).toBe(20);
    expect(radii[4]).toBe(70);
    for (let i = 1; i < radii.length; i++) expect(radii[i]!).toBeGreaterThan(radii[i - 1]!);
  });

  it("makes inner orbits faster, always with a whole number of revolutions", () => {
    const speeds = [0, 13, 14, 59, 60, 159, 160, 364].map(revolutionsFor);
    expect(speeds).toEqual([4, 4, 3, 3, 2, 2, 1, 1]);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeLessThanOrEqual(speeds[i - 1]!);
  });

  it("creates one particle per active day only", () => {
    const activity = days([0, 3, 0, 0, 12, 1]);
    const particles = makeParticles(activity, [1], 20, 0, new Rng(1));
    expect(particles.map((p) => p.age)).toEqual([4, 1, 0]);
    expect(particles.map((p) => p.size)).toEqual([0, 2, 0]);
  });

  it("brightens the days inside the current streak by one level", () => {
    const activity = days([1, 1, 1, 1]);
    const levels = makeParticles(activity, [1], 20, 2, new Rng(1)).map((p) => p.level);
    expect(levels).toEqual([0, 0, 1, 1]);
  });

  it("assigns languages by share", () => {
    const activity = days(Array.from({ length: 300 }, () => 1));
    const picks = makeParticles(activity, [0.75, 1], 20, 0, new Rng(3)).map((p) => p.ramp);
    const first = picks.filter((r) => r === 0).length / picks.length;
    expect(first).toBeGreaterThan(0.65);
    expect(first).toBeLessThan(0.85);
  });
});

describe("palette for particles", () => {
  it("adds three ordered shades per language after the fixed colors", () => {
    const { colors, ramps } = particlePalette([[200, 40, 40], [40, 200, 40]]);
    expect(ramps).toHaveLength(2);
    const luma = ([r, g, b]: readonly number[]) => 0.3 * r! + 0.59 * g! + 0.11 * b!;
    for (const [dim, mid, bright] of ramps as [number, number, number][]) {
      expect(luma(colors[dim]!)).toBeLessThan(luma(colors[mid]!));
      expect(luma(colors[mid]!)).toBeLessThan(luma(colors[bright]!));
      expect(dim).toBeGreaterThanOrEqual(P.accentHole + 1);
    }
  });

  it("falls back to a single ramp with no language colors", () => {
    expect(particlePalette([]).ramps).toHaveLength(1);
  });
});

describe("seamless loop", () => {
  function snapshot(draw: (c: Canvas, t: number) => void, t: number): number[] {
    const c = new Canvas(WIDTH, HEIGHT);
    draw(c, t);
    return Array.from(c.pixels);
  }

  it.each([0, 1, 2, 3, 4])("paints stage %i identically at t = 0 and t = 1", (stage) => {
    const draw = (c: Canvas, t: number) => paintBody(c, new Rng("loop"), stage, t);
    expect(snapshot(draw, 1)).toEqual(snapshot(draw, 0));
    expect(snapshot(draw, 0.37)).not.toEqual(snapshot(draw, 0));
  });

  it("moves particles and the streak ring back to the same pixels after one loop", () => {
    const activity = fixture("heavy");
    const particles = makeParticles(activity, [1], 40, 134, new Rng(5));
    const { ramps } = particlePalette([]);
    const draw = (c: Canvas, t: number) => {
      for (const front of [false, true]) {
        paintStreakRing(c, 134, 364, 40, t, front);
        for (const p of particles) paintParticle(c, p, ramps, t, front);
      }
    };
    expect(snapshot(draw, 1)).toEqual(snapshot(draw, 0));
    expect(snapshot(draw, 0.2)).not.toEqual(snapshot(draw, 0));
  });
});

describe("cosmos animation", () => {
  const heavy = cosmos.render(fixture("heavy"));

  it("makes a loop of the declared length", () => {
    expect(heavy.frames).toHaveLength(FRAMES);
    expect(FRAMES).toBeGreaterThan(24);
  });

  it("moves between every pair of neighbouring frames, including across the loop point", () => {
    for (let i = 0; i < FRAMES; i++) {
      const a = heavy.frames[i]!;
      const b = heavy.frames[(i + 1) % FRAMES]!;
      expect(a.some((v, k) => v !== b[k])).toBe(true);
    }
  });

  it("is deterministic", () => {
    const again = cosmos.render(fixture("heavy"));
    expect(again.frames.map((f) => Array.from(f))).toEqual(heavy.frames.map((f) => Array.from(f)));
  });

  it("only uses colors in the palette, and uses language colors for particles", () => {
    for (const f of heavy.frames) expect(Math.max(...f)).toBeLessThan(heavy.palette.length);
    expect(heavy.palette.length).toBe(P.accentHole + 1 + 9);
  });

  it("shows the stage name and the contribution count as text", () => {
    const frame = heavy.frames[0]!;
    expect(count(frame, P.accentHole)).toBeGreaterThan(80);
    expect(count(frame, P.text)).toBeGreaterThan(60);
    const bottom = frame.subarray(90 * WIDTH);
    expect(count(bottom, P.text)).toBe(count(frame, P.text));
    const sparse = cosmos.render(fixture("sparse")).frames[0]!;
    expect(count(sparse, P.accentDust)).toBeGreaterThan(40);
    expect(count(sparse, P.text)).toBeLessThan(count(frame, P.text));
  });

  it("lights the streak ring only while a streak is live", () => {
    const live = cosmos.render(fixture("heavy")).frames[0]!;
    const idle = cosmos.render(fixture("sparse")).frames[0]!;
    expect(count(live, P.streakBright)).toBeGreaterThan(40);
    expect(count(idle, P.streakDim, P.streakMid, P.streakBright)).toBe(0);
  });

  it("draws more orbiting particles for a busier year", () => {
    const sparse = cosmos.render(fixture("sparse")).frames[0]!;
    const medium = cosmos.render(fixture("medium")).frames[0]!;
    const above = (f: Uint8Array) => count(f.subarray(0, 88 * WIDTH), ...Array.from({ length: 12 }, (_, i) => P.accentHole + 1 + i));
    expect(above(medium)).toBeGreaterThan(above(sparse));
  });
});
