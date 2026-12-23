import { dotCount, glyph, type Bitmap } from "../../art/font.js";

export const BUCKETS = 8;

const FIXED = [..."0123456789=+x/\\<>{}[]();:#*%"] as const;
const SHAPES = ["@diamond", "@ring", "@bars", "@hatch"] as const;

/** Capital letters needed to spell the given language names, in alphabetical order. */
export function lettersFor(names: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const name of names) for (const ch of name.toUpperCase()) if (ch >= "A" && ch <= "Z") seen.add(ch);
  return [...seen].sort();
}

/**
 * The texture glyphs sorted into density buckets by how many dots they light. Bucket 0 is the
 * empty cell, buckets 1 to 7 split the sorted set into seven groups of near equal size.
 */
export function buildBuckets(languageNames: readonly string[] = []): Bitmap[][] {
  const names = [...FIXED, ...SHAPES, ...lettersFor(languageNames)];
  const sorted = names
    .map((name) => ({ name, bits: glyph(name)!, dots: dotCount(glyph(name)!) }))
    .sort((a, b) => a.dots - b.dots || (a.name < b.name ? -1 : 1));
  const buckets: Bitmap[][] = [[]];
  const groups = BUCKETS - 1;
  for (let g = 0; g < groups; g++) {
    const from = Math.floor((g * sorted.length) / groups);
    const to = Math.floor(((g + 1) * sorted.length) / groups);
    buckets.push(sorted.slice(from, to).map((s) => s.bits));
  }
  return buckets;
}
