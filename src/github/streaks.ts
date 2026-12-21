import type { ContributionDay, Streaks } from "./types.js";

const DAY_MS = 86_400_000;

function dayNumber(date: string): number {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new RangeError(`invalid date: ${date}`);
  return Math.round(ms / DAY_MS);
}

/**
 * Streaks over a calendar sorted oldest first. A missing date breaks a streak just like a
 * zero does. An empty latest day does not end the current streak, because that day may
 * simply not have happened yet.
 */
export function computeStreaks(days: readonly ContributionDay[]): Streaks {
  let run = 0;
  let best = 0;
  let activeDays = 0;
  let previous: number | null = null;
  let runBeforeLast = 0;
  let lastAdjacent = false;

  for (const day of days) {
    const n = dayNumber(day.date);
    if (previous !== null && n <= previous) throw new RangeError("days must be sorted oldest first with no repeats");
    const adjacent = previous !== null && n - previous === 1;
    runBeforeLast = run;
    lastAdjacent = adjacent;
    if (day.count > 0) {
      activeDays++;
      run = adjacent ? run + 1 : 1;
    } else {
      run = 0;
    }
    best = Math.max(best, run);
    previous = n;
  }

  const current = run > 0 ? run : lastAdjacent ? runBeforeLast : 0;
  const lastDayCount = days.length > 0 ? days[days.length - 1]!.count : 0;
  return { current, best, lastDayCount, activeDays };
}
