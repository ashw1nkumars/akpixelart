import { Canvas } from "../../art/canvas.js";
import { C, LEAF_DARK, LEAF_LIGHT, LEAF_MID, leafColor } from "./palette.js";
import type { Rng } from "../../art/prng.js";
import type { Limb, Pad, Pt } from "./tree.js";


/** Trunk and branches, lit from the upper left: light edge, mid body, dark edge. */
export function paintLimb(canvas: Canvas, rng: Rng, limb: Limb): void {
  const { points } = limb;
  const radiusAt = (t: number) => limb.startRadius + (limb.endRadius - limb.startRadius) * t;
  const stamps: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      stamps.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, r: radiusAt((i + f) / (points.length - 1)) });
    }
  }
  for (const pass of [C.TRUNK_DARK, C.TRUNK_MID, C.TRUNK_LIGHT] as const) {
    const shift = pass === C.TRUNK_DARK ? 0 : pass === C.TRUNK_MID ? 0.7 : 1.4;
    const shrink = pass === C.TRUNK_DARK ? 0 : pass === C.TRUNK_MID ? 0.6 : 1.1;
    for (const s of stamps) {
      const r = Math.max(0.4, s.r - shrink);
      if (r <= 0.5) canvas.set(s.x - shift * 0.5, s.y, pass);
      else canvas.ellipse(s.x - shift, s.y, r, Math.max(r, 0.5), pass);
    }
  }
  if (limb.startRadius > 2.5) {
    const base = points[0]!;
    for (const side of [-1, 1]) {
      canvas.ellipse(base.x + side * (limb.startRadius + 1.5), base.y, 2.5, 1, C.TRUNK_DARK);
      canvas.set(base.x + side * (limb.startRadius + 0.5), base.y - 1, C.TRUNK_MID);
    }
    for (let i = 0; i < 4; i++) canvas.set(base.x + rng.int(-1, 1) * limb.startRadius * 0.6, base.y - rng.int(1, 8), C.TRUNK_DARK);
  }
}

function blobs(rng: Rng, pad: Pad): { x: number; y: number; r: number }[] {
  const count = 5 + Math.round(pad.rx / 2.2);
  const out = [{ x: pad.cx, y: pad.cy, r: pad.ry }];
  for (let i = 0; i < count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = Math.sqrt(rng.float());
    out.push({
      x: pad.cx + Math.cos(angle) * (pad.rx - pad.ry * 0.6) * dist,
      y: pad.cy + Math.sin(angle) * pad.ry * 0.45 * dist,
      r: pad.ry * rng.range(0.55, 0.9),
    });
  }
  return out;
}

/** A foliage pad: dark silhouette, a lit mid layer on top, light tufts at the upper left. */
export function paintPad(canvas: Canvas, rng: Rng, pad: Pad): void {
  const dark = leafColor(pad.group, LEAF_DARK);
  const mid = leafColor(pad.group, LEAF_MID);
  const light = leafColor(pad.group, LEAF_LIGHT);
  const parts = blobs(rng, pad);
  for (const b of parts) canvas.disc(b.x, b.y, b.r, dark);
  for (const b of parts) canvas.disc(b.x - 1, b.y - 1.5, Math.max(1, b.r - 1.2), mid);
  // Re-darken the belly so the underside keeps a shadow edge.
  for (const b of parts) {
    for (let x = Math.floor(b.x - b.r); x <= Math.ceil(b.x + b.r); x++) {
      const y = Math.round(b.y + b.r - 0.5);
      if (canvas.get(x, y) === mid && Math.hypot(x - b.x, b.r - 0.5) < b.r) canvas.set(x, y, dark);
    }
  }
  for (const b of parts) {
    if (b.r < 2) continue;
    canvas.disc(b.x - 2, b.y - 2.6, Math.max(0.6, b.r - 2.6), light);
  }
  const texture = Math.round(pad.rx * pad.ry * 0.35);
  for (let i = 0; i < texture; i++) {
    const x = Math.round(pad.cx + rng.range(-pad.rx, pad.rx));
    const y = Math.round(pad.cy + rng.range(-pad.ry, pad.ry * 0.7));
    const here = canvas.get(x, y);
    if (here === mid) canvas.set(x, y, rng.chance(0.55) ? light : dark);
    else if (here === light && rng.chance(0.3)) canvas.set(x, y, mid);
  }
}

/** A spirit: round white head with hollow dark eyes and mouth. `tilt` leans the head by a pixel. */
export function paintSpirit(canvas: Canvas, at: Pt, tilt: -1 | 0 | 1, blink = false): void {
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  canvas.fillRect(x - 1, y - 3, 3, 3, C.SPIRIT);
  canvas.fillRect(x + 1, y - 3, 1, 3, C.SPIRIT_SHADE);
  const hx = x + tilt;
  const hy = y - 9;
  canvas.ellipse(hx, hy + 2, 4, 3, C.SPIRIT);
  canvas.fillRect(hx + 3, hy + 1, 1, 3, C.SPIRIT_SHADE);
  canvas.fillRect(hx - 2, hy + 5, 5, 1, C.SPIRIT_SHADE);
  const eyeHeight = blink ? 1 : 2;
  canvas.fillRect(hx - 2, hy + 3 - eyeHeight, 1, eyeHeight, C.SPIRIT_EYE);
  canvas.fillRect(hx + 1, hy + 3 - eyeHeight, 1, eyeHeight, C.SPIRIT_EYE);
  canvas.set(hx, hy + 4, C.SPIRIT_EYE);
}

export interface Blossom {
  x: number;
  y: number;
  /** Height of the pad it grows on, so it can follow that pad's sway. */
  swayY: number;
  extra: boolean;
}

export function placeBlossoms(rng: Rng, pads: readonly Pad[], amount: number): Blossom[] {
  const total = pads.reduce((sum, p) => sum + p.rx * p.ry, 0);
  const count = Math.round(Math.min(1, Math.max(0, amount)) * total * 0.07);
  const out: Blossom[] = [];
  for (let i = 0; i < count; i++) {
    let roll = rng.range(0, total);
    const pad = pads.find((p) => (roll -= p.rx * p.ry) <= 0) ?? pads[0]!;
    const angle = rng.range(0, Math.PI * 2);
    const dist = Math.sqrt(rng.range(0.1, 0.8));
    out.push({
      x: Math.round(pad.cx + Math.cos(angle) * pad.rx * dist),
      y: Math.round(pad.cy + Math.min(0.2, Math.sin(angle)) * pad.ry * dist),
      swayY: pad.cy,
      extra: rng.chance(0.5),
    });
  }
  return out;
}

export function paintBlossom(canvas: Canvas, blossom: Blossom, dx: number): void {
  const x = Math.round(blossom.x + dx);
  canvas.set(x, blossom.y, C.PETAL);
  canvas.set(x + 1, blossom.y, C.PETAL_LIGHT);
  if (blossom.extra) canvas.set(x, blossom.y + 1, C.PETAL);
}

/** A petal or leaf drifting down once per loop. */
export interface Faller {
  x: number;
  fromY: number;
  toY: number;
  drift: number;
  phase: number;
  color: number;
  petal: boolean;
}

const VISIBLE_SHARE = 0.85;

export function paintFaller(canvas: Canvas, f: Faller, t: number): void {
  const u = (t + f.phase) % 1;
  if (u > VISIBLE_SHARE) return;
  const v = u / VISIBLE_SHARE;
  const x = Math.round(f.x + f.drift * Math.sin(v * Math.PI * 3));
  const y = Math.round(f.fromY + (f.toY - f.fromY) * v);
  canvas.set(x, y, f.color);
  if (f.petal && Math.floor(v * 7) % 2 === 0) canvas.set(x + 1, y, C.PETAL_LIGHT);
}
