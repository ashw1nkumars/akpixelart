import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseActivity, type Activity } from "../../../src/github/index.js";
import { cosmos } from "../../../src/themes/cosmos/index.js";
import { P } from "../../../src/themes/cosmos/palette.js";
import { CENTER_X, CENTER_Y } from "../../../src/themes/cosmos/space.js";

function fixture(name: string): Activity {
  return parseActivity(JSON.parse(readFileSync(new URL(`../../../fixtures/${name}.json`, import.meta.url), "utf8")));
}

const STAGES = ["sparse", "comet", "planet", "medium", "heavy"] as const;

function count(pixels: Uint8Array, ...colors: number[]): number {
  return pixels.filter((p) => colors.includes(p)).length;
}

describe("cosmos stages from the synthetic fixtures", () => {
  const frames = STAGES.map((name) => cosmos.render(fixture(name)).frames[0]!);

  it("lands each fixture on a different stage with different art", () => {
    const keys = frames.map((f) => Array.from(f).join(","));
    expect(new Set(keys).size).toBe(5);
  });

  it("is deterministic", () => {
    expect(Array.from(cosmos.render(fixture("heavy")).frames[0]!)).toEqual(Array.from(frames[4]!));
  });

  it("uses only palette indices that exist", () => {
    const { palette } = cosmos.render(fixture("heavy"));
    for (const f of frames) expect(Math.max(...f)).toBeLessThan(palette.length);
  });

  it("draws a speck of dust that is far smaller than any other body", () => {
    const warm = frames.map((f) => count(f, P.dust0, P.dust1, P.dust2, P.dust3));
    expect(warm[0]).toBeGreaterThan(10);
    expect(warm[0]).toBeLessThan(120);
    expect(count(frames[1]!, P.dust3)).toBe(0);
  });

  it("gives the comet an icy head and a tail", () => {
    expect(count(frames[1]!, P.ice3, P.ice4)).toBeGreaterThan(20);
    expect(count(frames[1]!, P.tail0, P.tail1, P.tail2)).toBeGreaterThan(15);
  });

  it("gives the planet bands and a ring", () => {
    expect(count(frames[2]!, P.cream, P.tan, P.rust, P.umber)).toBeGreaterThan(150);
    expect(count(frames[2]!, P.ringLight, P.ringMid)).toBeGreaterThan(40);
  });

  it("gives the star a bright disc and a corona", () => {
    expect(count(frames[3]!, P.sunWhite, P.sunYellow)).toBeGreaterThan(200);
    expect(count(frames[3]!, P.coronaOrange, P.coronaRed)).toBeGreaterThan(80);
  });

  it("gives the black hole a dark disc, a bright accretion ring and a lensing arc", () => {
    const hole = frames[4]!;
    expect(count(hole, P.hole)).toBeGreaterThan(150);
    expect(count(hole, P.hot0, P.hot1, P.hot2)).toBeGreaterThan(150);
    const above = Array.from({ length: 24 }, (_, i) => hole[(CENTER_Y - 13) * 160 + CENTER_X - 12 + i]);
    expect(above.some((p) => p === P.hot0 || p === P.hot1)).toBe(true);
    expect(hole[CENTER_Y * 160 + CENTER_X - 4]).toBe(P.hole);
  });
});

describe("cosmos thresholds", () => {
  it("moves the same account to another stage when the limits change", () => {
    const medium = fixture("medium");
    const defaultFrame = cosmos.render(medium).frames[0]!;
    const hole = cosmos.render(medium, { thresholds: [1, 2, 3, 4] }).frames[0]!;
    expect(Array.from(hole)).not.toEqual(Array.from(defaultFrame));
    expect(count(hole, P.hole)).toBeGreaterThan(150);
    expect(count(defaultFrame, P.hole)).toBe(0);
  });
});
