import { describe, expect, it } from "vitest";
import { Rng } from "../../../src/art/prng.js";
import type { Activity } from "../../../src/github/index.js";
import { heightFor, INNER_ORBIT, makeParticles, OUTER_RADIUS, particleAt, radiusFor, revolutionsFor } from "../../../src/themes/cosmos/orbit.js";

function days(counts: number[]): Activity {
  const first = Date.parse("2025-01-01T00:00:00Z");
  return {
    login: "synthetic",
    total: counts.reduce((a, b) => a + b, 0),
    languages: [],
    days: counts.map((c, i) => ({ date: new Date(first + i * 86_400_000).toISOString().slice(0, 10), count: c })),
  };
}

describe("orbit rules", () => {
  it("puts recent days on inner orbits, from the stage's inner orbit out to the outer one", () => {
    const radii = [0, 130, 250].map((age) => radiusFor(age, 364, 100));
    expect(radii[0]).toBe(100);
    expect(radii[2]).toBe(OUTER_RADIUS);
    expect(radiusFor(364, 364, 100)).toBe(OUTER_RADIUS);
    for (let i = 1; i < radii.length; i++) expect(radii[i]!).toBeGreaterThan(radii[i - 1]!);
  });

  it("makes inner orbits faster, always with a whole number of revolutions", () => {
    const speeds = [0, 121, 122, 243, 244, 364].map(revolutionsFor);
    expect(speeds[0]).toBe(4);
    for (const s of speeds) expect(Number.isInteger(s)).toBe(true);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeLessThanOrEqual(speeds[i - 1]!);
    expect(speeds[0]).toBeGreaterThan(speeds[5]!);
  });

  it("scales the bump height with the day's count", () => {
    expect(heightFor(1)).toBeCloseTo(0.2, 6);
    expect(heightFor(50)).toBeCloseTo(0.65, 6);
    expect(heightFor(6)).toBeGreaterThan(heightFor(2));
  });

  it("creates one particle per active day and returns to its start after a loop", () => {
    const particles = makeParticles(days([0, 3, 0, 0, 12, 1]), 100, new Rng(1));
    expect(particles.map((p) => p.age)).toEqual([4, 1, 0]);
    for (const p of particles) {
      const a = particleAt(p, 0);
      const b = particleAt(p, 1);
      expect(b.x).toBeCloseTo(a.x, 6);
      expect(b.y).toBeCloseTo(a.y, 6);
    }
  });

  it("keeps the innermost orbit of every stage clear of the stage's body", () => {
    expect(INNER_ORBIT).toHaveLength(5);
    for (const r of INNER_ORBIT) expect(r).toBeLessThan(OUTER_RADIUS);
  });
});
