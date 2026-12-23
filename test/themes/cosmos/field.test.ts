import { describe, expect, it } from "vitest";
import { background, CellGrid, COLS, EMPTY, FREE, paintBody, ROWS, valueNoise } from "../../../src/themes/cosmos/field.js";

function bucketAt(grid: CellGrid, col: number, row: number): number {
  return Math.round(grid.values[row * COLS + col]! * 7);
}

function painted(stage: number, t = 0): CellGrid {
  const grid = new CellGrid();
  paintBody(grid, stage, t);
  return grid;
}

describe("intensity field", () => {
  it("keeps the background in one even dim bucket, never empty", () => {
    const buckets = new Set<number>();
    for (let y = 0; y < 300; y += 3) for (let x = 0; x < 480; x += 3) buckets.add(Math.round(background(7, x, y, false) * 7));
    expect([...buckets]).toEqual([1]);
  });

  it("raises the background around the black hole to about 0.35, still one bucket", () => {
    const buckets = new Set<number>();
    for (let y = 0; y < 300; y += 3) for (let x = 0; x < 480; x += 3) buckets.add(Math.round(background(3, x, y, true) * 7));
    expect([...buckets]).toEqual([2]);
  });

  it("makes value noise smooth and bounded", () => {
    for (let x = 0; x < 100; x += 7) {
      const v = valueNoise(1, x, 20, 10);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(valueNoise(1, x + 0.1, 20, 10) - v)).toBeLessThan(0.05);
    }
  });

  it("leaves the black hole empty inside a ring of full intensity", () => {
    const grid = painted(4);
    // The cell at the center is empty; the row of cells through the center has ring cells at the edge.
    const row = Math.round((150 - 3.5) / 8);
    const center = Math.round((240 - 2.5) / 6);
    expect(grid.state[row * COLS + center]).toBe(EMPTY);
    expect(grid.values[row * COLS + center]).toBe(0);
    let ring = 0;
    for (let c = center; c < center + 12; c++) if (grid.state[row * COLS + c] === 1 && bucketAt(grid, c, row) === 7) ring++;
    expect(ring).toBeGreaterThan(0);
  });

  it("peaks the dust cluster at 0.6", () => {
    const peak = Math.max(...[0, 0.25, 0.5, 0.75].map((t) => Math.max(...painted(0, t).values)));
    expect(peak).toBeGreaterThan(0.55);
    expect(peak).toBeLessThanOrEqual(0.65);
  });

  it("puts an empty moat around every body layer: painted cells never touch free cells", () => {
    for (const stage of [1, 2, 3, 4]) {
      const grid = painted(stage);
      let touching = 0;
      for (let r = 1; r < ROWS - 1; r++) {
        for (let c = 1; c < COLS - 1; c++) {
          if (grid.state[r * COLS + c] !== 1) continue;
          for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
            if (grid.state[(r + dr) * COLS + c + dc] === FREE) touching++;
          }
        }
      }
      expect(touching, `stage ${stage}`).toBe(0);
    }
  });

  it("gives the comet three parallel streaks on cell rows", () => {
    const grid = painted(1);
    const rows = new Set<number>();
    for (let r = 0; r < ROWS; r++) {
      let count = 0;
      for (let c = 0; c < 40; c++) if (grid.state[r * COLS + c] === 1) count++;
      if (count > 6) rows.add(r);
    }
    expect(rows.size).toBe(3);
    const sorted = [...rows].sort((a, b) => a - b);
    expect(sorted[1]! - sorted[0]!).toBe(2);
    expect(sorted[2]! - sorted[1]!).toBe(2);
  });

  it("closes the loop for every stage", () => {
    for (let stage = 0; stage < 5; stage++) {
      const a = painted(stage, 0);
      const b = painted(stage, 1);
      expect(Buffer.from(b.values.buffer).equals(Buffer.from(a.values.buffer)), `stage ${stage}`).toBe(true);
      expect(Buffer.from(b.state).equals(Buffer.from(a.state))).toBe(true);
    }
  });
});
