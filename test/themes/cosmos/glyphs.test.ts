import { describe, expect, it } from "vitest";
import { dotCount } from "../../../src/art/font.js";
import { BUCKETS, buildBuckets, lettersFor } from "../../../src/themes/cosmos/glyphs.js";

describe("glyph buckets", () => {
  it("makes eight buckets with an empty first one", () => {
    const buckets = buildBuckets(["TypeScript", "Python"]);
    expect(buckets).toHaveLength(BUCKETS);
    expect(buckets[0]).toEqual([]);
    for (const b of buckets.slice(1)) expect(b.length).toBeGreaterThan(0);
  });

  it("holds about forty glyphs, sorted from sparse to dense", () => {
    const buckets = buildBuckets(["TypeScript", "Python"]);
    const all = buckets.flat();
    expect(all.length).toBeGreaterThanOrEqual(38);
    expect(all.length).toBeLessThanOrEqual(46);
    for (let i = 2; i < buckets.length; i++) {
      const lowest = Math.min(...buckets[i]!.map(dotCount));
      const highest = Math.max(...buckets[i - 1]!.map(dotCount));
      expect(lowest).toBeGreaterThanOrEqual(highest);
    }
  });

  it("adds the letters of the top language names", () => {
    expect(lettersFor(["C++", "Jupyter Notebook"])).toEqual(["B", "C", "E", "J", "K", "N", "O", "P", "R", "T", "U", "Y"]);
    expect(buildBuckets(["Go"]).flat().length).toBeLessThan(buildBuckets(["Jupyter Notebook"]).flat().length);
  });
});
