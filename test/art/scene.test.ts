import { describe, expect, it } from "vitest";
import { buildPalette, C, leafRamp, MAX_LEAF_GROUPS } from "../../src/art/palette.js";
import { renderScene, type SceneParams } from "../../src/art/scene.js";
import { WIDTH } from "../../src/art/stage.js";
import { generateTree } from "../../src/art/tree.js";

const base: SceneParams = {
  seed: "synthetic-user",
  growth: 0.6,
  leafColors: [[49, 120, 198], [241, 224, 90]],
  blossoms: 0,
  spirits: 0,
  weather: "clear",
};

function count(pixels: Uint8Array, predicate: (p: number) => boolean): number {
  return pixels.filter(predicate).length;
}

const isFoliage = (p: number) => p >= C.LEAF;
const isTrunk = (p: number) => p >= C.TRUNK_LIGHT && p <= C.TRUNK_DARK;

describe("palette", () => {
  it("has one entry for every slot, within the GIF limit", () => {
    const palette = buildPalette("clear", base.leafColors);
    expect(palette).toHaveLength(C.LEAF + MAX_LEAF_GROUPS * 3);
    expect(palette.length).toBeLessThanOrEqual(256);
  });

  it("derives leaf shades that get lighter", () => {
    const [dark, mid, light] = leafRamp([200, 40, 40]);
    const luma = ([r, g, b]: readonly number[]) => 0.3 * r! + 0.59 * g! + 0.11 * b!;
    expect(luma(dark)).toBeLessThan(luma(mid));
    expect(luma(mid)).toBeLessThan(luma(light));
  });

  it("falls back to green with no languages", () => {
    expect(buildPalette("clear", [])).toHaveLength(C.LEAF + MAX_LEAF_GROUPS * 3);
  });
});

describe("renderScene", () => {
  it("is deterministic for a seed", () => {
    const a = renderScene(base).canvas.pixels;
    const b = renderScene({ ...base }).canvas.pixels;
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it("grows a different tree for a different seed", () => {
    const a = renderScene(base).canvas.pixels;
    const b = renderScene({ ...base, seed: "another-user" }).canvas.pixels;
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });

  it("only uses palette indices that exist", () => {
    const scene = renderScene({ ...base, blossoms: 1, spirits: 4 });
    expect(Math.max(...scene.canvas.pixels)).toBeLessThan(scene.palette.length);
  });

  it("grows more foliage and trunk with growth", () => {
    const small = renderScene({ ...base, growth: 0.1 }).canvas.pixels;
    const large = renderScene({ ...base, growth: 0.95 }).canvas.pixels;
    expect(count(large, isFoliage)).toBeGreaterThan(count(small, isFoliage) * 2);
    expect(count(large, isTrunk)).toBeGreaterThan(count(small, isTrunk));
  });

  it("draws blossoms only when asked", () => {
    const none = renderScene({ ...base, blossoms: 0 }).canvas.pixels;
    const many = renderScene({ ...base, blossoms: 1 }).canvas.pixels;
    expect(count(none, (p) => p === C.PETAL)).toBe(0);
    expect(count(many, (p) => p === C.PETAL)).toBeGreaterThan(10);
  });

  it("draws exactly the requested number of spirits", () => {
    // Each spirit has five dark pixels: two eyes of two pixels and a mouth.
    for (const spirits of [0, 1, 3, 5]) {
      const pixels = renderScene({ ...base, growth: 1, spirits }).canvas.pixels;
      expect(count(pixels, (p) => p === C.SPIRIT_EYE)).toBe(spirits * 5);
    }
  });

  it("shows a sun on clear days and not on overcast ones", () => {
    const clear = renderScene(base);
    const grey = renderScene({ ...base, weather: "overcast" });
    expect(count(clear.canvas.pixels, (p) => p === C.SUN)).toBeGreaterThan(20);
    expect(count(grey.canvas.pixels, (p) => p === C.SUN)).toBe(0);
    expect(grey.palette[C.SKY0]).not.toEqual(clear.palette[C.SKY0]);
  });
});

describe("generateTree", () => {
  it("adds pads as the tree grows and keeps them on the canvas", () => {
    const young = generateTree({ seed: "t", growth: 0.05, leafGroups: 2 });
    const old = generateTree({ seed: "t", growth: 1, leafGroups: 2 });
    expect(young.pads).toHaveLength(1);
    expect(old.pads.length).toBeGreaterThan(5);
    for (const pad of old.pads) {
      expect(pad.cx - pad.rx).toBeGreaterThanOrEqual(0);
      expect(pad.cx + pad.rx).toBeLessThanOrEqual(WIDTH);
      expect(pad.cy - pad.ry).toBeGreaterThanOrEqual(0);
      expect([0, 1]).toContain(pad.group);
    }
  });

  it("keeps spirit perches apart where it can", () => {
    const tree = generateTree({ seed: "t", growth: 1, leafGroups: 1 });
    const [a, b] = tree.perches;
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThanOrEqual(14);
  });
});
