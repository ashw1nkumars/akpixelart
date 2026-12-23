import { describe, expect, it } from "vitest";
import { hashSeed, Rng } from "../../src/art/prng.js";

describe("Rng", () => {
  it("produces the reference mulberry32 sequence", () => {
    const rng = new Rng(1);
    expect([rng.float(), rng.float(), rng.float()].map((v) => v.toFixed(8))).toEqual([
      "0.62707394",
      "0.00273572",
      "0.52744704",
    ]);
  });

  it("is repeatable for the same string seed and differs across seeds", () => {
    const a = new Rng("ashwin");
    const b = new Rng("ashwin");
    const c = new Rng("someone-else");
    const first = Array.from({ length: 8 }, () => a.float());
    expect(Array.from({ length: 8 }, () => b.float())).toEqual(first);
    expect(Array.from({ length: 8 }, () => c.float())).not.toEqual(first);
  });

  it("keeps ints inside the inclusive range and hits both ends", () => {
    const rng = new Rng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(rng.int(3, 6));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it("shuffles without losing or duplicating items", () => {
    const rng = new Rng(9);
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(rng.shuffle(items).sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("forks streams keyed by label", () => {
    const first = new Rng("x").fork("trunk").float();
    expect(new Rng("x").fork("trunk").float()).toBe(first);
    expect(new Rng("x").fork("leaves").float()).not.toBe(first);
    expect(new Rng("y").fork("trunk").float()).not.toBe(first);
  });

  it("rejects picking from an empty list", () => {
    expect(() => new Rng(1).pick([])).toThrow(RangeError);
  });
});

describe("hashSeed", () => {
  it("matches known FNV-1a values", () => {
    expect(hashSeed("")).toBe(2166136261);
    expect(hashSeed("akpixelart")).toBe(1413744428);
  });
});
