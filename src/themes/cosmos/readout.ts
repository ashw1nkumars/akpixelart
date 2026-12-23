import { glyph } from "../../art/font.js";

/** Text in whole cells: the same dot font as the texture, one character per cell. */
export interface CellText {
  col: number;
  row: number;
  text: string;
}

export { COLS, ROWS } from "./field.js";
import { COLS, ROWS } from "./field.js";
/** Rows kept empty at the top and the bottom for the readout; the text sits on the middle one. */
export const TOP_ROW = 1;
export const BOTTOM_ROW = ROWS - 2;
const MARGIN = 3;

export function readout(login: string, stageName: string, total: number): CellText[] {
  const stage = stageName.toUpperCase();
  const room = COLS - 2 * MARGIN - stage.length - 2;
  const name = login.toUpperCase().slice(0, Math.max(0, room));
  const count = `@ @ @ ${Math.round(total)}`;
  return [
    { col: MARGIN, row: TOP_ROW, text: name },
    { col: COLS - MARGIN - stage.length, row: TOP_ROW, text: stage },
    { col: COLS - MARGIN - countLength(count), row: BOTTOM_ROW, text: count },
  ];
}

// "@" stands for the filled dot in readout strings; it is never a letter of a name.
export const BULLET = "@";

function countLength(text: string): number {
  return [...text].length;
}

/** The bitmap for one readout character. */
export function readoutGlyph(ch: string) {
  return glyph(ch === BULLET ? "@bullet" : ch);
}
