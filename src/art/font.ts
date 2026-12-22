import type { Canvas } from "./canvas.js";

// Glyphs are 5 rows tall, one bit per pixel, row by row from the top. Most are 3 wide; K is 4 and
// M, N and W are 5 so their diagonals read clearly. The width is the string length divided by 5.
const GLYPHS: Record<string, string> = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110",
  E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101",
  I: "111010010010111", J: "001001001101010", K: "10011010110010101001", L: "100100100100111",
  M: "1000111011101011000110001", N: "1000111001101011001110001", O: "010101101101010", P: "110101110100100",
  Q: "010101101110011", R: "110101110101101", S: "011100010001110", T: "111010010010010",
  U: "101101101101111", V: "101101101101010", W: "1000110001101011101110001", X: "101101010101101",
  Y: "101101010010010", Z: "111001010100111",
  "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "110001010001110",
  "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010",
  "8": "111101111101111", "9": "111101111001110",
  ",": "000000000010100", ".": "000000000000010", "-": "000000111000000", " ": "000000000000000",
};

export const GLYPH_WIDTH = 3;
export const GLYPH_HEIGHT = 5;

function glyphWidth(ch: string): number {
  const rows = GLYPHS[ch];
  return rows === undefined ? GLYPH_WIDTH : rows.length / GLYPH_HEIGHT;
}

/** Width in pixels of `text` at an integer scale, with one scaled pixel between letters. */
export function textWidth(text: string, scale = 1): number {
  let cells = 0;
  let count = 0;
  for (const ch of text.toUpperCase()) {
    cells += glyphWidth(ch) + 1;
    count++;
  }
  return count === 0 ? 0 : (cells - 1) * scale;
}

/** Draws upper-case text with its top-left corner at (x, y). Unknown characters are skipped. */
export function drawText(canvas: Canvas, text: string, x: number, y: number, color: number, scale = 1): void {
  let cursor = x;
  for (const ch of text.toUpperCase()) {
    const rows = GLYPHS[ch];
    if (rows !== undefined) {
      const w = rows.length / GLYPH_HEIGHT;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i] !== "1") continue;
        canvas.fillRect(cursor + (i % w) * scale, y + Math.floor(i / w) * scale, scale, scale, color);
      }
    }
    cursor += (glyphWidth(ch) + 1) * scale;
  }
}
