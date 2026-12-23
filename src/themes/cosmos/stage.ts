export const STAGE_NAMES = ["dust", "comet", "planet", "star", "black hole"] as const;
export type StageName = (typeof STAGE_NAMES)[number];

/**
 * Contributions at which the body leaves each stage. The values grow by roughly 4.5x per step,
 * so every stage covers about the same width on a log scale: dust below 30, then comet, planet,
 * star, and a black hole from 2700 up.
 */
export const DEFAULT_THRESHOLDS: readonly number[] = [30, 135, 600, 2700];

/** Parses "30,135,600,2700": four whole numbers, each larger than the one before. */
export function parseThresholds(text: string): number[] {
  const parts = text.split(",").map((s) => s.trim());
  const values = parts.map((s) => (/^\d+$/.test(s) ? Number(s) : Number.NaN));
  const ok = values.length === STAGE_NAMES.length - 1 && values.every((v, i) => v >= 1 && (i === 0 || v > values[i - 1]!));
  if (!ok) throw new RangeError("thresholds must be four increasing whole numbers such as 30,135,600,2700");
  return values;
}

/** Index into STAGE_NAMES for a year's total contributions. */
export function stageIndex(total: number, thresholds: readonly number[] = DEFAULT_THRESHOLDS): number {
  let stage = 0;
  for (const limit of thresholds) if (total >= limit) stage++;
  return stage;
}

export function stageName(total: number, thresholds: readonly number[] = DEFAULT_THRESHOLDS): StageName {
  return STAGE_NAMES[stageIndex(total, thresholds)]!;
}
