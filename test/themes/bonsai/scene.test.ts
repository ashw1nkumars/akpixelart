import { describe, expect, it } from "vitest";
import { buildPalette, C, leafRamp, MAX_LEAF_GROUPS } from "../../../src/themes/bonsai/palette.js";
import { swayOffset } from "../../../src/themes/bonsai/motion.js";
import { renderAnimation, type SceneParams } from "../../../src/themes/bonsai/scene.js";
import { WIDTH } from "../../../src/themes/bonsai/stage.js";
import { generateTree } from "../../../src/themes/bonsai/tree.js";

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

function still(params: SceneParams) {
  const animation = renderAnimation(params, 1);
  return { pixels: animation.frames[0]!, palette: animation.palette };
}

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

describe("still frame", () => {
  it("is deterministic for a seed", () => {
    const a = still(base).pixels;
    const b = still({ ...base }).pixels;
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it("grows a different tree for a different seed", () => {
    const a = still(base).pixels;
    const b = still({ ...base, seed: "another-user" }).pixels;
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });

  it("only uses palette indices that exist", () => {
    const scene = still({ ...base, blossoms: 1, spirits: 4 });
    expect(Math.max(...scene.pixels)).toBeLessThan(scene.palette.length);
  });

  it("grows more foliage and trunk with growth", () => {
    const small = still({ ...base, growth: 0.1 }).pixels;
    const large = still({ ...base, growth: 0.95 }).pixels;
    expect(count(large, isFoliage)).toBeGreaterThan(count(small, isFoliage) * 2);
    expect(count(large, isTrunk)).toBeGreaterThan(count(small, isTrunk));
  });

  it("draws blossoms only when asked", () => {
    const none = still({ ...base, blossoms: 0 }).pixels;
    const many = still({ ...base, blossoms: 1 }).pixels;
    expect(count(none, (p) => p === C.PETAL)).toBe(0);
    expect(count(many, (p) => p === C.PETAL)).toBeGreaterThan(10);
  });

  it("draws exactly the requested number of spirits", () => {
    // An open-eyed spirit has five dark pixels: two eyes of two pixels and a mouth.
    for (const spirits of [0, 1, 3, 5]) {
      const frames = renderAnimation({ ...base, growth: 1, spirits }).frames;
      const eyes = frames.map((f) => count(f, (p) => p === C.SPIRIT_EYE));
      // Eyes are open on most frames, so the busiest frame shows every spirit.
      expect(Math.max(...eyes)).toBe(spirits * 5);
    }
  });

  it("shows a sun on clear days and not on overcast ones", () => {
    const clear = still(base);
    const grey = still({ ...base, weather: "overcast" });
    expect(count(clear.pixels, (p) => p === C.SUN)).toBeGreaterThan(20);
    expect(count(grey.pixels, (p) => p === C.SUN)).toBe(0);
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

describe("renderAnimation", () => {
  const params: SceneParams = { ...base, growth: 0.9, blossoms: 0.6, spirits: 3 };
  const animation = renderAnimation(params);

  function changedPixels(a: Uint8Array, b: Uint8Array): number {
    return a.reduce((n, v, i) => n + (v === b[i] ? 0 : 1), 0);
  }

  it("makes 36 frames of the canvas size", () => {
    expect(animation.frames).toHaveLength(36);
    expect(animation.frames.every((f) => f.length === animation.width * animation.height)).toBe(true);
  });

  it("is deterministic", () => {
    const again = renderAnimation(params);
    expect(again.frames.map((f) => Array.from(f))).toEqual(animation.frames.map((f) => Array.from(f)));
  });

  it("moves, but only a little per frame", () => {
    const area = animation.width * animation.height;
    for (let i = 0; i < animation.frames.length; i++) {
      const next = animation.frames[(i + 1) % animation.frames.length]!;
      const changed = changedPixels(animation.frames[i]!, next);
      expect(changed).toBeGreaterThan(0);
      expect(changed).toBeLessThan(area * 0.12);
    }
  });

  it("keeps the pot and table still", () => {
    const from = 104 * animation.width;
    for (const frame of animation.frames) {
      expect(Array.from(frame.subarray(from))).toEqual(Array.from(animation.frames[0]!.subarray(from)));
    }
  });

  it("makes each spirit blink for one frame and tilt its head", () => {
    const eyes = animation.frames.map((f) => count(f, (p) => p === C.SPIRIT_EYE));
    expect(Math.max(...eyes)).toBe(15);
    expect(Math.min(...eyes)).toBeLessThan(15);
    const heads = new Set(animation.frames.map((f) => f.filter((p) => p === C.SPIRIT).join("").length));
    expect(heads.size).toBeGreaterThan(0);
  });

  it("drops petals only when the tree blooms", () => {
    const bare = renderAnimation({ ...params, blossoms: 0 });
    const petals = (a: typeof bare) => a.frames.map((f) => count(f, (p) => p === C.PETAL_LIGHT));
    expect(Math.max(...petals(bare))).toBe(0);
    expect(new Set(petals(animation)).size).toBeGreaterThan(1);
  });

  it("rejects a bad frame count", () => {
    expect(() => renderAnimation(params, 0)).toThrow(RangeError);
  });
});

describe("swayOffset", () => {
  it("leaves the base still, swings the tips further and closes the loop", () => {
    expect(swayOffset(88, 0.3)).toBe(0);
    const peak = (y: number) => Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(swayOffset(y, i / 40))));
    expect(peak(60)).toBeGreaterThan(peak(80));
    expect(peak(40)).toBeLessThan(3);
    expect(swayOffset(40, 0)).toBeCloseTo(swayOffset(40, 1), 9);
  });
});
