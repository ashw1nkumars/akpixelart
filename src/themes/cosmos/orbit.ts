import type { Activity } from "../../github/index.js";
import { Rng } from "../../art/prng.js";
import { CENTER_X, CENTER_Y } from "./field.js";

const TAU = Math.PI * 2;
/** How flat the orbits look: the vertical radius is this share of the horizontal one. */
export const SQUASH = 0.38;
/** The orbital plane is turned slightly so the system does not look ruled with a spirit level. */
export const ROLL = -0.14;
export const OUTER_RADIUS = 212;
/** Days per orbit lane: orbits sit on a few evenly spaced lanes so they read as bands. */
export const LANE_DAYS = 122;
/** Innermost orbit per stage, in pixels, clear of each body. */
export const INNER_ORBIT = [50, 100, 156, 120, 164] as const;
/** Brightness of an orbit lane at rest, and the largest summed bump height on top of it. */
export const LANE_BASE = 0.43;
/** Largest summed bump height, so a busy year reads as bright bands and not a blob. */
export const BUMP_CAP = 0.3;
/** A bump is a thin streak: narrow across its orbit, longer along it. */
export const BUMP_ACROSS = 6;
export const BUMP_ALONG = 13;

export interface Particle {
  age: number;
  radius: number;
  /** Whole revolutions per loop, so the animation closes exactly. */
  revolutions: number;
  phase: number;
  height: number;
}

export function laneFor(age: number): number {
  return Math.floor(age / LANE_DAYS);
}

/** Whole revolutions per loop by lane: recent days sit on the inner, faster orbits. */
export function revolutionsFor(age: number): number {
  const lane = laneFor(age);
  return lane === 0 ? 4 : lane === 1 ? 2 : 1;
}

/** Orbit radius of a day's lane: the newest days are on the innermost lane. */
export function radiusFor(age: number, span: number, inner: number): number {
  const lanes = Math.max(1, laneFor(span));
  return inner + ((OUTER_RADIUS - inner) * Math.min(laneFor(age), lanes)) / lanes;
}

/** Height of a day's bump from its contribution count: 0.2 for one contribution up to 0.65. */
export function heightFor(count: number): number {
  return 0.2 + 0.45 * Math.min(1, (count - 1) / 11);
}

export function makeParticles(activity: Activity, inner: number, rng: Rng): Particle[] {
  const span = activity.days.length - 1;
  const out: Particle[] = [];
  activity.days.forEach((day, i) => {
    if (day.count <= 0) return;
    const age = span - i;
    out.push({
      age,
      radius: radiusFor(age, span, inner),
      revolutions: revolutionsFor(age),
      phase: rng.float() * TAU,
      height: heightFor(day.count),
    });
  });
  return out;
}

export function orbitPoint(radius: number, angle: number): { x: number; y: number } {
  const ex = Math.cos(angle) * radius;
  const ey = Math.sin(angle) * radius * SQUASH;
  return {
    x: CENTER_X + ex * Math.cos(ROLL) - ey * Math.sin(ROLL),
    y: CENTER_Y + ex * Math.sin(ROLL) + ey * Math.cos(ROLL),
  };
}

export function particleAt(p: Particle, t: number): { x: number; y: number } {
  return orbitPoint(p.radius, p.phase + TAU * p.revolutions * t);
}

/** Unit vector along the orbit at the particle's position. */
export function tangentAt(p: Particle, t: number): { x: number; y: number } {
  const angle = p.phase + TAU * p.revolutions * t;
  const a = orbitPoint(p.radius, angle - 0.01);
  const b = orbitPoint(p.radius, angle + 0.01);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}
