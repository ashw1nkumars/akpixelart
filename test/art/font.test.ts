import { describe, expect, it } from "vitest";
import { Canvas } from "../../src/art/canvas.js";
import { drawText, textWidth } from "../../src/art/font.js";

function lit(canvas: Canvas): number {
  return canvas.pixels.filter((p) => p === 1).length;
}

describe("font", () => {
  it("measures text with one pixel between letters", () => {
    expect(textWidth("")).toBe(0);
    expect(textWidth("A")).toBe(3);
    expect(textWidth("AB")).toBe(7);
    expect(textWidth("AB", 2)).toBe(14);
  });

  it("draws glyphs in their cell and nowhere else", () => {
    const c = new Canvas(20, 8);
    drawText(c, "T", 2, 1, 1);
    expect(lit(c)).toBe(7);
    expect([c.get(2, 1), c.get(3, 1), c.get(4, 1), c.get(3, 5)]).toEqual([1, 1, 1, 1]);
    expect(c.get(2, 2)).toBe(0);
  });

  it("scales glyphs and skips unknown characters", () => {
    const small = new Canvas(30, 12);
    const big = new Canvas(30, 12);
    drawText(small, "E5", 0, 0, 1);
    drawText(big, "E5", 0, 0, 1, 2);
    expect(lit(big)).toBe(lit(small) * 4);
    const c = new Canvas(10, 8);
    drawText(c, "~", 0, 0, 1);
    expect(lit(c)).toBe(0);
  });

  it("is case-insensitive and gives every letter and digit a distinct shape", () => {
    const shape = (ch: string) => {
      const c = new Canvas(5, 5);
      drawText(c, ch, 0, 0, 1);
      return Array.from(c.pixels).join("");
    };
    expect(shape("a")).toBe(shape("A"));
    const all = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].map(shape);
    expect(new Set(all).size).toBe(all.length);
  });

  it("draws N with a diagonal and no top bar, and measures wide letters", () => {
    const c = new Canvas(5, 5);
    drawText(c, "N", 0, 0, 1);
    const rows = Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => c.get(x, y)).join(""));
    expect(rows).toEqual(["10001", "11001", "10101", "10011", "10001"]);
    expect(textWidth("N")).toBe(5);
    expect(textWidth("NA")).toBe(9);
  });
});
