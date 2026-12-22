import { Canvas } from "../../art/canvas.js";
import { bayer4 } from "../../art/dither.js";
import type { Rng } from "../../art/prng.js";
import { P } from "./palette.js";

export const WIDTH = 160;
export const HEIGHT = 120;
export const CENTER_X = 80;
export const CENTER_Y = 50;

export interface Star {
  x: number;
  y: number;
  /** 0 dim, 1 medium, 2 bright. */
  level: 0 | 1 | 2;
}

/** Soft dithered nebula patches over near-black space. */
function backdrop(canvas: Canvas, rng: Rng): void {
  const patches = Array.from({ length: 3 }, () => ({
    x: rng.range(10, 150),
    y: rng.range(8, 100),
    rx: rng.range(28, 46),
    ry: rng.range(14, 24),
  }));
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      let glow = 0;
      for (const p of patches) {
        const d = Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry);
        glow = Math.max(glow, 1 - d);
      }
      let color: number = P.space0;
      if (glow > 0) {
        const level = glow * 1.7;
        if (level > bayer4(x, y) + 0.5) color = P.space3;
        else if (level > bayer4(x, y)) color = P.space2;
      }
      canvas.set(x, y, color);
    }
  }
}

export function placeStars(rng: Rng, count = 70): Star[] {
  return Array.from({ length: count }, () => {
    const roll = rng.float();
    return {
      x: rng.int(1, WIDTH - 2),
      y: rng.int(1, HEIGHT - 2),
      level: roll < 0.7 ? 0 : roll < 0.93 ? 1 : 2,
    };
  });
}

const LEVEL_COLOR = [P.starDim, P.starMid, P.starBright] as const;

export function paintStar(canvas: Canvas, star: Star, bright = star.level): void {
  const color = LEVEL_COLOR[bright];
  canvas.set(star.x, star.y, color);
  if (star.level === 2 && bright === 2) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) canvas.set(star.x + dx, star.y + dy, P.starMid);
  }
}

/** Deep-space backdrop with its fixed stars. Returns the stars so animations can twinkle them. */
export function paintSpace(canvas: Canvas, rng: Rng): Star[] {
  backdrop(canvas, rng.fork("nebula"));
  const stars = placeStars(rng.fork("stars"));
  for (const s of stars) paintStar(canvas, s);
  return stars;
}
