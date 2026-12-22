import type { Canvas } from "../../art/canvas.js";
import { bayer4 } from "../../art/dither.js";
import type { Rng } from "../../art/prng.js";
import { P } from "./palette.js";
import { CENTER_X as CX, CENTER_Y as CY } from "./space.js";

export const STAGE_NAMES = ["dust", "comet", "planet", "star", "black hole"] as const;
export type StageName = (typeof STAGE_NAMES)[number];

const TAU = Math.PI * 2;

/** Light comes from the upper left for every lit body. */
const LIGHT = normalize([-0.55, -0.6, 0.58]);

function normalize(v: number[]): number[] {
  const n = Math.hypot(v[0]!, v[1]!, v[2]!);
  return v.map((c) => c / n);
}

/** Pixel-wide soft glow: dither toward `color` with a density that fades with distance. */
function glow(canvas: Canvas, cx: number, cy: number, inner: number, outer: number, color: number, strength = 1): void {
  const reach = Math.ceil(outer);
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const d = Math.hypot(x, y);
      if (d < inner || d > outer) continue;
      const density = (1 - (d - inner) / (outer - inner)) ** 1.6 * strength;
      if (density > bayer4(cx + x, cy + y)) canvas.set(cx + x, cy + y, color);
    }
  }
}

/** A speck of dust: a tiny warm core with a few motes drifting nearby. */
function dust(canvas: Canvas, rng: Rng, t: number): void {
  const pulse = 0.8 + 0.2 * Math.sin(TAU * 2 * t);
  glow(canvas, CX, CY, 1, 8, P.dust0, pulse);
  glow(canvas, CX, CY, 1, 5, P.dust1, 0.8 * pulse);
  canvas.fillRect(CX - 1, CY - 1, 3, 3, P.dust2);
  canvas.set(CX - 1, CY - 1, P.dust3);
  canvas.set(CX, CY, P.dust3);
  for (let i = 0; i < 9; i++) {
    const angle = rng.range(0, TAU) + TAU * t;
    const dist = rng.range(7, 17);
    canvas.set(CX + Math.cos(angle) * dist, CY + Math.sin(angle) * dist * 0.7, i < 3 ? P.dust2 : P.dust0);
  }
}

/** A comet: a bright icy head with a straight blue ion tail and a curved golden dust tail. */
function comet(canvas: Canvas, rng: Rng, t: number): void {
  const length = 54;
  const dirX = Math.cos(-0.62);
  const dirY = Math.sin(-0.62);
  const normX = -dirY;
  const normY = dirX;
  const tail = (colors: number[], width: number, curve: number, spread: number, reach: number): void => {
    for (let t = 2; t < reach; t++) {
      const fade = 1 - t / reach;
      const w = width * (0.35 + 0.65 * fade) + 0.4;
      for (let d = -w; d <= w; d += 0.5) {
        const px = CX + dirX * t + normX * d + curve * t * t * 0.01 * normX;
        const py = CY + dirY * t + normY * d + curve * t * t * 0.01 * normY;
        const strength = fade ** 1.2 * (1 - Math.abs(d) / (w + 0.6)) + (rng.float() - 0.5) * spread;
        const pick = strength > 0.62 ? 0 : strength > 0.4 ? 1 : strength > 0.2 ? 2 : -1;
        if (pick < 0 || strength < 0.2 + bayer4(Math.round(px), Math.round(py)) * 0.25) continue;
        canvas.set(px, py, colors[pick]!);
      }
    }
  };
  tail([P.tail2, P.tail1, P.tail0], 5, 3.2, 0.1, length * 0.85);
  tail([P.ice3, P.ice2, P.ice1], 3, 0, 0.08, length);
  const pulse = 0.85 + 0.15 * Math.sin(TAU * 2 * t);
  glow(canvas, CX, CY, 2, 9, P.ice1, pulse);
  glow(canvas, CX, CY, 2, 6, P.ice2, pulse);
  canvas.disc(CX, CY, 3, P.ice3);
  canvas.set(CX + 2, CY + 2, P.ice2);
  canvas.set(CX + 2, CY + 1, P.ice2);
  canvas.set(CX + 1, CY + 2, P.ice2);
  canvas.disc(CX - 1, CY - 1, 1, P.ice4);
  for (let i = 0; i < 6; i++) {
    const t = rng.range(6, length * 0.9);
    canvas.set(CX + dirX * t + rng.range(-4, 4), CY + dirY * t + rng.range(-4, 4), P.ice4);
  }
}

interface Band {
  light: number;
  mid: number;
  dark: number;
}

const BANDS: Band[] = [
  { light: P.cream, mid: P.creamMid, dark: P.creamDark },
  { light: P.tan, mid: P.tanMid, dark: P.tanDark },
  { light: P.rust, mid: P.rustMid, dark: P.rustDark },
  { light: P.umber, mid: P.umberMid, dark: P.umberDark },
];
const BAND_ORDER = [0, 1, 0, 2, 1, 3, 2, 1, 0, 1, 2, 3];

function ring(canvas: Canvas, radius: number, front: boolean): void {
  const tilt = -0.2;
  const flatten = 0.27;
  for (let y = -16; y <= 16; y++) {
    for (let x = -34; x <= 34; x++) {
      const ry = y - x * tilt * 0.45;
      const rad = Math.hypot(x, ry / flatten);
      if (rad < radius + 3 || rad > radius + 15) continue;
      if (rad > radius + 8.5 && rad < radius + 10) continue;
      const onFront = ry > 0;
      if (onFront !== front) continue;
      const color = rad < radius + 8.5 ? P.ringLight : rad < radius + 13 ? P.ringMid : P.ringDark;
      canvas.set(CX + x, CY + y, color);
    }
  }
}

/** A banded gas giant with a ring, shaded from the upper left. */
function planet(canvas: Canvas, rng: Rng, t: number): void {
  const r = 13;
  const phase = rng.range(0, 6);
  ring(canvas, r, false);
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r + 0.4) continue;
      const nx = x / r;
      const ny = y / r;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const lat = ny * 0.97 + nx * 0.22;
      const wobble = Math.sin(nx * 5 + phase + TAU * t) * 0.05 + Math.sin(nx * 11 + ny * 3) * 0.02;
      const slot = Math.floor(((lat + wobble + 1) / 2) * BAND_ORDER.length);
      const band = BANDS[BAND_ORDER[Math.min(BAND_ORDER.length - 1, Math.max(0, slot))]!]!;
      const lit = nx * LIGHT[0]! + ny * LIGHT[1]! + nz * LIGHT[2]!;
      const level = lit + (bayer4(CX + x, CY + y) - 0.5) * 0.22;
      let color = level > 0.45 ? band.light : level > 0.08 ? band.mid : band.dark;
      if (d > r - 1 && lit > 0.2) color = P.atmosphere;
      canvas.set(CX + x, CY + y, color);
    }
  }
  ring(canvas, r, true);
}

/** A sun: limb-darkened granulating disc, a dithered corona and four diffraction spikes. */
function star(canvas: Canvas, rng: Rng, t: number): void {
  const r = 13;
  const pulse = 0.9 + 0.1 * Math.sin(TAU * 2 * t);
  const flare = Math.round(3 * Math.sin(TAU * 2 * t));
  glow(canvas, CX, CY, r - 1, r + 17, P.coronaFaint, pulse);
  glow(canvas, CX, CY, r - 1, r + 11, P.coronaRed, pulse);
  glow(canvas, CX, CY, r - 1, r + 6, P.coronaOrange, pulse);
  for (const [dx, dy, len] of [[1, 0, 38], [-1, 0, 38], [0, 1, 30], [0, -1, 30]] as const) {
    const reach = len + flare;
    for (let t = r; t < reach; t++) {
      const fade = 1 - (t - r) / (reach - r);
      const color = fade > 0.6 ? P.sunYellow : fade > 0.3 ? P.sunOrange : P.coronaOrange;
      if (fade > 0.15 + bayer4(CX + dx * t, CY + dy * t) * 0.3) canvas.set(CX + dx * t, CY + dy * t, color);
    }
  }
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    for (let k = r; k < r + 11; k++) if (k < r + 4 || k % 2 === 0) canvas.set(CX + dx * k * 0.72, CY + dy * k * 0.72, P.sunOrange);
  }
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y) / r;
      if (d > 1.03) continue;
      const u = rng.float();
      // Each pixel shimmers on its own phase, twice per loop.
      const grain = (u - 0.5) * 0.24 + 0.09 * Math.sin(TAU * 2 * t + u * TAU);
      const heat = 1 - d * d * 0.85 + grain;
      const color = heat > 0.78 ? P.sunWhite : heat > 0.5 ? P.sunYellow : heat > 0.25 ? P.sunOrange : P.sunRed;
      canvas.set(CX + x, CY + y, color);
    }
  }
}

/**
 * A black hole: a dark disc, a bright accretion disc seen at a slant that passes in front of it,
 * and a thin arc of lensed light hugging the top.
 */
function blackHole(canvas: Canvas, t: number): void {
  const r = 11;
  const flatten = 0.26;
  const hotness = (rad: number, x: number, ry: number): number => {
    // The approaching side (left) runs hotter; three bright lobes circle the disc twice per loop.
    const boost = x < 0 ? 0.08 : -0.06;
    const swirl = 0.13 * Math.sin(3 * Math.atan2(ry / flatten, x) - TAU * 2 * t);
    return 1 - (rad - 13) / 20 + boost + swirl;
  };
  const accretion = (front: boolean): void => {
    for (let y = -14; y <= 14; y++) {
      for (let x = -34; x <= 34; x++) {
        const ry = y + x * 0.1;
        const rad = Math.hypot(x, ry / flatten);
        if (rad < 13 || rad > 33) continue;
        if ((ry > 0) !== front) continue;
        const h = hotness(rad, x, ry) + (bayer4(CX + x, CY + y) - 0.5) * 0.18;
        const color = h > 0.85 ? P.hot0 : h > 0.65 ? P.hot1 : h > 0.45 ? P.hot2 : h > 0.25 ? P.hot3 : h > 0.08 ? P.hot4 : P.hot5;
        if (h > 0.02) canvas.set(CX + x, CY + y, color);
      }
    }
  };
  accretion(false);
  canvas.disc(CX, CY, r, P.hole);
  canvas.set(CX, CY - r, P.holeRim);
  // Lensing: the far side of the disc bent over the top of the hole.
  for (let a = 0; a < 360; a += 1) {
    const rad = (a * Math.PI) / 180;
    const upper = Math.sin(rad) < -0.15;
    if (!upper) continue;
    const reach = r + 2;
    canvas.set(CX + Math.cos(rad) * reach, CY + Math.sin(rad) * reach, Math.abs(Math.cos(rad)) < 0.6 ? P.hot0 : P.hot1);
    canvas.set(CX + Math.cos(rad) * (reach + 1), CY + Math.sin(rad) * (reach + 1), Math.abs(Math.cos(rad)) < 0.5 ? P.hot2 : P.hot3);
  }
  accretion(true);
}

/** Paints the body for a stage at loop position `t` in [0, 1); every motion repeats a whole number of times per loop. */
export function paintBody(canvas: Canvas, rng: Rng, stage: number, t = 0): void {
  switch (stage) {
    case 0:
      return dust(canvas, rng, t);
    case 1:
      return comet(canvas, rng, t);
    case 2:
      return planet(canvas, rng, t);
    case 3:
      return star(canvas, rng, t);
    default:
      return blackHole(canvas, t);
  }
}
