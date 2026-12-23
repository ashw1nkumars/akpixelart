import type { Canvas } from "../../art/canvas.js";
import { drawText, GLYPH_HEIGHT, textWidth } from "../../art/font.js";
import { ACCENTS, P } from "./palette.js";
import { WIDTH } from "./space.js";

const NAME_Y = 91;
const NAME_SCALE = 2;
const COUNT_Y = NAME_Y + GLYPH_HEIGHT * NAME_SCALE + 4;

function centered(canvas: Canvas, text: string, y: number, color: number, scale: number): void {
  const x = Math.round((WIDTH - textWidth(text, scale)) / 2);
  drawText(canvas, text, x + 1, y + 1, P.textShadow, scale);
  drawText(canvas, text, x, y, color, scale);
}

/** The stage name in its accent color, with the year's contribution count underneath. */
export function paintReadout(canvas: Canvas, stageName: string, stage: number, total: number): void {
  centered(canvas, stageName, NAME_Y, ACCENTS[stage]!, NAME_SCALE);
  centered(canvas, `${Math.round(total)} CONTRIBUTIONS`, COUNT_Y, P.text, 1);
}
