import type { Rgb } from "../gif/index.js";

/** Reads "#rrggbb" (the hash is optional), as GitHub reports language colors. */
export function parseHexColor(hex: string): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const n = parseInt(match[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
