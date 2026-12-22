import { Canvas } from "../../art/canvas.js";
import { C, type Weather } from "./palette.js";
import type { Rng } from "../../art/prng.js";

export const WIDTH = 160;
export const HEIGHT = 120;
export const CENTER_X = 80;
/** Row where the soil surface sits inside the pot. */
export const SOIL_Y = 88;
const TABLE_TOP = 96;

const BAYER = [0, 2, 3, 1];

function bayer(x: number, y: number): number {
  return (BAYER[(y & 1) * 2 + (x & 1)]! + 0.5) / 4;
}

function sky(canvas: Canvas): void {
  const bands = 4;
  for (let y = 0; y < TABLE_TOP; y++) {
    const v = (y / TABLE_TOP) * (bands - 1);
    const base = Math.min(bands - 2, Math.floor(v));
    // Dither only near the edge between two bands; the middle of a band stays flat.
    const frac = Math.min(1, Math.max(0, (v - base - 0.4) / 0.2));
    for (let x = 0; x < WIDTH; x++) canvas.set(x, y, C.SKY0 + base + (frac > bayer(x, y) ? 1 : 0));
  }
}

function sun(canvas: Canvas, x: number, y: number): void {
  for (let j = -9; j <= 9; j++) {
    for (let i = -9; i <= 9; i++) {
      const d = Math.hypot(i, j);
      if (d > 5.5 && d < 9 && (d - 5.5) / 3.5 < bayer(x + i, y + j) * 0.7) canvas.set(x + i, y + j, C.SUN_GLOW);
    }
  }
  canvas.disc(x, y, 5, C.SUN);
}

function cloud(canvas: Canvas, rng: Rng, cx: number, cy: number, size: number, overcast: boolean): void {
  const puffs = 4 + Math.floor(size / 4);
  const spots: [number, number, number][] = [];
  for (let i = 0; i < puffs; i++) {
    spots.push([cx + (i - puffs / 2) * size * 0.55 + rng.range(-2, 2), cy + rng.range(-2, 1), size * rng.range(0.45, 0.8)]);
  }
  if (overcast) for (const [x, y, r] of spots) canvas.ellipse(x, y + 2, r, r * 0.6, C.CLOUD_SHADE);
  for (const [x, y, r] of spots) canvas.ellipse(x, y, r, r * 0.6, C.CLOUD);
}

function hills(canvas: Canvas, rng: Rng): void {
  const layers: [number, number, number][] = [
    [C.HILL_FAR, 74, 6],
    [C.HILL_NEAR, 82, 5],
  ];
  for (const [color, base, amp] of layers) {
    const p1 = rng.range(0, 6.28);
    const p2 = rng.range(0, 6.28);
    const f1 = rng.range(0.025, 0.045);
    const f2 = rng.range(0.07, 0.1);
    for (let x = 0; x < WIDTH; x++) {
      const top = Math.round(base - amp * (0.7 * Math.sin(x * f1 + p1) + 0.3 * Math.sin(x * f2 + p2)));
      for (let y = top; y < TABLE_TOP; y++) canvas.set(x, y, color);
    }
  }
}

function table(canvas: Canvas, rng: Rng): void {
  canvas.fillRect(0, TABLE_TOP, WIDTH, 10, C.SHELF_LIGHT);
  canvas.fillRect(0, TABLE_TOP + 10, WIDTH, HEIGHT - TABLE_TOP - 10, C.SHELF_MID);
  canvas.fillRect(0, TABLE_TOP + 10, WIDTH, 1, C.SHELF_DARK);
  for (let x = 0; x < WIDTH; x++) if (rng.chance(0.08)) canvas.set(x, TABLE_TOP + rng.int(1, 8), C.SHELF_MID);
  for (let i = 0; i < 40; i++) {
    const x = rng.int(0, WIDTH - 6);
    const y = rng.int(TABLE_TOP + 12, HEIGHT - 1);
    canvas.fillRect(x, y, rng.int(3, 8), 1, C.SHELF_DARK);
  }
  canvas.fillRect(0, HEIGHT - 1, WIDTH, 1, C.SHELF_DARK);
}

function pot(canvas: Canvas): void {
  const left = CENTER_X - 21;
  const rimTop = SOIL_Y + 1;
  canvas.ellipse(CENTER_X, TABLE_TOP + 6, 22, 3, C.SHELF_DARK);
  // Body narrows toward the base, one pixel per row on each side.
  for (let row = 0; row < 11; row++) {
    const inset = row < 3 ? 0 : Math.floor((row - 2) / 3);
    const y = rimTop + row;
    canvas.fillRect(left + inset, y, 42 - inset * 2, 1, C.POT_MID);
    canvas.set(left + inset, y, C.POT_LIGHT);
    canvas.set(left + inset + 1, y, C.POT_LIGHT);
    canvas.set(left + 41 - inset, y, C.POT_DARK);
    canvas.set(left + 40 - inset, y, C.POT_DARK);
  }
  canvas.fillRect(left - 1, rimTop, 44, 3, C.POT_LIGHT);
  canvas.fillRect(left - 1, rimTop + 2, 44, 1, C.POT_DARK);
  canvas.fillRect(left + 3, rimTop + 6, 36, 1, C.POT_DARK);
  canvas.fillRect(left + 6, TABLE_TOP + 4, 4, 2, C.POT_DARK);
  canvas.fillRect(left + 32, TABLE_TOP + 4, 4, 2, C.POT_DARK);
}

function soil(canvas: Canvas, rng: Rng): void {
  canvas.ellipse(CENTER_X, SOIL_Y, 20, 2, C.SOIL);
  for (let i = 0; i < 26; i++) {
    const x = CENTER_X + rng.int(-18, 18);
    const y = SOIL_Y + rng.int(-1, 1);
    canvas.set(x, y, rng.chance(0.55) ? C.MOSS : C.SOIL_LIGHT);
  }
}

/** Everything behind the tree: sky, weather, hills, the table, the pot and its soil. */
export function paintStage(canvas: Canvas, rng: Rng, weather: Weather): void {
  sky(canvas);
  if (weather === "clear") {
    sun(canvas, 132, 20);
    cloud(canvas, rng.fork("cloud-a"), 34, 24, 9, false);
    cloud(canvas, rng.fork("cloud-b"), 100, 42, 7, false);
  } else {
    cloud(canvas, rng.fork("cloud-a"), 30, 20, 11, true);
    cloud(canvas, rng.fork("cloud-b"), 94, 14, 13, true);
    cloud(canvas, rng.fork("cloud-c"), 134, 36, 10, true);
  }
  hills(canvas, rng.fork("hills"));
  table(canvas, rng.fork("table"));
  pot(canvas);
  soil(canvas, rng.fork("soil"));
}
