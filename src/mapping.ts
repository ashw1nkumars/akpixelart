import type { Rgb } from "./gif/index.js";
import type { SceneParams } from "./art/scene.js";
import { computeStreaks, topLanguages, type Activity } from "./github/index.js";

/** Contributions at which a tree counts as fully grown. */
const FULL_GROWTH_TOTAL = 5000;
/** A streak this long puts the tree in full bloom. */
const FULL_BLOOM_STREAK = 30;

export function parseHexColor(hex: string): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const n = parseInt(match[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Log scale, bent so a handful of contributions gives a seedling and a few thousand a full
 * tree: 28 contributions is about 0.2, 1000 about 0.7 and 5000 or more is 1.
 */
export function growthFor(total: number): number {
  if (total <= 0) return 0;
  const linear = Math.log(1 + total) / Math.log(1 + FULL_GROWTH_TOTAL);
  return Math.min(1, linear) ** 1.6;
}

/** One spirit for a best streak of 2 days, then one more each time the streak doubles. */
export function spiritsFor(bestStreak: number): number {
  return bestStreak < 2 ? 0 : Math.floor(Math.log2(bestStreak));
}

export function sceneFromActivity(activity: Activity): SceneParams {
  const streaks = computeStreaks(activity.days);
  const leafColors = topLanguages(activity)
    .map((l) => (l.color === null ? null : parseHexColor(l.color)))
    .filter((c): c is Rgb => c !== null);
  return {
    seed: activity.login.toLowerCase(),
    growth: growthFor(activity.total),
    leafColors,
    blossoms: Math.min(1, streaks.current / FULL_BLOOM_STREAK),
    spirits: spiritsFor(streaks.best),
    weather: streaks.lastDayCount > 0 ? "clear" : "overcast",
  };
}
