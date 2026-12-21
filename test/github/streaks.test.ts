import { describe, expect, it } from "vitest";
import { computeStreaks } from "../../src/github/streaks.js";

function calendar(start: string, counts: number[]) {
  const first = Date.parse(`${start}T00:00:00Z`);
  return counts.map((count, i) => ({ date: new Date(first + i * 86_400_000).toISOString().slice(0, 10), count }));
}

describe("computeStreaks", () => {
  it("handles an empty calendar", () => {
    expect(computeStreaks([])).toEqual({ current: 0, best: 0, lastDayCount: 0, activeDays: 0 });
  });

  it("counts the current and best streak", () => {
    const s = computeStreaks(calendar("2025-01-30", [1, 2, 3, 0, 5, 5, 0, 1, 1, 1, 1]));
    expect(s.best).toBe(4);
    expect(s.current).toBe(4);
    expect(s.activeDays).toBe(9);
    expect(s.lastDayCount).toBe(1);
  });

  it("keeps the streak alive when only the latest day is still empty", () => {
    const s = computeStreaks(calendar("2025-03-01", [0, 4, 4, 4, 0]));
    expect(s.current).toBe(3);
    expect(s.best).toBe(3);
    expect(s.lastDayCount).toBe(0);
  });

  it("ends the streak after two empty days", () => {
    expect(computeStreaks(calendar("2025-03-01", [4, 4, 4, 0, 0])).current).toBe(0);
  });

  it("treats a missing date as a break", () => {
    const days = [
      { date: "2025-05-01", count: 1 },
      { date: "2025-05-02", count: 1 },
      { date: "2025-05-04", count: 1 },
    ];
    const s = computeStreaks(days);
    expect(s.best).toBe(2);
    expect(s.current).toBe(1);
  });

  it("works across month and leap-day boundaries", () => {
    const s = computeStreaks(calendar("2024-02-27", [1, 1, 1, 1, 1]));
    expect(s.best).toBe(5);
  });

  it("rejects unsorted days and bad dates", () => {
    expect(() => computeStreaks([{ date: "2025-01-02", count: 1 }, { date: "2025-01-01", count: 1 }])).toThrow(RangeError);
    expect(() => computeStreaks([{ date: "not-a-date", count: 1 }])).toThrow(/invalid date/);
  });
});
