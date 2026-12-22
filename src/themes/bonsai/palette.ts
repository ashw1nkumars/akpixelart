import type { Rgb } from "../../gif/index.js";

export type Weather = "clear" | "overcast";

/** Palette slots that never change. Leaf ramps follow from `LEAF`, three shades per language. */
export const C = {
  SKY0: 0,
  SKY1: 1,
  SKY2: 2,
  SKY3: 3,
  SUN: 4,
  SUN_GLOW: 5,
  CLOUD: 6,
  CLOUD_SHADE: 7,
  HILL_FAR: 8,
  HILL_NEAR: 9,
  SHELF_LIGHT: 10,
  SHELF_MID: 11,
  SHELF_DARK: 12,
  POT_LIGHT: 13,
  POT_MID: 14,
  POT_DARK: 15,
  SOIL: 16,
  SOIL_LIGHT: 17,
  MOSS: 18,
  TRUNK_LIGHT: 19,
  TRUNK_MID: 20,
  TRUNK_DARK: 21,
  SPIRIT: 22,
  SPIRIT_SHADE: 23,
  SPIRIT_EYE: 24,
  PETAL: 25,
  PETAL_LIGHT: 26,
  LEAF: 27,
} as const;

export const MAX_LEAF_GROUPS = 3;
export const LEAF_DARK = 0;
export const LEAF_MID = 1;
export const LEAF_LIGHT = 2;

export function leafColor(group: number, shade: number): number {
  return C.LEAF + group * 3 + shade;
}

/** Leaf hues are pulled this far toward green so every language still reads as foliage. */
const GREEN_HUE = 110;
const GREEN_PULL = 0.45;
const FALLBACK_LEAF: Rgb = [84, 150, 74];

function hex(value: string): Rgb {
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** Three leaf shades from a language color: hue pulled toward green, saturation kept in a pleasant band. */
export function leafRamp(base: Rgb): [Rgb, Rgb, Rgb] {
  const [hue, s] = rgbToHsl(base);
  const toGreen = ((GREEN_HUE - hue + 540) % 360) - 180;
  const h = hue + toGreen * GREEN_PULL;
  const sat = Math.min(0.62, Math.max(0.4, s));
  return [hslToRgb(h + 12, sat, 0.22), hslToRgb(h, sat, 0.37), hslToRgb(h - 16, sat * 0.95, 0.55)];
}

const SKY: Record<Weather, Rgb[]> = {
  clear: [hex("#6fa8d6"), hex("#94c2e4"), hex("#b9d9ee"), hex("#e3eedd")],
  overcast: [hex("#7d8793"), hex("#98a1ab"), hex("#b4bbc3"), hex("#cfd3d6")],
};

const WEATHER_COLORS: Record<Weather, Rgb[]> = {
  // sun, sun glow, cloud, cloud shade, far hills, near hills
  clear: [hex("#fff3b0"), hex("#fde58f"), hex("#ffffff"), hex("#d6e4ee"), hex("#a9c7d6"), hex("#8fb59a")],
  overcast: [hex("#cfd3d6"), hex("#cfd3d6"), hex("#b5bbc2"), hex("#8e97a1"), hex("#9aa8b3"), hex("#7f9488")],
};

const FIXED: Rgb[] = [
  hex("#c9955a"), hex("#a8733f"), hex("#7a4f2b"), // shelf
  hex("#6fa5a8"), hex("#3f7a86"), hex("#2b5461"), // pot
  hex("#4a3626"), hex("#6b5038"), hex("#5f8f4a"), // soil, moss
  hex("#a37a55"), hex("#7a5538"), hex("#4f3524"), // trunk
  hex("#f6f3ea"), hex("#c4c7cc"), hex("#20242c"), // spirit
  hex("#f4a6c0"), hex("#fde0ea"), // petals
];

/** One palette for a scene: fixed slots, weather-dependent slots, then up to three leaf ramps. */
export function buildPalette(weather: Weather, leafColors: readonly Rgb[]): Rgb[] {
  const colors = leafColors.length > 0 ? leafColors.slice(0, MAX_LEAF_GROUPS) : [FALLBACK_LEAF];
  const palette: Rgb[] = [...SKY[weather], ...WEATHER_COLORS[weather], ...FIXED];
  for (let g = 0; g < MAX_LEAF_GROUPS; g++) palette.push(...leafRamp(colors[g % colors.length]!));
  return palette;
}
