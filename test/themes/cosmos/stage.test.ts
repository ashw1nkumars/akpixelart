import { describe, expect, it } from "vitest";
import { STAGE_NAMES } from "../../../src/themes/cosmos/bodies.js";
import { DEFAULT_THRESHOLDS, parseThresholds, stageIndex, stageName } from "../../../src/themes/cosmos/stage.js";

describe("stages", () => {
  it("names the five stages in order", () => {
    expect([...STAGE_NAMES]).toEqual(["dust", "comet", "planet", "star", "black hole"]);
  });

  it("changes stage exactly at each threshold", () => {
    const [a, b, c, d] = DEFAULT_THRESHOLDS as [number, number, number, number];
    expect([0, a - 1, a, b - 1, b, c - 1, c, d - 1, d, 1_000_000].map((n) => stageIndex(n))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(stageName(0)).toBe("dust");
    expect(stageName(d)).toBe("black hole");
  });

  it("spaces the default thresholds evenly on a log scale", () => {
    const ratios = DEFAULT_THRESHOLDS.slice(1).map((v, i) => v / DEFAULT_THRESHOLDS[i]!);
    for (const r of ratios) expect(r).toBeGreaterThan(4);
    for (const r of ratios) expect(r).toBeLessThan(5);
  });

  it("accepts custom thresholds", () => {
    expect(stageIndex(5, [1, 2, 3, 4])).toBe(4);
    expect(stageName(50, [100, 200, 300, 400])).toBe("dust");
  });
});

describe("parseThresholds", () => {
  it("reads four increasing whole numbers", () => {
    expect(parseThresholds("30, 135,600,2700")).toEqual([30, 135, 600, 2700]);
  });

  it.each(["1,2,3", "1,2,3,4,5", "5,4,3,2", "1,1,2,3", "a,b,c,d", "0,1,2,3", "1.5,2,3,4", ""])("rejects %j", (text) => {
    expect(() => parseThresholds(text)).toThrow(RangeError);
  });
});
