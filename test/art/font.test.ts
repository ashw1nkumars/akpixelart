import { describe, expect, it } from "vitest";
import { dotCount, glyph, glyphNames, GLYPH_H, GLYPH_W } from "../../src/art/font.js";

describe("dot font", () => {
  it("has every glyph on a 5x7 grid", () => {
    expect(GLYPH_W * GLYPH_H).toBe(35);
    for (const name of glyphNames()) expect(glyph(name)).toHaveLength(35);
  });

  it("covers digits, capital letters and the texture symbols", () => {
    for (const ch of "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ=+/\\<>{}[]();:#*%") expect(glyph(ch), ch).toBeDefined();
    for (const name of ["@diamond", "@ring", "@bars", "@hatch", "@bullet"]) expect(glyph(name), name).toBeDefined();
  });

  it("looks letters up in upper case and gives each glyph at least one dot", () => {
    expect(glyph("t")).toEqual(glyph("T"));
    expect(glyph("\u00e9")).toBeUndefined();
    for (const name of glyphNames()) expect(dotCount(glyph(name)!)).toBeGreaterThan(0);
  });

  it("draws T as a bar over a stem", () => {
    const rows = [0, 1, 2, 3, 4, 5, 6].map((r) => glyph("T")!.slice(r * 5, r * 5 + 5).map((b) => (b ? "#" : ".")).join(""));
    expect(rows).toEqual(["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."]);
  });
});
