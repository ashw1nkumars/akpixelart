#!/usr/bin/env node

// src/cli.ts
import { realpathSync } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

// src/generate.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// src/art/canvas.ts
function scalePixels(pixels, width, height, factor) {
  if (!Number.isInteger(factor) || factor < 1) throw new RangeError("scale must be a positive integer");
  const w = width * factor;
  const out = new Uint8Array(w * height * factor);
  const row = new Uint8Array(w);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) row.fill(pixels[y * width + x], x * factor, (x + 1) * factor);
    for (let k = 0; k < factor; k++) out.set(row, (y * factor + k) * w);
  }
  return out;
}

// src/art/color.ts
function parseHexColor(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}

// src/gif/lzw.ts
var MAX_CODES = 4096;
var BitWriter = class {
  bytes = [];
  acc = 0;
  nbits = 0;
  write(code, width) {
    this.acc |= code << this.nbits;
    this.nbits += width;
    while (this.nbits >= 8) {
      this.bytes.push(this.acc & 255);
      this.acc >>>= 8;
      this.nbits -= 8;
    }
  }
  finish() {
    if (this.nbits > 0) this.bytes.push(this.acc & 255);
    return Uint8Array.from(this.bytes);
  }
};
function lzwEncode(indices, minCodeSize) {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  const out = new BitWriter();
  let width = minCodeSize + 1;
  let nextCode = eoi + 1;
  let table = /* @__PURE__ */ new Map();
  out.write(clear, width);
  if (indices.length === 0) {
    out.write(eoi, width);
    return out.finish();
  }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const byte = indices[i];
    const key = prefix << 8 | byte;
    const hit = table.get(key);
    if (hit !== void 0) {
      prefix = hit;
      continue;
    }
    out.write(prefix, width);
    if (nextCode === MAX_CODES) {
      out.write(clear, width);
      table = /* @__PURE__ */ new Map();
      nextCode = eoi + 1;
      width = minCodeSize + 1;
    } else {
      if (nextCode >= 1 << width) width++;
      table.set(key, nextCode++);
    }
    prefix = byte;
  }
  out.write(prefix, width);
  out.write(eoi, width);
  return out.finish();
}

// src/gif/encoder.ts
var ByteSink = class {
  parts = [];
  small = [];
  push(...values) {
    this.small.push(...values);
  }
  append(data) {
    this.flush();
    this.parts.push(data);
  }
  flush() {
    if (this.small.length > 0) this.parts.push(Uint8Array.from(this.small));
    this.small = [];
  }
  toBytes() {
    this.flush();
    return Buffer.concat(this.parts);
  }
};
function u16(value) {
  return [value & 255, value >> 8 & 255];
}
function validate(opts) {
  const { width, height, palette, frames } = opts;
  const dimOk = (n) => Number.isInteger(n) && n >= 1 && n <= 65535;
  if (!dimOk(width) || !dimOk(height)) throw new RangeError("width and height must be 1..65535");
  if (palette.length < 1 || palette.length > 256) throw new RangeError("palette needs 1..256 colors");
  if (frames.length === 0) throw new RangeError("at least one frame is required");
  for (const [i, frame] of frames.entries()) {
    if (frame.pixels.length !== width * height) {
      throw new RangeError(`frame ${i} has ${frame.pixels.length} pixels, expected ${width * height}`);
    }
    for (const index of frame.pixels) {
      if (index >= palette.length) throw new RangeError(`frame ${i} uses palette index ${index} outside the palette`);
    }
  }
}
function diffRect(prev, next, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (prev[row + x] !== next[row + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}
function crop(pixels, width, rect) {
  const out = new Uint8Array(rect.w * rect.h);
  for (let y = 0; y < rect.h; y++) {
    const start = (rect.y + y) * width + rect.x;
    out.set(pixels.subarray(start, start + rect.w), y * rect.w);
  }
  return out;
}
function subBlocks(data) {
  const blocks = Math.ceil(data.length / 255);
  const out = new Uint8Array(data.length + blocks + 1);
  let o = 0;
  for (let i = 0; i < data.length; i += 255) {
    const chunk = data.subarray(i, i + 255);
    out[o++] = chunk.length;
    out.set(chunk, o);
    o += chunk.length;
  }
  return out;
}
function bitDepth(colors) {
  let depth = 1;
  while (1 << depth < colors) depth++;
  return depth;
}
function encodeGif(opts) {
  validate(opts);
  const { width, height, palette, frames } = opts;
  const depth = bitDepth(palette.length);
  const tableSize = 1 << depth;
  const out = new ByteSink();
  out.push(...Buffer.from("GIF89a", "ascii"));
  out.push(...u16(width), ...u16(height), 128 | 112 | depth - 1, 0, 0);
  for (let i = 0; i < tableSize; i++) out.push(...palette[i] ?? [0, 0, 0]);
  if (frames.length > 1) {
    out.push(33, 255, 11, ...Buffer.from("NETSCAPE2.0", "ascii"));
    out.push(3, 1, ...u16(opts.loopCount ?? 0), 0);
  }
  const minCodeSize = Math.max(2, depth);
  let previous = null;
  for (const frame of frames) {
    let rect = { x: 0, y: 0, w: width, h: height };
    let data = frame.pixels;
    if (previous !== null) {
      rect = diffRect(previous, frame.pixels, width, height) ?? { x: 0, y: 0, w: 1, h: 1 };
      data = crop(frame.pixels, width, rect);
    }
    previous = frame.pixels;
    const delay = Math.min(65535, Math.max(0, Math.round(frame.delayMs / 10)));
    out.push(33, 249, 4, 4, ...u16(delay), 0, 0);
    out.push(44, ...u16(rect.x), ...u16(rect.y), ...u16(rect.w), ...u16(rect.h), 0);
    out.push(minCodeSize);
    out.append(subBlocks(lzwEncode(data, minCodeSize)));
  }
  out.push(59);
  return out.toBytes();
}

// src/github/query.ts
var ACTIVITY_QUERY = `
query Activity($login: String!) {
  user(login: $login) {
    login
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(first: 50, ownerAffiliations: OWNER, isFork: false, orderBy: { field: PUSHED_AT, direction: DESC }) {
      nodes {
        languages(first: 6, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;
var MAX_LANGUAGES = 3;
var ActivityError = class extends Error {
};
function record(value, what) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ActivityError(`unexpected response: ${what} is not an object`);
  }
  return value;
}
function list(value, what) {
  if (!Array.isArray(value)) throw new ActivityError(`unexpected response: ${what} is not a list`);
  return value;
}
function parseDays(calendar) {
  const days = [];
  for (const week of list(calendar.weeks, "weeks")) {
    for (const raw of list(record(week, "week").contributionDays, "contributionDays")) {
      const day = record(raw, "contribution day");
      const { date, contributionCount } = day;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ActivityError("unexpected response: bad date");
      if (typeof contributionCount !== "number" || contributionCount < 0) throw new ActivityError("unexpected response: bad count");
      days.push({ date, count: contributionCount });
    }
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}
function parseLanguages(repositories) {
  const totals = /* @__PURE__ */ new Map();
  for (const repo of list(repositories.nodes, "repositories")) {
    const languages = record(repo, "repository").languages;
    if (languages === null || languages === void 0) continue;
    for (const raw of list(record(languages, "languages").edges, "language edges")) {
      const edge = record(raw, "language edge");
      const node = record(edge.node, "language");
      const size = edge.size;
      if (typeof node.name !== "string" || typeof size !== "number") throw new ActivityError("unexpected response: bad language");
      const color = typeof node.color === "string" ? node.color : null;
      const seen = totals.get(node.name);
      if (seen) seen.size += size;
      else totals.set(node.name, { name: node.name, color, size });
    }
  }
  return [...totals.values()].sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));
}
function parseActivity(body) {
  const root = record(body, "response");
  if (Array.isArray(root.errors) && root.errors.length > 0) {
    const first = record(root.errors[0], "error");
    throw new ActivityError(`GitHub returned an error: ${String(first.message ?? "unknown")}`);
  }
  const data = record(root.data, "data");
  if (data.user === null || data.user === void 0) throw new ActivityError("user not found");
  const user = record(data.user, "user");
  const calendar = record(record(user.contributionsCollection, "contributions").contributionCalendar, "calendar");
  const days = parseDays(calendar);
  const total = days.reduce((sum, d) => sum + d.count, 0);
  if (typeof user.login !== "string") throw new ActivityError("unexpected response: missing login");
  return {
    login: user.login,
    days,
    total,
    languages: parseLanguages(record(user.repositories, "repositories"))
  };
}
function topLanguages(activity, limit = MAX_LANGUAGES) {
  return activity.languages.slice(0, limit);
}

// src/github/client.ts
var ENDPOINT = "https://api.github.com/graphql";
var LOGIN = /^[a-z\d](?:[a-z\d-]{0,38})$/i;
async function fetchActivity(login, options) {
  if (!LOGIN.test(login)) throw new ActivityError(`not a valid GitHub login: ${login}`);
  if (!options.token) throw new ActivityError("GITHUB_TOKEN is not set");
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(options.endpoint ?? ENDPOINT, {
    method: "POST",
    headers: {
      authorization: `Bearer ${options.token}`,
      "content-type": "application/json",
      "user-agent": "akpixelart"
    },
    body: JSON.stringify({ query: ACTIVITY_QUERY, variables: { login } })
  });
  if (!response.ok) throw new ActivityError(`GitHub API request failed with status ${response.status}`);
  return parseActivity(await response.json());
}

// src/github/streaks.ts
var DAY_MS = 864e5;
function dayNumber(date) {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new RangeError(`invalid date: ${date}`);
  return Math.round(ms / DAY_MS);
}
function computeStreaks(days) {
  let run2 = 0;
  let best = 0;
  let activeDays = 0;
  let previous = null;
  let runBeforeLast = 0;
  let lastAdjacent = false;
  for (const day of days) {
    const n = dayNumber(day.date);
    if (previous !== null && n <= previous) throw new RangeError("days must be sorted oldest first with no repeats");
    const adjacent = previous !== null && n - previous === 1;
    runBeforeLast = run2;
    lastAdjacent = adjacent;
    if (day.count > 0) {
      activeDays++;
      run2 = adjacent ? run2 + 1 : 1;
    } else {
      run2 = 0;
    }
    best = Math.max(best, run2);
    previous = n;
  }
  const current = run2 > 0 ? run2 : lastAdjacent ? runBeforeLast : 0;
  const lastDayCount = days.length > 0 ? days[days.length - 1].count : 0;
  return { current, best, lastDayCount, activeDays };
}

// src/art/font.ts
var GLYPH_W = 5;
var GLYPH_H = 7;
var SOURCE = {
  "0": ".###. #...# #..## #.#.# ##..# #...# .###.",
  "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
  "2": ".###. #...# ....# ...#. ..#.. .#... #####",
  "3": ".###. #...# ....# ..##. ....# #...# .###.",
  "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.",
  "5": "##### #.... ####. ....# ....# #...# .###.",
  "6": "..##. .#... #.... ####. #...# #...# .###.",
  "7": "##### ....# ...#. ..#.. .#... .#... .#...",
  "8": ".###. #...# #...# .###. #...# #...# .###.",
  "9": ".###. #...# #...# .#### ....# ...#. .##..",
  A: ".###. #...# #...# ##### #...# #...# #...#",
  B: "####. #...# #...# ####. #...# #...# ####.",
  C: ".###. #...# #.... #.... #.... #...# .###.",
  D: "####. #...# #...# #...# #...# #...# ####.",
  E: "##### #.... #.... ####. #.... #.... #####",
  F: "##### #.... #.... ####. #.... #.... #....",
  G: ".###. #...# #.... #.### #...# #...# .###.",
  H: "#...# #...# #...# ##### #...# #...# #...#",
  I: ".###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
  J: "..### ...#. ...#. ...#. ...#. #..#. .##..",
  K: "#...# #..#. #.#.. ##... #.#.. #..#. #...#",
  L: "#.... #.... #.... #.... #.... #.... #####",
  M: "#...# ##.## #.#.# #.#.# #...# #...# #...#",
  N: "#...# ##..# #.#.# #..## #...# #...# #...#",
  O: ".###. #...# #...# #...# #...# #...# .###.",
  P: "####. #...# #...# ####. #.... #.... #....",
  Q: ".###. #...# #...# #...# #.#.# #..#. .##.#",
  R: "####. #...# #...# ####. #.#.. #..#. #...#",
  S: ".#### #.... #.... .###. ....# ....# ####.",
  T: "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
  U: "#...# #...# #...# #...# #...# #...# .###.",
  V: "#...# #...# #...# #...# #...# .#.#. ..#..",
  W: "#...# #...# #...# #.#.# #.#.# ##.## #...#",
  X: "#...# #...# .#.#. ..#.. .#.#. #...# #...#",
  Y: "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..",
  Z: "##### ....# ...#. ..#.. .#... #.... #####",
  "=": "..... ..... ##### ..... ##### ..... .....",
  "+": "..... ..#.. ..#.. ##### ..#.. ..#.. .....",
  x: "..... #...# .#.#. ..#.. .#.#. #...# .....",
  "/": "....# ....# ...#. ..#.. .#... #.... #....",
  "\\": "#.... #.... .#... ..#.. ...#. ....# ....#",
  "<": "...#. ..#.. .#... #.... .#... ..#.. ...#.",
  ">": ".#... ..#.. ...#. ....# ...#. ..#.. .#...",
  "{": "..##. ..#.. ..#.. .#... ..#.. ..#.. ..##.",
  "}": ".##.. ..#.. ..#.. ...#. ..#.. ..#.. .##..",
  "[": ".###. .#... .#... .#... .#... .#... .###.",
  "]": ".###. ...#. ...#. ...#. ...#. ...#. .###.",
  "(": "...#. ..#.. .#... .#... .#... ..#.. ...#.",
  ")": ".#... ..#.. ...#. ...#. ...#. ..#.. .#...",
  ";": "..... ..##. ..##. ..... ..##. ..#.. .#...",
  ":": "..... ..##. ..##. ..... ..##. ..##. .....",
  "#": ".#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.",
  "*": "..... #.#.# .###. ##### .###. #.#.# .....",
  "%": "##..# ##..# ...#. ..#.. .#... #..## #..##",
  "-": "..... ..... ..... ##### ..... ..... .....",
  ".": "..... ..... ..... ..... ..... .##.. .##..",
  _: "..... ..... ..... ..... ..... ..... #####",
  // Not letters of the alphabet: the readout bullet and the four texture glyphs.
  "@bullet": "..... .###. ##### ##### ##### .###. .....",
  "@diamond": "..#.. .###. ##### ##### ##### .###. ..#..",
  "@ring": "..... .###. #...# #...# #...# .###. .....",
  "@bars": "..... ##### ..... ##### ..... ##### .....",
  "@hatch": "#.#.# .#.#. #.#.# .#.#. #.#.# .#.#. #.#.#"
};
var FONT = new Map(
  Object.entries(SOURCE).map(([name, rows]) => {
    const bits = [...rows.replaceAll(" ", "")].map((c) => c === "#");
    if (bits.length !== GLYPH_W * GLYPH_H) throw new Error(`glyph ${name} is not 5x7`);
    return [name, bits];
  })
);
function glyph(name) {
  return FONT.get(name.length === 1 ? name === "x" ? "x" : name.toUpperCase() : name);
}
function dotCount(bits) {
  return bits.filter(Boolean).length;
}

// src/art/prng.ts
function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
var Rng = class _Rng {
  state;
  constructor(seed) {
    this.state = (typeof seed === "string" ? hashSeed(seed) : seed) >>> 0;
  }
  /** Uniform in [0, 1). */
  float() {
    this.state = this.state + 1831565813 >>> 0;
    let t = this.state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  range(min, max) {
    return min + (max - min) * this.float();
  }
  /** Integer in [min, max], both inclusive. */
  int(min, max) {
    return min + Math.floor(this.float() * (max - min + 1));
  }
  chance(probability) {
    return this.float() < probability;
  }
  pick(items) {
    if (items.length === 0) throw new RangeError("cannot pick from an empty list");
    return items[Math.floor(this.float() * items.length)];
  }
  shuffle(items) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.float() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  /** A separate stream per label. Fork before drawing from the parent so each part of the art stays independent. */
  fork(label) {
    return new _Rng(hashSeed(`${this.state}:${label}`));
  }
};

// src/themes/cosmos/hash.ts
function hash3(a, b, c) {
  let h = Math.imul(a | 0, 668265261) ^ Math.imul(b | 0, 374761393) ^ Math.imul(c | 0, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

// src/themes/cosmos/field.ts
var WIDTH = 480;
var HEIGHT = 300;
var CENTER_X = 240;
var CENTER_Y = 150;
var TAU = Math.PI * 2;
var HOLE_RADIUS = 40;
var HOLE_RING = 7;
var clamp01 = (v) => Math.min(1, Math.max(0, v));
var smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
var gauss = (d, sigma) => Math.exp(-((d / sigma) ** 2));
function lattice(seed, ix, iy) {
  return hash3(ix, iy, seed) / 4294967296;
}
function valueNoise(seed, x, y, spacing) {
  const fx = x / spacing;
  const fy = y / spacing;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smooth(0, 1, fx - ix);
  const ty = smooth(0, 1, fy - iy);
  const top = lattice(seed, ix, iy) * (1 - tx) + lattice(seed, ix + 1, iy) * tx;
  const bottom = lattice(seed, ix, iy + 1) * (1 - tx) + lattice(seed, ix + 1, iy + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}
function ellipseDistance(px, py, cx, cy, a, b, tilt) {
  const dx = px - cx;
  const dy = py - cy;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const x = dx * c + dy * s;
  const y = -dx * s + dy * c;
  const q = (x / a) ** 2 + (y / b) ** 2;
  const g = 2 * Math.hypot(x / (a * a), y / (b * b));
  return { distance: g === 0 ? b : Math.abs(q - 1) / g, angle: Math.atan2(y / b, x / a), front: y > 0, inside: q < 1 };
}
function background(seed, x, y, t, raised) {
  const n = 0.6 * valueNoise(seed, x, y, 26) + 0.4 * valueNoise(seed + 1, x, y, 11);
  const drift = 0.012 * Math.sin(TAU * t + 6.3 * lattice(seed + 2, Math.floor(x / 6), Math.floor(y / 8)));
  return raised ? 0.3 + 0.055 * n + drift : 0.1 + 0.12 * n + drift;
}
var dust = (x, y, t) => {
  const dx = (x - CENTER_X) / 32;
  const dy = (y - CENTER_Y) / 22;
  return (0.6 + 0.04 * Math.sin(TAU * t)) * Math.exp(-(dx * dx + dy * dy));
};
var COMET_X = 326;
var COMET_Y = 100;
var COMET_DIR = [-0.9, 0.44];
var comet = (x, y, t) => {
  const dx = x - COMET_X;
  const dy = y - COMET_Y;
  const s = dx * COMET_DIR[0] + dy * COMET_DIR[1];
  const w = -dx * COMET_DIR[1] + dy * COMET_DIR[0];
  const d = Math.hypot(dx, dy);
  let v = d < 15 ? 1 : 0.95 * gauss(d - 15, 11);
  v = Math.max(v, 0.6 * gauss(d, 32));
  if (s > 0) {
    const flow = 0.82 + 0.18 * Math.sin(TAU * (s / 50 - 2 * t));
    v = Math.max(v, 1.05 * Math.exp(-s / 150) * flow * gauss(w, 10 + 0.17 * s));
    v = Math.max(v, 0.45 * Math.exp(-s / 170) * gauss(w, 16 + 0.32 * s));
  }
  return v;
};
var PLANET_R = 62;
var PLANET_RING = { a: 126, b: 30, tilt: -0.3 };
var LIGHT = (() => {
  const v = [-0.7, -0.5, 0.45];
  const n = Math.hypot(...v);
  return v.map((c) => c / n);
})();
var planet = (x, y, t) => {
  const dx = x - CENTER_X;
  const dy = y - CENTER_Y;
  const d = Math.hypot(dx, dy);
  let v = 0;
  const ring = ellipseDistance(x, y, CENTER_X, CENTER_Y, PLANET_RING.a, PLANET_RING.b, PLANET_RING.tilt);
  const onDisc = d <= PLANET_R;
  if (onDisc) {
    const nx = dx / PLANET_R;
    const ny = dy / PLANET_R;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const lit = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const bands = 0.05 * Math.sin(ny * 9 + TAU * t);
    v = 0.6 + 0.4 * lit ** 0.8 + bands * lit;
    const rim = smooth(PLANET_R - 9, PLANET_R - 2, d);
    const side = clamp01(0.5 + 0.5 * ((dx * LIGHT[0] + dy * LIGHT[1]) / (d * 0.83 + 1e-3)));
    v = Math.max(v, rim * (0.8 + 0.2 * side));
  }
  if (!onDisc || ring.front) {
    const sweep = 0.78 + 0.22 * Math.sin(3 * ring.angle - TAU * t);
    v = Math.max(v, sweep * gauss(ring.distance, 5.5));
  }
  return v;
};
var STAR_R = 38;
var star = (x, y, t) => {
  const dx = x - CENTER_X;
  const dy = y - CENTER_Y;
  const d = Math.hypot(dx, dy);
  const pulse = 1 + 0.08 * Math.sin(TAU * t);
  let v = d < STAR_R ? 1 - 0.15 * smooth(STAR_R - 12, STAR_R, d) : 0.72 * Math.exp(-(d - STAR_R) / (17 * pulse));
  const angle = Math.atan2(dy, dx) - TAU / 4 * t;
  const sector = TAU / 8;
  const k = Math.round(angle / sector);
  const perp = Math.abs(Math.sin(angle - k * sector)) * d;
  const reach = Math.abs(k) % 2 === 0 ? 190 : 120;
  if (d > STAR_R - 4) v = Math.max(v, 0.85 * gauss(perp, 3.4) * Math.exp(-(d - STAR_R) / (reach / 2.2)));
  return v;
};
var HOLE_DISK = { a: 112, b: 28, tilt: -0.3 };
var hole = (x, y, t) => {
  const d = Math.hypot(x - CENTER_X, y - CENTER_Y);
  if (d < HOLE_RADIUS) return { value: 0, cut: true };
  if (d < HOLE_RADIUS + HOLE_RING) return { value: 1 };
  const disk = ellipseDistance(x, y, CENTER_X, CENTER_Y, HOLE_DISK.a, HOLE_DISK.b, HOLE_DISK.tilt);
  const sweep = 0.8 + 0.2 * Math.sin(2 * disk.angle - TAU * t);
  const v = (disk.front ? 1 : 0.75) * sweep * gauss(disk.distance, 4.5);
  return { value: Math.max(v, 0.62 * Math.exp(-(d - HOLE_RADIUS - HOLE_RING) / 7)) };
};
function bodyField(stage, x, y, t) {
  switch (stage) {
    case 0:
      return { value: dust(x, y, t) };
    case 1:
      return { value: comet(x, y, t) };
    case 2:
      return { value: planet(x, y, t) };
    case 3:
      return { value: star(x, y, t) };
    default:
      return hole(x, y, t);
  }
}

// src/themes/cosmos/glyphs.ts
var BUCKETS = 8;
var FIXED = [..."0123456789=+x/\\<>{}[]();:#*%"];
var SHAPES = ["@diamond", "@ring", "@bars", "@hatch"];
function lettersFor(names) {
  const seen = /* @__PURE__ */ new Set();
  for (const name of names) for (const ch of name.toUpperCase()) if (ch >= "A" && ch <= "Z") seen.add(ch);
  return [...seen].sort();
}
function buildBuckets(languageNames = []) {
  const names = [...FIXED, ...SHAPES, ...lettersFor(languageNames)];
  const sorted = names.map((name) => ({ name, bits: glyph(name), dots: dotCount(glyph(name)) })).sort((a, b) => a.dots - b.dots || (a.name < b.name ? -1 : 1));
  const buckets = [[]];
  const groups = BUCKETS - 1;
  for (let g = 0; g < groups; g++) {
    const from = Math.floor(g * sorted.length / groups);
    const to = Math.floor((g + 1) * sorted.length / groups);
    buckets.push(sorted.slice(from, to).map((s) => s.bits));
  }
  return buckets;
}

// src/themes/cosmos/orbit.ts
var TAU2 = Math.PI * 2;
var SQUASH = 0.38;
var ROLL = -0.14;
var OUTER_RADIUS = 212;
var LANE_DAYS = 122;
var INNER_ORBIT = [50, 90, 156, 110, 164];
var BUMP_CAP = 0.3;
var BUMP_ACROSS = 3.2;
var BUMP_ALONG = 9;
function laneFor(age) {
  return Math.floor(age / LANE_DAYS);
}
function revolutionsFor(age) {
  const lane = laneFor(age);
  return lane === 0 ? 4 : lane === 1 ? 2 : 1;
}
function radiusFor(age, span, inner) {
  const lanes = Math.max(1, laneFor(span));
  return inner + (OUTER_RADIUS - inner) * Math.min(laneFor(age), lanes) / lanes;
}
function heightFor(count) {
  return 0.2 + 0.45 * Math.min(1, (count - 1) / 11);
}
function makeParticles(activity, inner, rng) {
  const span = activity.days.length - 1;
  const out = [];
  activity.days.forEach((day, i) => {
    if (day.count <= 0) return;
    const age = span - i;
    out.push({
      age,
      radius: radiusFor(age, span, inner) + rng.range(-1.5, 1.5),
      revolutions: revolutionsFor(age),
      phase: rng.float() * TAU2,
      height: heightFor(day.count)
    });
  });
  return out;
}
function orbitPoint(radius, angle) {
  const ex = Math.cos(angle) * radius;
  const ey = Math.sin(angle) * radius * SQUASH;
  return {
    x: CENTER_X + ex * Math.cos(ROLL) - ey * Math.sin(ROLL),
    y: CENTER_Y + ex * Math.sin(ROLL) + ey * Math.cos(ROLL)
  };
}
function particleAt(p, t) {
  return orbitPoint(p.radius, p.phase + TAU2 * p.revolutions * t);
}
function tangentAt(p, t) {
  const angle = p.phase + TAU2 * p.revolutions * t;
  const a = orbitPoint(p.radius, angle - 0.01);
  const b = orbitPoint(p.radius, angle + 0.01);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}

// src/themes/cosmos/readout.ts
var COLS = 80;
var ROWS = 37;
var TOP_ROW = 1;
var BOTTOM_ROW = ROWS - 2;
var MARGIN = 3;
function readout(login, stageName, total) {
  const stage = stageName.toUpperCase();
  const room = COLS - 2 * MARGIN - stage.length - 2;
  const name = login.toUpperCase().slice(0, Math.max(0, room));
  const count = `@ @ @ ${Math.round(total)}`;
  return [
    { col: MARGIN, row: TOP_ROW, text: name },
    { col: COLS - MARGIN - stage.length, row: TOP_ROW, text: stage },
    { col: COLS - MARGIN - countLength(count), row: BOTTOM_ROW, text: count }
  ];
}
var BULLET = "@";
function countLength(text) {
  return [...text].length;
}
function readoutGlyph(ch) {
  return glyph(ch === BULLET ? "@bullet" : ch);
}

// src/themes/cosmos/stage.ts
var STAGE_NAMES = ["dust", "comet", "planet", "star", "black hole"];
var DEFAULT_THRESHOLDS = [30, 135, 600, 2700];
function parseThresholds(text) {
  const parts = text.split(",").map((s) => s.trim());
  const values = parts.map((s) => /^\d+$/.test(s) ? Number(s) : Number.NaN);
  const ok = values.length === STAGE_NAMES.length - 1 && values.every((v, i) => v >= 1 && (i === 0 || v > values[i - 1]));
  if (!ok) throw new RangeError("thresholds must be four increasing whole numbers such as 30,135,600,2700");
  return values;
}
function stageIndex(total, thresholds = DEFAULT_THRESHOLDS) {
  let stage = 0;
  for (const limit of thresholds) if (total >= limit) stage++;
  return stage;
}

// src/themes/cosmos/index.ts
var FRAMES = 48;
var CELL_W = GLYPH_W + 1;
var CELL_H = GLYPH_H + 1;
var DEFAULT_INK = [233, 233, 233];
var DEFAULT_BACKGROUND = [10, 10, 12];
var DIM = 1;
var INK = 2;
var FRAME_DELAY_MS = 80;
var REROLL_FRAMES = 12;
var TAU3 = Math.PI * 2;
var DIM_SHARE = 0.45;
var STREAK_AMOUNT = 0.3;
function mix(a, b, share) {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * share));
}
var cosmos = {
  name: "cosmos",
  description: "A body that evolves from dust to comet, planet, star and black hole, drawn as a field of dot-matrix glyphs.",
  render(activity, options) {
    const ink = options?.ink ?? DEFAULT_INK;
    const bg = options?.background ?? DEFAULT_BACKGROUND;
    const stage = stageIndex(activity.total, options?.thresholds);
    const streaks = computeStreaks(activity.days);
    const seed = hashSeed(`glyph:${activity.login.toLowerCase()}`) & 65535;
    const buckets = buildBuckets(topLanguages(activity).map((l) => l.name));
    const inner = INNER_ORBIT[stage];
    const particles = makeParticles(activity, inner, new Rng(`orbit:${activity.login.toLowerCase()}`));
    const text = readout(activity.login, STAGE_NAMES[stage], activity.total);
    const streakRadius = inner - 9;
    const streakAmount = streaks.current <= 0 ? 0 : STREAK_AMOUNT * (0.6 + 0.4 * Math.min(1, streaks.current / 30));
    const frames = Array.from({ length: FRAMES }, (_, frame) => {
      const t = frame / FRAMES;
      const field = intensityGrid(stage, seed, t, particles, streakRadius, streakAmount);
      return paintCells(field, buckets, seed, frame, text);
    });
    return {
      width: WIDTH,
      height: HEIGHT,
      palette: [bg, mix(bg, ink, DIM_SHARE), ink],
      frames,
      delayMs: FRAME_DELAY_MS
    };
  }
};
function intensityGrid(stage, seed, t, particles, streakRadius, streakAmount) {
  const values = new Float32Array(COLS * ROWS);
  const cut = new Uint8Array(COLS * ROWS);
  const bumps = new Float32Array(COLS * ROWS);
  const px = (c) => c * CELL_W + (GLYPH_W - 1) / 2;
  const py = (r) => r * CELL_H + (GLYPH_H - 1) / 2;
  const reach = Math.ceil(2.6 * BUMP_ALONG);
  for (const p of particles) {
    const at = particleAt(p, t);
    const dir = tangentAt(p, t);
    const c0 = Math.max(0, Math.floor((at.x - reach) / CELL_W));
    const c1 = Math.min(COLS - 1, Math.ceil((at.x + reach) / CELL_W));
    const r0 = Math.max(0, Math.floor((at.y - reach) / CELL_H));
    const r1 = Math.min(ROWS - 1, Math.ceil((at.y + reach) / CELL_H));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const dx = px(c) - at.x;
        const dy = py(r) - at.y;
        const along = dx * dir.x + dy * dir.y;
        const across = -dx * dir.y + dy * dir.x;
        bumps[r * COLS + c] += p.height * Math.exp(-((along / BUMP_ALONG) ** 2 + (across / BUMP_ACROSS) ** 2));
      }
    }
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = px(c);
      const y = py(r);
      const body = bodyField(stage, x, y, t);
      let v = Math.max(background(seed, x, y, t, stage === 4), body.value);
      v += Math.min(BUMP_CAP, bumps[r * COLS + c]);
      if (streakAmount > 0) {
        const ring = ellipseDistance(x, y, CENTER_X, CENTER_Y, streakRadius, streakRadius * SQUASH, ROLL);
        v += streakAmount * Math.exp(-((ring.distance / 3.5) ** 2)) * (0.75 + 0.25 * Math.sin(2 * ring.angle - TAU3 * t));
      }
      values[r * COLS + c] = clamp01(v);
      if (body.cut) cut[r * COLS + c] = 1;
    }
  }
  return { values, cut };
}
function paintCells(field, buckets, seed, frame, text) {
  const pixels = new Uint8Array(WIDTH * HEIGHT);
  const epoch = Math.floor(frame / REROLL_FRAMES);
  const blit = (bits, col, row, color) => {
    for (let i = 0; i < bits.length; i++) {
      if (bits[i]) pixels[(row * CELL_H + Math.floor(i / GLYPH_W)) * WIDTH + col * CELL_W + i % GLYPH_W] = color;
    }
  };
  for (let r = 0; r < ROWS; r++) {
    if (r <= TOP_ROW + 1 || r >= BOTTOM_ROW - 1) continue;
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (field.cut[i]) continue;
      const bucket = Math.min(BUCKETS - 1, Math.round(field.values[i] * (BUCKETS - 1)));
      if (bucket === 0) continue;
      const options = buckets[bucket];
      const version = hash3(c + seed, r, 1e3 + epoch) % 8 === 0 ? 1 + epoch : 0;
      blit(options[hash3(c + seed, r, version) % options.length], c, r, bucket <= 2 ? DIM : INK);
    }
  }
  for (const { col, row, text: line } of text) {
    [...line].forEach((ch, k) => {
      const bits = readoutGlyph(ch);
      if (bits) blit(bits, col + k, row, INK);
    });
  }
  return pixels;
}

// src/themes/index.ts
var ALL = [cosmos];
var DEFAULT_THEME = "cosmos";
function themeNames() {
  return ALL.map((t) => t.name);
}
function getTheme(name) {
  const theme = ALL.find((t) => t.name === name);
  if (!theme) throw new RangeError(`unknown theme "${name}", choose one of: ${themeNames().join(", ")}`);
  return theme;
}

// src/generate.ts
var DEFAULT_SCALE = 2;
var MAX_SCALE = 4;
function parseColorOption(name, text) {
  if (text === void 0 || text === "") return void 0;
  const rgb = parseHexColor(text);
  if (rgb === null) throw new ActivityError(`${name} must be a hex color such as #e9e9e9`);
  return rgb;
}
function renderGif(activity, scale, themeName = DEFAULT_THEME, options = {}) {
  const animation = getTheme(themeName).render(activity, options);
  return encodeGif({
    width: animation.width * scale,
    height: animation.height * scale,
    palette: animation.palette,
    frames: animation.frames.map((pixels) => ({
      pixels: scalePixels(pixels, animation.width, animation.height, scale),
      delayMs: animation.delayMs
    }))
  });
}
async function loadActivity(options) {
  if (options.fixture !== void 0) {
    let body;
    try {
      body = JSON.parse(readFileSync(options.fixture, "utf8"));
    } catch (error) {
      throw new ActivityError(`cannot read fixture ${options.fixture}: ${error.message}`);
    }
    return parseActivity(body);
  }
  if (!options.user) throw new ActivityError("a user is required unless a fixture is given");
  return fetchActivity(options.user, { token: options.token, fetchImpl: options.fetchImpl });
}
async function generate(options) {
  const scale = options.scale ?? DEFAULT_SCALE;
  if (!Number.isInteger(scale) || scale < 1 || scale > MAX_SCALE) {
    throw new ActivityError(`scale must be a whole number from 1 to ${MAX_SCALE}`);
  }
  const theme = getTheme(options.theme ?? DEFAULT_THEME).name;
  const activity = await loadActivity(options);
  const gif = renderGif(activity, scale, theme, {
    thresholds: options.thresholds,
    ink: parseColorOption("ink", options.ink),
    background: parseColorOption("background", options.background)
  });
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, gif);
  return { path: options.out, bytes: gif.length, login: activity.login };
}

// src/cli.ts
var VERSION = "0.1.0";
var USAGE = `akpixelart - your GitHub activity as an animated glyph field

Usage:
  akpixelart render --user <login> [--theme <name>] [--out activity.gif] [--scale ${DEFAULT_SCALE}]
  akpixelart render --fixture <file.json> [--theme <name>] [--out activity.gif]
  akpixelart --version
  akpixelart --help

Options:
  --user     GitHub login to draw. Reads the token from GITHUB_TOKEN.
  --fixture  Saved GraphQL response to draw instead of calling the API.
  --theme    Artwork to draw: ${themeNames().join(", ")} (default ${DEFAULT_THEME}).
  --thresholds  Cosmos stage limits as four increasing numbers (default 30,135,600,2700).
  --ink      Glyph color as hex (default #e9e9e9).
  --background  Background color as hex (default #0a0a0c).
  --out      Where to write the GIF (default activity.gif).
  --scale    Whole-number pixel scale, 1 to ${MAX_SCALE} (default ${DEFAULT_SCALE}).
`;
async function render(args, io, ctx) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        user: { type: "string" },
        fixture: { type: "string" },
        theme: { type: "string", default: DEFAULT_THEME },
        thresholds: { type: "string" },
        ink: { type: "string" },
        background: { type: "string" },
        out: { type: "string", default: "activity.gif" },
        scale: { type: "string", default: String(DEFAULT_SCALE) }
      },
      allowPositionals: false
    }));
  } catch (error) {
    io.err(`akpixelart: ${error.message}

${USAGE}`);
    return 2;
  }
  if (values.user === void 0 && values.fixture === void 0) {
    io.err(`akpixelart: pass --user or --fixture

${USAGE}`);
    return 2;
  }
  try {
    const result = await generate({
      user: values.user,
      fixture: values.fixture,
      out: values.out ?? "activity.gif",
      theme: values.theme,
      thresholds: values.thresholds === void 0 ? void 0 : parseThresholds(values.thresholds),
      ink: values.ink,
      background: values.background,
      scale: Number(values.scale),
      token: ctx.env.GITHUB_TOKEN,
      fetchImpl: ctx.fetchImpl
    });
    io.out(`wrote ${result.path} for ${result.login} (${result.bytes} bytes)
`);
    return 0;
  } catch (error) {
    if (error instanceof ActivityError || error instanceof RangeError) {
      io.err(`akpixelart: ${error.message}
`);
      return 1;
    }
    throw error;
  }
}
async function run(argv, io, ctx = { env: process.env }) {
  const [command, ...rest] = argv;
  if (command === void 0 || command === "--help" || command === "-h") {
    io.out(USAGE);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    io.out(`${VERSION}
`);
    return 0;
  }
  if (command === "render") return render(rest, io, ctx);
  io.err(`unknown command: ${command}

${USAGE}`);
  return 2;
}
var entry = process.argv[1] === void 0 ? void 0 : realpathSync(process.argv[1]);
if (entry !== void 0 && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await run(process.argv.slice(2), {
    out: (t) => process.stdout.write(t),
    err: (t) => process.stderr.write(t)
  });
}
export {
  VERSION,
  run
};
