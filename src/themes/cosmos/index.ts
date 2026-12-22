import { Canvas } from "../../art/canvas.js";
import { parseHexColor } from "../../art/color.js";
import { Rng } from "../../art/prng.js";
import type { Rgb } from "../../gif/index.js";
import { computeStreaks, topLanguages } from "../../github/index.js";
import type { Theme } from "../theme.js";
import { paintBody, STAGE_NAMES } from "./bodies.js";
import { particlePalette } from "./palette.js";
import { makeParticles, paintParticle, paintStreakRing } from "./particles.js";
import { paintReadout } from "./readout.js";
import { HEIGHT, paintSpace, paintStar, WIDTH, type Star } from "./space.js";
import { stageIndex } from "./stage.js";

export const FRAMES = 48;
const FRAME_DELAY_MS = 90;
const TAU = Math.PI * 2;
// Particles keep clear of the body: the innermost orbit per stage, in pixels.
const INNER_ORBIT = [14, 16, 32, 26, 40] as const;

interface Twinkle {
  star: Star;
  cycles: number;
  phase: number;
}

export const cosmos: Theme = {
  name: "cosmos",
  description: "A body that evolves from dust to comet, planet, star and black hole, orbited by your days.",
  render(activity, options) {
    const rng = new Rng(`cosmos:${activity.login.toLowerCase()}`);
    const stage = stageIndex(activity.total, options?.thresholds);
    const streaks = computeStreaks(activity.days);
    const inner = INNER_ORBIT[stage]!;
    const span = activity.days.length - 1;

    const languages = topLanguages(activity);
    const colored = languages.filter((l) => l.color !== null && parseHexColor(l.color) !== null);
    const { colors, ramps } = particlePalette(colored.map((l) => parseHexColor(l.color!) as Rgb));
    const totalSize = colored.reduce((sum, l) => sum + l.size, 0);
    let running = 0;
    const shares = colored.length > 0 ? colored.map((l) => (running += l.size / totalSize)) : [1];
    const particles = makeParticles(activity, shares, inner, streaks.current, rng.fork("particles"));
    // Oldest first so the newest, brightest days land on top.
    particles.sort((a, b) => b.age - a.age);

    const base = new Canvas(WIDTH, HEIGHT);
    const stars = paintSpace(base, rng.fork("space"));
    const twinkling = rng.fork("twinkle");
    const twinklers: Twinkle[] = stars
      .filter((s) => s.level > 0)
      .map((star) => ({ star, cycles: twinkling.int(1, 3), phase: twinkling.float() * TAU }));

    const frames = Array.from({ length: FRAMES }, (_, frame) => {
      const t = frame / FRAMES;
      const canvas = new Canvas(WIDTH, HEIGHT);
      canvas.pixels.set(base.pixels);
      for (const w of twinklers) {
        if (Math.sin(TAU * w.cycles * t + w.phase) > 0.75) paintStar(canvas, w.star, (w.star.level - 1) as 0 | 1);
      }
      paintStreakRing(canvas, streaks.current, span, inner, t, false);
      for (const p of particles) paintParticle(canvas, p, ramps, t, false);
      paintBody(canvas, rng.fork("body"), stage, t);
      paintStreakRing(canvas, streaks.current, span, inner, t, true);
      for (const p of particles) paintParticle(canvas, p, ramps, t, true);
      paintReadout(canvas, STAGE_NAMES[stage]!.toUpperCase(), stage, activity.total);
      return canvas.pixels;
    });
    return { width: WIDTH, height: HEIGHT, palette: colors, frames, delayMs: FRAME_DELAY_MS };
  },
};
