import { Canvas } from "../../art/canvas.js";
import { Rng } from "../../art/prng.js";
import type { Theme } from "../theme.js";
import { paintBody } from "./bodies.js";
import { BASE_COLORS } from "./palette.js";
import { HEIGHT, paintSpace, WIDTH } from "./space.js";
import { stageIndex } from "./stage.js";

export const cosmos: Theme = {
  name: "cosmos",
  description: "A body that evolves from dust to comet, planet, star and black hole as your year grows.",
  render(activity, options) {
    const canvas = new Canvas(WIDTH, HEIGHT);
    const rng = new Rng(`cosmos:${activity.login.toLowerCase()}`);
    paintSpace(canvas, rng.fork("space"));
    paintBody(canvas, rng.fork("body"), stageIndex(activity.total, options?.thresholds));
    return { width: WIDTH, height: HEIGHT, palette: [...BASE_COLORS], frames: [canvas.pixels], delayMs: 100 };
  },
};
