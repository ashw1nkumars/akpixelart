import { parseHexColor } from "../../art/color.js";
import type { Rgb } from "../../gif/index.js";

const colors: Rgb[] = [];

function add(hex: string): number {
  colors.push(parseHexColor(hex)!);
  return colors.length - 1;
}

function addAll<K extends string>(table: Record<K, string>): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const key of Object.keys(table) as K[]) out[key] = add(table[key]);
  return out;
}

/** Fixed palette slots, filled once at load. Particle colors are appended per render. */
export const P = addAll({
  space0: "#04050d",
  space1: "#080b1a",
  space2: "#0e1330",
  space3: "#161c44",
  starDim: "#46507a",
  starMid: "#98a4d4",
  starBright: "#ffffff",

  dust0: "#6e6040",
  dust1: "#b8a46c",
  dust2: "#e8d9a0",
  dust3: "#fff6d6",

  ice0: "#1d3a72",
  ice1: "#3b6fb4",
  ice2: "#78bdea",
  ice3: "#c4e8ff",
  ice4: "#ffffff",
  tail0: "#6a4a2a",
  tail1: "#b08a4a",
  tail2: "#e0c27a",

  cream: "#f4e2b4",
  creamMid: "#cdb27e",
  creamDark: "#8a7656",
  tan: "#dca86a",
  tanMid: "#b0804a",
  tanDark: "#76522f",
  rust: "#c4743c",
  rustMid: "#96532a",
  rustDark: "#5a321d",
  umber: "#8c4a2c",
  umberMid: "#693520",
  umberDark: "#3e2018",
  atmosphere: "#ffedc9",
  ringLight: "#eadcb4",
  ringMid: "#b3a27a",
  ringDark: "#6f6248",

  sunWhite: "#fffbe6",
  sunYellow: "#ffe36a",
  sunOrange: "#ffa23a",
  sunRed: "#e5612a",
  coronaOrange: "#a8421f",
  coronaRed: "#5e2218",
  coronaFaint: "#33181c",

  hole: "#000000",
  holeRim: "#171726",
  hot0: "#fff8e2",
  hot1: "#ffd75e",
  hot2: "#ff9a2e",
  hot3: "#d9461f",
  hot4: "#7a1f18",
  hot5: "#3a1214",
});

export const BASE_COLORS: readonly Rgb[] = colors.slice();
