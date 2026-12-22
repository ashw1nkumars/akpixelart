import type { Canvas } from "../../art/canvas.js";
import type { Rng } from "../../art/prng.js";
import type { Activity } from "../../github/index.js";
import { P } from "./palette.js";
import { CENTER_X, CENTER_Y } from "./space.js";

const TAU = Math.PI * 2;
/** How flat the orbits look: the vertical radius is this share of the horizontal one. */
const SQUASH = 0.38;
/** The orbital plane is turned slightly so the system does not look ruled with a spirit level. */
const ROLL = -0.14;
const OUTER_RADIUS = 70;

/** Whole revolutions per loop by age in days: recent days sit on the inner, faster orbits. */
const SPEED_TIERS: readonly (readonly [maxAge: number, revolutions: number])[] = [
  [13, 4],
  [59, 3],
  [159, 2],
  [Infinity, 1],
];

export interface Particle {
  age: number;
  radius: number;
  /** Whole revolutions per loop, so the animation closes exactly. */
  revolutions: number;
  phase: number;
  /** Which language color ramp to use. */
  ramp: number;
  /** 0 dim, 1 mid, 2 bright, from the day's count. */
  level: 0 | 1 | 2;
  /** 0 is one pixel, 1 is 2x2, 2 is a plus shape. */
  size: 0 | 1 | 2;
}

export function levelFor(count: number): 0 | 1 | 2 {
  return count <= 2 ? 0 : count <= 6 ? 1 : 2;
}

export function sizeFor(count: number): 0 | 1 | 2 {
  return count <= 3 ? 0 : count <= 9 ? 1 : 2;
}

export function revolutionsFor(age: number): number {
  return SPEED_TIERS.find(([max]) => age <= max)![1];
}

/** Orbit radius for a day: the newest day is on the innermost orbit, the oldest on the outermost. */
export function radiusFor(age: number, span: number, inner: number): number {
  const share = span <= 0 ? 0 : Math.min(1, age / span);
  return inner + (OUTER_RADIUS - inner) * share ** 0.8;
}

/** One particle per active day. `shares` are the cumulative language shares, ending at 1. */
export function makeParticles(activity: Activity, shares: readonly number[], inner: number, streak: number, rng: Rng): Particle[] {
  const { days } = activity;
  const span = days.length - 1;
  const out: Particle[] = [];
  days.forEach((day, i) => {
    if (day.count <= 0) return;
    const age = span - i;
    const roll = rng.float();
    const boost = age < streak ? 1 : 0;
    out.push({
      age,
      radius: radiusFor(age, span, inner),
      revolutions: revolutionsFor(age),
      phase: rng.float() * TAU,
      ramp: Math.max(0, shares.findIndex((s) => roll <= s)),
      level: Math.min(2, levelFor(day.count) + boost) as 0 | 1 | 2,
      size: sizeFor(day.count),
    });
  });
  return out;
}

export interface OrbitPoint {
  x: number;
  y: number;
  /** In front of the body, as opposed to passing behind it. */
  front: boolean;
}

export function orbitPoint(radius: number, angle: number): OrbitPoint {
  const ex = Math.cos(angle) * radius;
  const ey = Math.sin(angle) * radius * SQUASH;
  return {
    x: CENTER_X + ex * Math.cos(ROLL) - ey * Math.sin(ROLL),
    y: CENTER_Y + ex * Math.sin(ROLL) + ey * Math.cos(ROLL),
    front: Math.sin(angle) > 0,
  };
}

export function paintParticle(canvas: Canvas, p: Particle, ramps: readonly number[][], t: number, front: boolean): void {
  const at = orbitPoint(p.radius, p.phase + TAU * p.revolutions * t);
  if (at.front !== front) return;
  const color = ramps[p.ramp]![p.level]!;
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  if (p.size === 0) {
    canvas.set(x, y, color);
  } else if (p.size === 1) {
    canvas.fillRect(x, y, 2, 2, color);
  } else {
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]] as const) canvas.set(x + dx, y + dy, color);
  }
}

/** Streak length that dims, brightens or fully lights the ring. */
export const STREAK_MID = 7;
export const STREAK_FULL = 30;

/**
 * A ring of rotating dashes just outside the current streak's orbits. It brightens with the
 * streak and gets a second ring once the streak reaches a month.
 */
export function paintStreakRing(canvas: Canvas, streak: number, span: number, inner: number, t: number, front: boolean): void {
  if (streak <= 0) return;
  const color = streak >= STREAK_FULL ? P.streakBright : streak >= STREAK_MID ? P.streakMid : P.streakDim;
  const edge = radiusFor(streak - 1, span, inner) + 2.5;
  const rings = streak >= STREAK_FULL ? [edge, edge + 2] : [edge];
  for (const [i, radius] of rings.entries()) {
    const steps = Math.ceil(radius * 8);
    for (let s = 0; s < steps; s++) {
      const angle = (s / steps) * TAU;
      // Twelve dashes that turn twice per loop, the second ring against the first.
      if (Math.sin(12 * angle + (i === 0 ? -1 : 1) * TAU * 2 * t) < -0.1) continue;
      const at = orbitPoint(radius, angle);
      if (at.front === front) canvas.set(at.x, at.y, color);
    }
  }
}
