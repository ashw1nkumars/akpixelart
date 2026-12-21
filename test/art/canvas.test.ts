import { describe, expect, it } from "vitest";
import { Canvas } from "../../src/art/canvas.js";

function count(canvas: Canvas, color: number): number {
  return canvas.pixels.filter((p) => p === color).length;
}

describe("Canvas", () => {
  it("ignores writes outside the bounds", () => {
    const c = new Canvas(4, 3);
    c.set(-1, 0, 5);
    c.set(4, 0, 5);
    c.set(0, 3, 5);
    expect(count(c, 5)).toBe(0);
    c.set(3, 2, 5);
    expect(c.get(3, 2)).toBe(5);
    expect(c.get(9, 9)).toBe(0);
  });

  it("fills rectangles and clips them", () => {
    const c = new Canvas(5, 5);
    c.fillRect(3, 3, 4, 4, 2);
    expect(count(c, 2)).toBe(4);
  });

  it("draws a symmetric ellipse", () => {
    const c = new Canvas(21, 21);
    c.ellipse(10, 10, 6, 4, 1);
    for (let y = 0; y < 21; y++) {
      for (let x = 0; x < 21; x++) {
        expect(c.get(x, y)).toBe(c.get(20 - x, y));
        expect(c.get(x, y)).toBe(c.get(x, 20 - y));
      }
    }
    expect(c.get(10, 10)).toBe(1);
    expect(c.get(10 + 7, 10)).toBe(0);
  });

  it("connects both ends of a line", () => {
    const c = new Canvas(20, 20);
    c.line(2, 3, 17, 12, 0, 4);
    expect(c.get(2, 3)).toBe(4);
    expect(c.get(17, 12)).toBe(4);
    expect(count(c, 4)).toBeGreaterThanOrEqual(16);
  });

  it("upscales by an integer factor", () => {
    const c = new Canvas(2, 2);
    c.set(0, 0, 1);
    c.set(1, 1, 2);
    const big = c.scaled(3);
    expect(big).toHaveLength(36);
    expect(Array.from(big.subarray(0, 6))).toEqual([1, 1, 1, 0, 0, 0]);
    expect(Array.from(big.subarray(30, 36))).toEqual([0, 0, 0, 2, 2, 2]);
    expect(() => c.scaled(1.5)).toThrow(RangeError);
  });
});
