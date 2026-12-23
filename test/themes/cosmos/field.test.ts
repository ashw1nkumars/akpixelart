import { describe, expect, it } from "vitest";
import { background, bodyField, CENTER_X, CENTER_Y, HOLE_RADIUS, valueNoise } from "../../../src/themes/cosmos/field.js";

describe("intensity field", () => {
  it("keeps the background low, uneven and never empty", () => {
    let min = 1;
    let max = 0;
    for (let y = 0; y < 300; y += 3) {
      for (let x = 0; x < 480; x += 3) {
        const v = background(7, x, y, 0, false);
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
    }
    expect(min).toBeGreaterThan(0.085);
    expect(max).toBeLessThan(0.235);
    expect(max - min).toBeGreaterThan(0.08);
    expect(Math.round(min * 7)).toBeGreaterThanOrEqual(1);
  });

  it("raises the background around the black hole to about 0.35", () => {
    const values = [10, 100, 200, 300, 400].map((x) => background(3, x, 40, 0, true));
    for (const v of values) expect(v).toBeGreaterThan(0.28);
    for (const v of values) expect(v).toBeLessThan(0.4);
  });

  it("makes value noise smooth and bounded", () => {
    for (let x = 0; x < 100; x += 7) {
      const v = valueNoise(1, x, 20, 10);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(valueNoise(1, x + 0.1, 20, 10) - v)).toBeLessThan(0.05);
    }
  });

  it("leaves the black hole empty inside a ring of maximum intensity", () => {
    expect(bodyField(4, CENTER_X, CENTER_Y, 0)).toEqual({ value: 0, cut: true });
    expect(bodyField(4, CENTER_X + HOLE_RADIUS - 1, CENTER_Y, 0).cut).toBe(true);
    const ring = bodyField(4, CENTER_X + HOLE_RADIUS + 2, CENTER_Y, 0);
    expect(ring.value).toBe(1);
    expect(ring.cut).toBeUndefined();
  });

  it("peaks the dust cluster at 0.6 and fades away from it", () => {
    const peak = Math.max(...[0, 0.25, 0.5, 0.75].map((t) => bodyField(0, CENTER_X, CENTER_Y, t).value));
    expect(peak).toBeGreaterThan(0.55);
    expect(peak).toBeLessThanOrEqual(0.65);
    expect(bodyField(0, CENTER_X + 120, CENTER_Y, 0).value).toBeLessThan(0.02);
  });

  it("lights the planet from one side and gives the comet a tail", () => {
    const lit = bodyField(2, CENTER_X - 30, CENTER_Y - 20, 0).value;
    const dark = bodyField(2, CENTER_X + 30, CENTER_Y + 20, 0).value;
    expect(lit).toBeGreaterThan(dark + 0.1);
    const head = bodyField(1, 326, 100, 0).value;
    const tail = bodyField(1, 326 - 0.9 * 60, 100 + 0.44 * 60, 0).value;
    const away = bodyField(1, 326 + 0.9 * 60, 100 - 0.44 * 60, 0).value;
    expect(head).toBe(1);
    expect(tail).toBeGreaterThan(0.3);
    expect(away).toBeLessThan(0.05);
  });

  it("keeps every stage within [0, 1.2] and closes the loop", () => {
    let bad = 0;
    for (let stage = 0; stage < 5; stage++) {
      for (let y = 20; y < 290; y += 11) {
        for (let x = 5; x < 480; x += 13) {
          const a = bodyField(stage, x, y, 0).value;
          if (a < 0 || a >= 1.2 || Math.abs(bodyField(stage, x, y, 1).value - a) > 1e-6) bad++;
        }
      }
    }
    expect(bad).toBe(0);
  });
});
