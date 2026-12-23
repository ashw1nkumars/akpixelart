#!/usr/bin/env node

// src/cli.ts
import { realpathSync } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

// src/generate.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// src/art/canvas.ts
var Canvas = class {
  constructor(width, height, fill = 0) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height).fill(fill);
  }
  width;
  height;
  pixels;
  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }
  get(x, y) {
    return this.inside(x, y) ? this.pixels[y * this.width + x] : 0;
  }
  set(x, y, color) {
    x = Math.round(x);
    y = Math.round(y);
    if (this.inside(x, y)) this.pixels[y * this.width + x] = color;
  }
  fillRect(x, y, w, h, color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }
  /** Filled ellipse; radii are in pixels and a radius of 0 is a single column or row. */
  ellipse(cx, cy, rx, ry, color) {
    const ax = rx + 0.5;
    const ay = ry + 0.5;
    const x0 = Math.floor(cx - ax);
    const x1 = Math.ceil(cx + ax);
    const y0 = Math.floor(cy - ay);
    const y1 = Math.ceil(cy + ay);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / ax;
        const dy = (y - cy) / ay;
        if (dx * dx + dy * dy <= 1) this.set(x, y, color);
      }
    }
  }
  disc(cx, cy, r, color) {
    this.ellipse(cx, cy, r, r, color);
  }
  /** Line drawn by stamping a disc of the given radius along it. */
  line(x0, y0, x1, y1, radius, color) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (radius <= 0.5) this.set(x, y, color);
      else this.disc(x, y, radius, color);
    }
  }
  /** Nearest-neighbour upscale by an integer factor. */
  scaled(factor) {
    return scalePixels(this.pixels, this.width, this.height, factor);
  }
};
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
  let table2 = /* @__PURE__ */ new Map();
  out.write(clear, width);
  if (indices.length === 0) {
    out.write(eoi, width);
    return out.finish();
  }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const byte = indices[i];
    const key = prefix << 8 | byte;
    const hit = table2.get(key);
    if (hit !== void 0) {
      prefix = hit;
      continue;
    }
    out.write(prefix, width);
    if (nextCode === MAX_CODES) {
      out.write(clear, width);
      table2 = /* @__PURE__ */ new Map();
      nextCode = eoi + 1;
      width = minCodeSize + 1;
    } else {
      if (nextCode >= 1 << width) width++;
      table2.set(key, nextCode++);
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
function bitDepth(colors2) {
  let depth = 1;
  while (1 << depth < colors2) depth++;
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

// src/art/color.ts
function parseHexColor(hex2) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex2);
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}

// src/themes/bonsai/mapping.ts
var FULL_GROWTH_TOTAL = 5e3;
var FULL_BLOOM_STREAK = 30;
function growthFor(total) {
  if (total <= 0) return 0;
  const linear = Math.log(1 + total) / Math.log(1 + FULL_GROWTH_TOTAL);
  return Math.min(1, linear) ** 1.6;
}
function spiritsFor(bestStreak) {
  return bestStreak < 2 ? 0 : Math.floor(Math.log2(bestStreak));
}
function sceneFromActivity(activity) {
  const streaks = computeStreaks(activity.days);
  const leafColors = topLanguages(activity).map((l) => l.color === null ? null : parseHexColor(l.color)).filter((c) => c !== null);
  return {
    seed: activity.login.toLowerCase(),
    growth: growthFor(activity.total),
    leafColors,
    blossoms: Math.min(1, streaks.current / FULL_BLOOM_STREAK),
    spirits: spiritsFor(streaks.best),
    weather: streaks.lastDayCount > 0 ? "clear" : "overcast"
  };
}

// src/themes/bonsai/palette.ts
var C = {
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
  LEAF: 27
};
var MAX_LEAF_GROUPS = 3;
var LEAF_DARK = 0;
var LEAF_MID = 1;
var LEAF_LIGHT = 2;
function leafColor(group, shade) {
  return C.LEAF + group * 3 + shade;
}
var GREEN_HUE = 110;
var GREEN_PULL = 0.45;
var FALLBACK_LEAF = [84, 150, 74];
function hex(value) {
  const n = parseInt(value.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function rgbToHsl([r, g, b]) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h, s, l) {
  const hue = (h % 360 + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + hue / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
function leafRamp(base) {
  const [hue, s] = rgbToHsl(base);
  const toGreen = (GREEN_HUE - hue + 540) % 360 - 180;
  const h = hue + toGreen * GREEN_PULL;
  const sat = Math.min(0.62, Math.max(0.4, s));
  return [hslToRgb(h + 12, sat, 0.22), hslToRgb(h, sat, 0.37), hslToRgb(h - 16, sat * 0.95, 0.55)];
}
var SKY = {
  clear: [hex("#6fa8d6"), hex("#94c2e4"), hex("#b9d9ee"), hex("#e3eedd")],
  overcast: [hex("#7d8793"), hex("#98a1ab"), hex("#b4bbc3"), hex("#cfd3d6")]
};
var WEATHER_COLORS = {
  // sun, sun glow, cloud, cloud shade, far hills, near hills
  clear: [hex("#fff3b0"), hex("#fde58f"), hex("#ffffff"), hex("#d6e4ee"), hex("#a9c7d6"), hex("#8fb59a")],
  overcast: [hex("#cfd3d6"), hex("#cfd3d6"), hex("#b5bbc2"), hex("#8e97a1"), hex("#9aa8b3"), hex("#7f9488")]
};
var FIXED = [
  hex("#c9955a"),
  hex("#a8733f"),
  hex("#7a4f2b"),
  // shelf
  hex("#6fa5a8"),
  hex("#3f7a86"),
  hex("#2b5461"),
  // pot
  hex("#4a3626"),
  hex("#6b5038"),
  hex("#5f8f4a"),
  // soil, moss
  hex("#a37a55"),
  hex("#7a5538"),
  hex("#4f3524"),
  // trunk
  hex("#f6f3ea"),
  hex("#c4c7cc"),
  hex("#20242c"),
  // spirit
  hex("#f4a6c0"),
  hex("#fde0ea")
  // petals
];
function buildPalette(weather, leafColors) {
  const colors2 = leafColors.length > 0 ? leafColors.slice(0, MAX_LEAF_GROUPS) : [FALLBACK_LEAF];
  const palette = [...SKY[weather], ...WEATHER_COLORS[weather], ...FIXED];
  for (let g = 0; g < MAX_LEAF_GROUPS; g++) palette.push(...leafRamp(colors2[g % colors2.length]));
  return palette;
}

// src/themes/bonsai/stage.ts
var WIDTH = 160;
var HEIGHT = 120;
var CENTER_X = 80;
var SOIL_Y = 88;
var TABLE_TOP = 96;
var BAYER = [0, 2, 3, 1];
function bayer(x, y) {
  return (BAYER[(y & 1) * 2 + (x & 1)] + 0.5) / 4;
}
function sky(canvas) {
  const bands = 4;
  for (let y = 0; y < TABLE_TOP; y++) {
    const v = y / TABLE_TOP * (bands - 1);
    const base = Math.min(bands - 2, Math.floor(v));
    const frac = Math.min(1, Math.max(0, (v - base - 0.4) / 0.2));
    for (let x = 0; x < WIDTH; x++) canvas.set(x, y, C.SKY0 + base + (frac > bayer(x, y) ? 1 : 0));
  }
}
function sun(canvas, x, y) {
  for (let j = -9; j <= 9; j++) {
    for (let i = -9; i <= 9; i++) {
      const d = Math.hypot(i, j);
      if (d > 5.5 && d < 9 && (d - 5.5) / 3.5 < bayer(x + i, y + j) * 0.7) canvas.set(x + i, y + j, C.SUN_GLOW);
    }
  }
  canvas.disc(x, y, 5, C.SUN);
}
function cloud(canvas, rng, cx, cy, size, overcast) {
  const puffs = 4 + Math.floor(size / 4);
  const spots = [];
  for (let i = 0; i < puffs; i++) {
    spots.push([cx + (i - puffs / 2) * size * 0.55 + rng.range(-2, 2), cy + rng.range(-2, 1), size * rng.range(0.45, 0.8)]);
  }
  if (overcast) for (const [x, y, r] of spots) canvas.ellipse(x, y + 2, r, r * 0.6, C.CLOUD_SHADE);
  for (const [x, y, r] of spots) canvas.ellipse(x, y, r, r * 0.6, C.CLOUD);
}
function hills(canvas, rng) {
  const layers = [
    [C.HILL_FAR, 74, 6],
    [C.HILL_NEAR, 82, 5]
  ];
  for (const [color, base, amp] of layers) {
    const p1 = rng.range(0, 6.28);
    const p2 = rng.range(0, 6.28);
    const f1 = rng.range(0.025, 0.045);
    const f2 = rng.range(0.07, 0.1);
    for (let x = 0; x < WIDTH; x++) {
      const top = Math.round(base - amp * (0.7 * Math.sin(x * f1 + p1) + 0.3 * Math.sin(x * f2 + p2)));
      for (let y = top; y < TABLE_TOP; y++) canvas.set(x, y, color);
    }
  }
}
function table(canvas, rng) {
  canvas.fillRect(0, TABLE_TOP, WIDTH, 10, C.SHELF_LIGHT);
  canvas.fillRect(0, TABLE_TOP + 10, WIDTH, HEIGHT - TABLE_TOP - 10, C.SHELF_MID);
  canvas.fillRect(0, TABLE_TOP + 10, WIDTH, 1, C.SHELF_DARK);
  for (let x = 0; x < WIDTH; x++) if (rng.chance(0.08)) canvas.set(x, TABLE_TOP + rng.int(1, 8), C.SHELF_MID);
  for (let i = 0; i < 40; i++) {
    const x = rng.int(0, WIDTH - 6);
    const y = rng.int(TABLE_TOP + 12, HEIGHT - 1);
    canvas.fillRect(x, y, rng.int(3, 8), 1, C.SHELF_DARK);
  }
  canvas.fillRect(0, HEIGHT - 1, WIDTH, 1, C.SHELF_DARK);
}
function pot(canvas) {
  const left = CENTER_X - 21;
  const rimTop = SOIL_Y + 1;
  canvas.ellipse(CENTER_X, TABLE_TOP + 6, 22, 3, C.SHELF_DARK);
  for (let row = 0; row < 11; row++) {
    const inset = row < 3 ? 0 : Math.floor((row - 2) / 3);
    const y = rimTop + row;
    canvas.fillRect(left + inset, y, 42 - inset * 2, 1, C.POT_MID);
    canvas.set(left + inset, y, C.POT_LIGHT);
    canvas.set(left + inset + 1, y, C.POT_LIGHT);
    canvas.set(left + 41 - inset, y, C.POT_DARK);
    canvas.set(left + 40 - inset, y, C.POT_DARK);
  }
  canvas.fillRect(left - 1, rimTop, 44, 3, C.POT_LIGHT);
  canvas.fillRect(left - 1, rimTop + 2, 44, 1, C.POT_DARK);
  canvas.fillRect(left + 3, rimTop + 6, 36, 1, C.POT_DARK);
  canvas.fillRect(left + 6, TABLE_TOP + 4, 4, 2, C.POT_DARK);
  canvas.fillRect(left + 32, TABLE_TOP + 4, 4, 2, C.POT_DARK);
}
function soil(canvas, rng) {
  canvas.ellipse(CENTER_X, SOIL_Y, 20, 2, C.SOIL);
  for (let i = 0; i < 26; i++) {
    const x = CENTER_X + rng.int(-18, 18);
    const y = SOIL_Y + rng.int(-1, 1);
    canvas.set(x, y, rng.chance(0.55) ? C.MOSS : C.SOIL_LIGHT);
  }
}
function paintStage(canvas, rng, weather) {
  sky(canvas);
  if (weather === "clear") {
    sun(canvas, 132, 20);
    cloud(canvas, rng.fork("cloud-a"), 34, 24, 9, false);
    cloud(canvas, rng.fork("cloud-b"), 100, 42, 7, false);
  } else {
    cloud(canvas, rng.fork("cloud-a"), 30, 20, 11, true);
    cloud(canvas, rng.fork("cloud-b"), 94, 14, 13, true);
    cloud(canvas, rng.fork("cloud-c"), 134, 36, 10, true);
  }
  hills(canvas, rng.fork("hills"));
  table(canvas, rng.fork("table"));
  pot(canvas);
  soil(canvas, rng.fork("soil"));
}

// src/themes/bonsai/motion.ts
var SWAY_REACH = 50;
var MAX_SWAY = 2.6;
function swayOffset(y, t) {
  const h = Math.min(1.2, Math.max(0, (SOIL_Y - y) / SWAY_REACH));
  return MAX_SWAY * h ** 1.6 * Math.sin(2 * Math.PI * t - h * 0.9);
}
function swayLimb(limb, t) {
  return { ...limb, points: limb.points.map((p) => ({ x: p.x + swayOffset(p.y, t), y: p.y })) };
}
function swayPad(pad, t) {
  return { ...pad, cx: pad.cx + swayOffset(pad.cy, t) };
}
function swayTree(tree, t) {
  return { limbs: tree.limbs.map((l) => swayLimb(l, t)), pads: tree.pads.map((p) => swayPad(p, t)) };
}

// src/themes/bonsai/paint.ts
function paintLimb(canvas, rng, limb) {
  const { points } = limb;
  const radiusAt = (t) => limb.startRadius + (limb.endRadius - limb.startRadius) * t;
  const stamps = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      stamps.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, r: radiusAt((i + f) / (points.length - 1)) });
    }
  }
  for (const pass of [C.TRUNK_DARK, C.TRUNK_MID, C.TRUNK_LIGHT]) {
    const shift = pass === C.TRUNK_DARK ? 0 : pass === C.TRUNK_MID ? 0.7 : 1.4;
    const shrink = pass === C.TRUNK_DARK ? 0 : pass === C.TRUNK_MID ? 0.6 : 1.1;
    for (const s of stamps) {
      const r = Math.max(0.4, s.r - shrink);
      if (r <= 0.5) canvas.set(s.x - shift * 0.5, s.y, pass);
      else canvas.ellipse(s.x - shift, s.y, r, Math.max(r, 0.5), pass);
    }
  }
  if (limb.startRadius > 2.5) {
    const base = points[0];
    for (const side of [-1, 1]) {
      canvas.ellipse(base.x + side * (limb.startRadius + 1.5), base.y, 2.5, 1, C.TRUNK_DARK);
      canvas.set(base.x + side * (limb.startRadius + 0.5), base.y - 1, C.TRUNK_MID);
    }
    for (let i = 0; i < 4; i++) canvas.set(base.x + rng.int(-1, 1) * limb.startRadius * 0.6, base.y - rng.int(1, 8), C.TRUNK_DARK);
  }
}
function blobs(rng, pad) {
  const count = 5 + Math.round(pad.rx / 2.2);
  const out = [{ x: pad.cx, y: pad.cy, r: pad.ry }];
  for (let i = 0; i < count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = Math.sqrt(rng.float());
    out.push({
      x: pad.cx + Math.cos(angle) * (pad.rx - pad.ry * 0.6) * dist,
      y: pad.cy + Math.sin(angle) * pad.ry * 0.45 * dist,
      r: pad.ry * rng.range(0.55, 0.9)
    });
  }
  return out;
}
function paintPad(canvas, rng, pad) {
  const dark = leafColor(pad.group, LEAF_DARK);
  const mid = leafColor(pad.group, LEAF_MID);
  const light = leafColor(pad.group, LEAF_LIGHT);
  const parts = blobs(rng, pad);
  for (const b of parts) canvas.disc(b.x, b.y, b.r, dark);
  for (const b of parts) canvas.disc(b.x - 1, b.y - 1.5, Math.max(1, b.r - 1.2), mid);
  for (const b of parts) {
    for (let x = Math.floor(b.x - b.r); x <= Math.ceil(b.x + b.r); x++) {
      const y = Math.round(b.y + b.r - 0.5);
      if (canvas.get(x, y) === mid && Math.hypot(x - b.x, b.r - 0.5) < b.r) canvas.set(x, y, dark);
    }
  }
  for (const b of parts) {
    if (b.r < 2) continue;
    canvas.disc(b.x - 2, b.y - 2.6, Math.max(0.6, b.r - 2.6), light);
  }
  const texture = Math.round(pad.rx * pad.ry * 0.35);
  for (let i = 0; i < texture; i++) {
    const x = Math.round(pad.cx + rng.range(-pad.rx, pad.rx));
    const y = Math.round(pad.cy + rng.range(-pad.ry, pad.ry * 0.7));
    const here = canvas.get(x, y);
    if (here === mid) canvas.set(x, y, rng.chance(0.55) ? light : dark);
    else if (here === light && rng.chance(0.3)) canvas.set(x, y, mid);
  }
}
function paintSpirit(canvas, at, tilt, blink = false) {
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  canvas.fillRect(x - 1, y - 3, 3, 3, C.SPIRIT);
  canvas.fillRect(x + 1, y - 3, 1, 3, C.SPIRIT_SHADE);
  const hx = x + tilt;
  const hy = y - 9;
  canvas.ellipse(hx, hy + 2, 4, 3, C.SPIRIT);
  canvas.fillRect(hx + 3, hy + 1, 1, 3, C.SPIRIT_SHADE);
  canvas.fillRect(hx - 2, hy + 5, 5, 1, C.SPIRIT_SHADE);
  const eyeHeight = blink ? 1 : 2;
  canvas.fillRect(hx - 2, hy + 3 - eyeHeight, 1, eyeHeight, C.SPIRIT_EYE);
  canvas.fillRect(hx + 1, hy + 3 - eyeHeight, 1, eyeHeight, C.SPIRIT_EYE);
  canvas.set(hx, hy + 4, C.SPIRIT_EYE);
}
function placeBlossoms(rng, pads, amount) {
  const total = pads.reduce((sum, p) => sum + p.rx * p.ry, 0);
  const count = Math.round(Math.min(1, Math.max(0, amount)) * total * 0.07);
  const out = [];
  for (let i = 0; i < count; i++) {
    let roll = rng.range(0, total);
    const pad = pads.find((p) => (roll -= p.rx * p.ry) <= 0) ?? pads[0];
    const angle = rng.range(0, Math.PI * 2);
    const dist = Math.sqrt(rng.range(0.1, 0.8));
    out.push({
      x: Math.round(pad.cx + Math.cos(angle) * pad.rx * dist),
      y: Math.round(pad.cy + Math.min(0.2, Math.sin(angle)) * pad.ry * dist),
      swayY: pad.cy,
      extra: rng.chance(0.5)
    });
  }
  return out;
}
function paintBlossom(canvas, blossom, dx) {
  const x = Math.round(blossom.x + dx);
  canvas.set(x, blossom.y, C.PETAL);
  canvas.set(x + 1, blossom.y, C.PETAL_LIGHT);
  if (blossom.extra) canvas.set(x, blossom.y + 1, C.PETAL);
}
var VISIBLE_SHARE = 0.85;
function paintFaller(canvas, f, t) {
  const u = (t + f.phase) % 1;
  if (u > VISIBLE_SHARE) return;
  const v = u / VISIBLE_SHARE;
  const x = Math.round(f.x + f.drift * Math.sin(v * Math.PI * 3));
  const y = Math.round(f.fromY + (f.toY - f.fromY) * v);
  canvas.set(x, y, f.color);
  if (f.petal && Math.floor(v * 7) % 2 === 0) canvas.set(x + 1, y, C.PETAL_LIGHT);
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

// src/themes/bonsai/tree.ts
var MIN_PERCH_GAP = 14;
var TABLE_SEAT_Y = 101;
var lerp = (a, b, t) => a + (b - a) * t;
var rad = (deg) => deg * Math.PI / 180;
function trunkLimb(rng, g) {
  const height = lerp(13, 46, g);
  const steps = Math.max(4, Math.ceil(height / 3));
  const amp = lerp(2, 7, g) * rng.range(0.7, 1.2);
  const phase = rng.range(0, Math.PI * 2);
  const slant = rng.range(-6, 6) * g;
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sway = amp * (Math.sin(t * Math.PI * 1.6 + phase) - Math.sin(phase)) * t;
    points.push({ x: CENTER_X + sway + slant * t, y: SOIL_Y - t * height });
  }
  return { points, startRadius: lerp(1.6, 5, g), endRadius: lerp(0.9, 1.5, g) };
}
function branchLimb(rng, from, side, length, rise) {
  const steps = 6;
  const points = [from];
  let { x, y } = from;
  for (let i = 1; i <= steps; i++) {
    const angle = rad(rise + (i / steps - 0.5) * 30);
    x += side * Math.cos(angle) * (length / steps);
    y -= Math.sin(angle) * (length / steps);
    points.push({ x, y });
  }
  return { points, startRadius: Math.max(1, length / 14), endRadius: 0.6 };
}
function pointAlong(limb, t) {
  const f = t * (limb.points.length - 1);
  const i = Math.min(limb.points.length - 2, Math.floor(f));
  const a = limb.points[i];
  const b = limb.points[i + 1];
  return { x: lerp(a.x, b.x, f - i), y: lerp(a.y, b.y, f - i) };
}
var clampPad = (pad) => ({
  ...pad,
  cx: Math.min(WIDTH - 6 - pad.rx, Math.max(6 + pad.rx, pad.cx)),
  cy: Math.max(8 + pad.ry, pad.cy)
});
function generateTree(params) {
  const g = Math.min(1, Math.max(0, params.growth));
  const root = new Rng(`tree:${params.seed}`);
  const shape = root.fork("shape");
  const style = root.fork("style");
  const trunk = trunkLimb(shape, g);
  const limbs = [trunk];
  const pads = [];
  const groups = Math.max(1, Math.min(MAX_LEAF_GROUPS, params.leafGroups));
  const nextGroup = (first) => {
    if (first || groups === 1) return 0;
    const roll = style.float();
    return roll < 0.5 ? 0 : roll < 0.8 ? Math.min(1, groups - 1) : groups - 1;
  };
  const top = trunk.points[trunk.points.length - 1];
  const crownRx = lerp(7, 19, g) * style.range(0.9, 1.1);
  pads.push(clampPad({ cx: top.x, cy: top.y - 3, rx: crownRx, ry: crownRx * 0.55, group: nextGroup(true) }));
  const branches = Math.round(lerp(0, 6, Math.min(1, g * 1.15)));
  const firstSide = shape.chance(0.5) ? 1 : -1;
  for (let i = 0; i < branches; i++) {
    const side = i % 2 === 0 ? firstSide : -firstSide;
    const t = lerp(0.3, 0.82, (i + shape.range(0.2, 0.8)) / branches);
    const anchor = pointAlong(trunk, t);
    const length = lerp(8, 24, g) * (1.2 - 0.55 * t) * shape.range(0.85, 1.15);
    const limb = branchLimb(shape, anchor, side, length, shape.range(24, 42));
    limbs.push(limb);
    const tip = limb.points[limb.points.length - 1];
    const rx = lerp(5.5, 14, g) * (1.1 - 0.35 * t) * style.range(0.85, 1.15);
    pads.push(clampPad({ cx: tip.x, cy: tip.y - 2, rx, ry: rx * style.range(0.5, 0.62), group: nextGroup(false) }));
    if (g > 0.4 && style.chance(0.65)) {
      const from = pointAlong(limb, 0.55);
      const twig = branchLimb(shape, from, side, length * 0.45, shape.range(45, 65));
      limbs.push(twig);
      const end = twig.points[twig.points.length - 1];
      const trx = rx * 0.6;
      pads.push(clampPad({ cx: end.x, cy: end.y - 2, rx: trx, ry: trx * 0.55, group: nextGroup(false) }));
    }
  }
  const perchRng = root.fork("perches");
  const order = perchRng.shuffle(pads);
  const candidates = [
    ...order.map((pad) => ({ x: pad.cx + perchRng.range(-0.3, 0.3) * pad.rx, y: pad.cy - pad.ry * 0.45, swayY: pad.cy })),
    ...order.map((pad) => ({ x: pad.cx - 0.7 * pad.rx, y: pad.cy + pad.ry * 0.1, swayY: pad.cy }))
  ];
  const spaced = [];
  const crowded = [];
  for (const spot of candidates) {
    const far = spaced.every((p) => Math.hypot(p.x - spot.x, p.y - spot.y) >= MIN_PERCH_GAP);
    (far ? spaced : crowded).push(spot);
  }
  const table2 = [
    { x: CENTER_X - 34, y: TABLE_SEAT_Y, swayY: SOIL_Y },
    { x: CENTER_X + 34, y: TABLE_SEAT_Y, swayY: SOIL_Y }
  ];
  const perches = [...spaced, ...table2, ...crowded];
  return { limbs, pads, perches };
}

// src/themes/bonsai/scene.ts
var MAX_SPIRITS = 6;
var DEFAULT_FRAMES = 36;
var FRAME_DELAY_MS = 100;
var POT_LEFT = 59;
var POT_RIGHT = 101;
var TABLE_SURFACE = 99;
function makeFallers(rng, pads, growth, blossoms) {
  const out = [];
  const petals = Math.round(blossoms * 8);
  const leaves = 2 + Math.round(growth * 4);
  for (let i = 0; i < petals + leaves; i++) {
    const pad = rng.pick(pads);
    const petal = i < petals;
    const x = pad.cx + rng.range(-0.8, 0.8) * pad.rx;
    const overPot = x > POT_LEFT && x < POT_RIGHT;
    out.push({
      x,
      fromY: pad.cy + pad.ry * 0.5,
      toY: overPot ? SOIL_Y - 1 : TABLE_SURFACE + rng.int(0, 5),
      drift: rng.range(2, 5) * (rng.chance(0.5) ? 1 : -1),
      phase: rng.float(),
      color: petal ? C.PETAL : leafColor(pad.group, rng.chance(0.5) ? LEAF_LIGHT : LEAF_MID),
      petal
    });
  }
  return out;
}
function prepare(params) {
  const root = new Rng(`scene:${params.seed}`);
  const background = new Canvas(WIDTH, HEIGHT);
  paintStage(background, root.fork("stage"), params.weather);
  const groups = Math.min(MAX_LEAF_GROUPS, Math.max(1, params.leafColors.length));
  const tree = generateTree({ seed: params.seed, growth: params.growth, leafGroups: groups });
  const padOrder = tree.pads.map((_, i) => i).sort((a, b) => tree.pads[a].cy - tree.pads[b].cy);
  const count = Math.min(MAX_SPIRITS, Math.max(0, Math.floor(params.spirits)), tree.perches.length);
  const mood = root.fork("spirits");
  return {
    params,
    background,
    tree,
    padOrder,
    blossoms: placeBlossoms(root.fork("blossoms"), tree.pads, params.blossoms),
    spirits: tree.perches.slice(0, count).map((perch) => ({
      perch,
      tiltPhase: mood.float(),
      blinkAt: mood.float()
    })),
    fallers: makeFallers(root.fork("fall"), tree.pads, params.growth, params.blossoms)
  };
}
function tiltAt(spirit, t) {
  const wave = Math.sin(2 * Math.PI * (t + spirit.tiltPhase));
  return wave > 0.45 ? 1 : wave < -0.45 ? -1 : 0;
}
function drawFrame(p, frame, frames) {
  const t = frame / frames;
  const canvas = new Canvas(WIDTH, HEIGHT);
  canvas.pixels.set(p.background.pixels);
  const paint = new Rng(`paint:${p.params.seed}`);
  const swayed = swayTree(p.tree, t);
  swayed.limbs.forEach((limb, i) => paintLimb(canvas, paint.fork(`limb:${i}`), limb));
  for (const i of p.padOrder) paintPad(canvas, paint.fork(`pad:${i}`), swayed.pads[i]);
  for (const b of p.blossoms) paintBlossom(canvas, b, swayOffset(b.swayY, t));
  p.spirits.forEach((s) => {
    const at = { x: s.perch.x + swayOffset(s.perch.swayY, t), y: s.perch.y };
    const blink = frame === Math.floor(s.blinkAt * frames);
    paintSpirit(canvas, at, tiltAt(s, t), blink);
  });
  for (const f of p.fallers) paintFaller(canvas, f, t);
  return canvas;
}
function renderAnimation(params, frames = DEFAULT_FRAMES) {
  if (!Number.isInteger(frames) || frames < 1) throw new RangeError("frames must be a positive integer");
  const prepared = prepare(params);
  return {
    width: WIDTH,
    height: HEIGHT,
    palette: buildPalette(params.weather, params.leafColors),
    frames: Array.from({ length: frames }, (_, i) => drawFrame(prepared, i, frames).pixels),
    delayMs: FRAME_DELAY_MS
  };
}

// src/themes/bonsai/index.ts
var bonsai = {
  name: "bonsai",
  description: "A potted bonsai that grows with your year, with tree spirits for your streaks.",
  render: (activity) => renderAnimation(sceneFromActivity(activity))
};

// src/art/dither.ts
var BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function bayer4(x, y) {
  return (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

// src/themes/cosmos/palette.ts
var colors = [];
function add(hex2) {
  colors.push(parseHexColor(hex2));
  return colors.length - 1;
}
function addAll(table2) {
  const out = {};
  for (const key of Object.keys(table2)) out[key] = add(table2[key]);
  return out;
}
var P = addAll({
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
  streakDim: "#6a5a2a",
  streakMid: "#d9b84a",
  streakBright: "#fff2a8",
  text: "#e6ebff",
  textShadow: "#04050d",
  accentDust: "#e8d9a0",
  accentComet: "#78bdea",
  accentPlanet: "#dca86a",
  accentStar: "#ffe36a",
  accentHole: "#ff9a2e"
});
var ACCENTS = [P.accentDust, P.accentComet, P.accentPlanet, P.accentStar, P.accentHole];
var BASE_COLORS = colors.slice();
var FALLBACK_PARTICLE = [143, 180, 255];
function particleRamp([r, g, b]) {
  const lift = Math.max(1, 150 / Math.max(r, g, b, 1));
  const mid = [Math.min(255, r * lift), Math.min(255, g * lift), Math.min(255, b * lift)].map(Math.round);
  const mix = (c, to, amount) => [0, 1, 2].map((i) => Math.round(c[i] + (to - c[i]) * amount));
  return [mix(mid, 20, 0.55), mid, mix(mid, 255, 0.6)];
}
function particlePalette(languageColors) {
  const source = languageColors.length > 0 ? languageColors.slice(0, 3) : [FALLBACK_PARTICLE];
  const colors2 = [...BASE_COLORS];
  const ramps = source.map((c) => particleRamp(c).map((shade) => colors2.push(shade) - 1));
  return { colors: colors2, ramps };
}

// src/themes/cosmos/space.ts
var WIDTH2 = 160;
var HEIGHT2 = 120;
var CENTER_X2 = 80;
var CENTER_Y = 50;
function backdrop(canvas, rng) {
  const patches = Array.from({ length: 3 }, () => ({
    x: rng.range(10, 150),
    y: rng.range(8, 100),
    rx: rng.range(28, 46),
    ry: rng.range(14, 24)
  }));
  for (let y = 0; y < HEIGHT2; y++) {
    for (let x = 0; x < WIDTH2; x++) {
      let glow2 = 0;
      for (const p of patches) {
        const d = Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry);
        glow2 = Math.max(glow2, 1 - d);
      }
      let color = P.space0;
      if (glow2 > 0) {
        const level = glow2 * 1.7;
        if (level > bayer4(x, y) + 0.5) color = P.space3;
        else if (level > bayer4(x, y)) color = P.space2;
      }
      canvas.set(x, y, color);
    }
  }
}
function placeStars(rng, count = 70) {
  return Array.from({ length: count }, () => {
    const roll = rng.float();
    return {
      x: rng.int(1, WIDTH2 - 2),
      y: rng.int(1, HEIGHT2 - 2),
      level: roll < 0.7 ? 0 : roll < 0.93 ? 1 : 2
    };
  });
}
var LEVEL_COLOR = [P.starDim, P.starMid, P.starBright];
function paintStar(canvas, star2, bright = star2.level) {
  const color = LEVEL_COLOR[bright];
  canvas.set(star2.x, star2.y, color);
  if (star2.level === 2 && bright === 2) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) canvas.set(star2.x + dx, star2.y + dy, P.starMid);
  }
}
function paintSpace(canvas, rng) {
  backdrop(canvas, rng.fork("nebula"));
  const stars = placeStars(rng.fork("stars"));
  for (const s of stars) paintStar(canvas, s);
  return stars;
}

// src/themes/cosmos/bodies.ts
var STAGE_NAMES = ["dust", "comet", "planet", "star", "black hole"];
var TAU = Math.PI * 2;
var LIGHT = normalize([-0.55, -0.6, 0.58]);
function normalize(v) {
  const n = Math.hypot(v[0], v[1], v[2]);
  return v.map((c) => c / n);
}
function glow(canvas, cx, cy, inner, outer, color, strength = 1) {
  const reach = Math.ceil(outer);
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const d = Math.hypot(x, y);
      if (d < inner || d > outer) continue;
      const density = (1 - (d - inner) / (outer - inner)) ** 1.6 * strength;
      if (density > bayer4(cx + x, cy + y)) canvas.set(cx + x, cy + y, color);
    }
  }
}
function dust(canvas, rng, t) {
  const pulse = 0.8 + 0.2 * Math.sin(TAU * 2 * t);
  glow(canvas, CENTER_X2, CENTER_Y, 1, 8, P.dust0, pulse);
  glow(canvas, CENTER_X2, CENTER_Y, 1, 5, P.dust1, 0.8 * pulse);
  canvas.fillRect(CENTER_X2 - 1, CENTER_Y - 1, 3, 3, P.dust2);
  canvas.set(CENTER_X2 - 1, CENTER_Y - 1, P.dust3);
  canvas.set(CENTER_X2, CENTER_Y, P.dust3);
  for (let i = 0; i < 9; i++) {
    const angle = rng.range(0, TAU) + TAU * t;
    const dist = rng.range(7, 17);
    canvas.set(CENTER_X2 + Math.cos(angle) * dist, CENTER_Y + Math.sin(angle) * dist * 0.7, i < 3 ? P.dust2 : P.dust0);
  }
}
function comet(canvas, rng, t) {
  const length = 54;
  const dirX = Math.cos(-0.62);
  const dirY = Math.sin(-0.62);
  const normX = -dirY;
  const normY = dirX;
  const tail = (colors2, width, curve, spread, reach) => {
    for (let t2 = 2; t2 < reach; t2++) {
      const fade = 1 - t2 / reach;
      const w = width * (0.35 + 0.65 * fade) + 0.4;
      for (let d = -w; d <= w; d += 0.5) {
        const px = CENTER_X2 + dirX * t2 + normX * d + curve * t2 * t2 * 0.01 * normX;
        const py = CENTER_Y + dirY * t2 + normY * d + curve * t2 * t2 * 0.01 * normY;
        const strength = fade ** 1.2 * (1 - Math.abs(d) / (w + 0.6)) + (rng.float() - 0.5) * spread;
        const pick = strength > 0.62 ? 0 : strength > 0.4 ? 1 : strength > 0.2 ? 2 : -1;
        if (pick < 0 || strength < 0.2 + bayer4(Math.round(px), Math.round(py)) * 0.25) continue;
        canvas.set(px, py, colors2[pick]);
      }
    }
  };
  tail([P.tail2, P.tail1, P.tail0], 5, 3.2, 0.1, length * 0.85);
  tail([P.ice3, P.ice2, P.ice1], 3, 0, 0.08, length);
  const pulse = 0.85 + 0.15 * Math.sin(TAU * 2 * t);
  glow(canvas, CENTER_X2, CENTER_Y, 2, 9, P.ice1, pulse);
  glow(canvas, CENTER_X2, CENTER_Y, 2, 6, P.ice2, pulse);
  canvas.disc(CENTER_X2, CENTER_Y, 3, P.ice3);
  canvas.set(CENTER_X2 + 2, CENTER_Y + 2, P.ice2);
  canvas.set(CENTER_X2 + 2, CENTER_Y + 1, P.ice2);
  canvas.set(CENTER_X2 + 1, CENTER_Y + 2, P.ice2);
  canvas.disc(CENTER_X2 - 1, CENTER_Y - 1, 1, P.ice4);
  for (let i = 0; i < 6; i++) {
    const t2 = rng.range(6, length * 0.9);
    canvas.set(CENTER_X2 + dirX * t2 + rng.range(-4, 4), CENTER_Y + dirY * t2 + rng.range(-4, 4), P.ice4);
  }
}
var BANDS = [
  { light: P.cream, mid: P.creamMid, dark: P.creamDark },
  { light: P.tan, mid: P.tanMid, dark: P.tanDark },
  { light: P.rust, mid: P.rustMid, dark: P.rustDark },
  { light: P.umber, mid: P.umberMid, dark: P.umberDark }
];
var BAND_ORDER = [0, 1, 0, 2, 1, 3, 2, 1, 0, 1, 2, 3];
function ring(canvas, radius, front) {
  const tilt = -0.2;
  const flatten = 0.27;
  for (let y = -16; y <= 16; y++) {
    for (let x = -34; x <= 34; x++) {
      const ry = y - x * tilt * 0.45;
      const rad2 = Math.hypot(x, ry / flatten);
      if (rad2 < radius + 3 || rad2 > radius + 15) continue;
      if (rad2 > radius + 8.5 && rad2 < radius + 10) continue;
      const onFront = ry > 0;
      if (onFront !== front) continue;
      const color = rad2 < radius + 8.5 ? P.ringLight : rad2 < radius + 13 ? P.ringMid : P.ringDark;
      canvas.set(CENTER_X2 + x, CENTER_Y + y, color);
    }
  }
}
function planet(canvas, rng, t) {
  const r = 13;
  const phase = rng.range(0, 6);
  ring(canvas, r, false);
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r + 0.4) continue;
      const nx = x / r;
      const ny = y / r;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const lat = ny * 0.97 + nx * 0.22;
      const wobble = Math.sin(nx * 5 + phase + TAU * t) * 0.05 + Math.sin(nx * 11 + ny * 3) * 0.02;
      const slot = Math.floor((lat + wobble + 1) / 2 * BAND_ORDER.length);
      const band = BANDS[BAND_ORDER[Math.min(BAND_ORDER.length - 1, Math.max(0, slot))]];
      const lit = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      const level = lit + (bayer4(CENTER_X2 + x, CENTER_Y + y) - 0.5) * 0.22;
      let color = level > 0.45 ? band.light : level > 0.08 ? band.mid : band.dark;
      if (d > r - 1 && lit > 0.2) color = P.atmosphere;
      canvas.set(CENTER_X2 + x, CENTER_Y + y, color);
    }
  }
  ring(canvas, r, true);
}
function star(canvas, rng, t) {
  const r = 13;
  const pulse = 0.9 + 0.1 * Math.sin(TAU * 2 * t);
  const flare = Math.round(3 * Math.sin(TAU * 2 * t));
  glow(canvas, CENTER_X2, CENTER_Y, r - 1, r + 17, P.coronaFaint, pulse);
  glow(canvas, CENTER_X2, CENTER_Y, r - 1, r + 11, P.coronaRed, pulse);
  glow(canvas, CENTER_X2, CENTER_Y, r - 1, r + 6, P.coronaOrange, pulse);
  for (const [dx, dy, len] of [[1, 0, 38], [-1, 0, 38], [0, 1, 30], [0, -1, 30]]) {
    const reach = len + flare;
    for (let t2 = r; t2 < reach; t2++) {
      const fade = 1 - (t2 - r) / (reach - r);
      const color = fade > 0.6 ? P.sunYellow : fade > 0.3 ? P.sunOrange : P.coronaOrange;
      if (fade > 0.15 + bayer4(CENTER_X2 + dx * t2, CENTER_Y + dy * t2) * 0.3) canvas.set(CENTER_X2 + dx * t2, CENTER_Y + dy * t2, color);
    }
  }
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    for (let k = r; k < r + 11; k++) if (k < r + 4 || k % 2 === 0) canvas.set(CENTER_X2 + dx * k * 0.72, CENTER_Y + dy * k * 0.72, P.sunOrange);
  }
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y) / r;
      if (d > 1.03) continue;
      const u = rng.float();
      const grain = (u - 0.5) * 0.24 + 0.09 * Math.sin(TAU * 2 * t + u * TAU);
      const heat = 1 - d * d * 0.85 + grain;
      const color = heat > 0.78 ? P.sunWhite : heat > 0.5 ? P.sunYellow : heat > 0.25 ? P.sunOrange : P.sunRed;
      canvas.set(CENTER_X2 + x, CENTER_Y + y, color);
    }
  }
}
function blackHole(canvas, t) {
  const r = 11;
  const flatten = 0.26;
  const hotness = (rad2, x, ry) => {
    const boost = x < 0 ? 0.08 : -0.06;
    const swirl = 0.13 * Math.sin(3 * Math.atan2(ry / flatten, x) - TAU * 2 * t);
    return 1 - (rad2 - 13) / 20 + boost + swirl;
  };
  const accretion = (front) => {
    for (let y = -14; y <= 14; y++) {
      for (let x = -34; x <= 34; x++) {
        const ry = y + x * 0.1;
        const rad2 = Math.hypot(x, ry / flatten);
        if (rad2 < 13 || rad2 > 33) continue;
        if (ry > 0 !== front) continue;
        const h = hotness(rad2, x, ry) + (bayer4(CENTER_X2 + x, CENTER_Y + y) - 0.5) * 0.18;
        const color = h > 0.85 ? P.hot0 : h > 0.65 ? P.hot1 : h > 0.45 ? P.hot2 : h > 0.25 ? P.hot3 : h > 0.08 ? P.hot4 : P.hot5;
        if (h > 0.02) canvas.set(CENTER_X2 + x, CENTER_Y + y, color);
      }
    }
  };
  accretion(false);
  canvas.disc(CENTER_X2, CENTER_Y, r, P.hole);
  canvas.set(CENTER_X2, CENTER_Y - r, P.holeRim);
  for (let a = 0; a < 360; a += 1) {
    const rad2 = a * Math.PI / 180;
    const upper = Math.sin(rad2) < -0.15;
    if (!upper) continue;
    const reach = r + 2;
    canvas.set(CENTER_X2 + Math.cos(rad2) * reach, CENTER_Y + Math.sin(rad2) * reach, Math.abs(Math.cos(rad2)) < 0.6 ? P.hot0 : P.hot1);
    canvas.set(CENTER_X2 + Math.cos(rad2) * (reach + 1), CENTER_Y + Math.sin(rad2) * (reach + 1), Math.abs(Math.cos(rad2)) < 0.5 ? P.hot2 : P.hot3);
  }
  accretion(true);
}
function paintBody(canvas, rng, stage, t = 0) {
  switch (stage) {
    case 0:
      return dust(canvas, rng, t);
    case 1:
      return comet(canvas, rng, t);
    case 2:
      return planet(canvas, rng, t);
    case 3:
      return star(canvas, rng, t);
    default:
      return blackHole(canvas, t);
  }
}

// src/themes/cosmos/particles.ts
var TAU2 = Math.PI * 2;
var SQUASH = 0.38;
var ROLL = -0.14;
var OUTER_RADIUS = 70;
var SPEED_TIERS = [
  [13, 4],
  [59, 3],
  [159, 2],
  [Infinity, 1]
];
function levelFor(count) {
  return count <= 2 ? 0 : count <= 6 ? 1 : 2;
}
function sizeFor(count) {
  return count <= 3 ? 0 : count <= 9 ? 1 : 2;
}
function revolutionsFor(age) {
  return SPEED_TIERS.find(([max]) => age <= max)[1];
}
function radiusFor(age, span, inner) {
  const share = span <= 0 ? 0 : Math.min(1, age / span);
  return inner + (OUTER_RADIUS - inner) * share ** 0.8;
}
function makeParticles(activity, shares, inner, streak, rng) {
  const { days } = activity;
  const span = days.length - 1;
  const out = [];
  days.forEach((day, i) => {
    if (day.count <= 0) return;
    const age = span - i;
    const roll = rng.float();
    const boost = age < streak ? 1 : 0;
    out.push({
      age,
      radius: radiusFor(age, span, inner),
      revolutions: revolutionsFor(age),
      phase: rng.float() * TAU2,
      ramp: Math.max(0, shares.findIndex((s) => roll <= s)),
      level: Math.min(2, levelFor(day.count) + boost),
      size: sizeFor(day.count)
    });
  });
  return out;
}
function orbitPoint(radius, angle) {
  const ex = Math.cos(angle) * radius;
  const ey = Math.sin(angle) * radius * SQUASH;
  return {
    x: CENTER_X2 + ex * Math.cos(ROLL) - ey * Math.sin(ROLL),
    y: CENTER_Y + ex * Math.sin(ROLL) + ey * Math.cos(ROLL),
    front: Math.sin(angle) > 0
  };
}
function paintParticle(canvas, p, ramps, t, front) {
  const at = orbitPoint(p.radius, p.phase + TAU2 * p.revolutions * t);
  if (at.front !== front) return;
  const color = ramps[p.ramp][p.level];
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  if (p.size === 0) {
    canvas.set(x, y, color);
  } else if (p.size === 1) {
    canvas.fillRect(x, y, 2, 2, color);
  } else {
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) canvas.set(x + dx, y + dy, color);
  }
}
var STREAK_MID = 7;
var STREAK_FULL = 30;
function paintStreakRing(canvas, streak, span, inner, t, front) {
  if (streak <= 0) return;
  const color = streak >= STREAK_FULL ? P.streakBright : streak >= STREAK_MID ? P.streakMid : P.streakDim;
  const edge = radiusFor(streak - 1, span, inner) + 2.5;
  const rings = streak >= STREAK_FULL ? [edge, edge + 2] : [edge];
  for (const [i, radius] of rings.entries()) {
    const steps = Math.ceil(radius * 8);
    for (let s = 0; s < steps; s++) {
      const angle = s / steps * TAU2;
      if (Math.sin(12 * angle + (i === 0 ? -1 : 1) * TAU2 * 2 * t) < -0.1) continue;
      const at = orbitPoint(radius, angle);
      if (at.front === front) canvas.set(at.x, at.y, color);
    }
  }
}

// src/art/font.ts
var GLYPHS = {
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  J: "001001001101010",
  K: "10011010110010101001",
  L: "100100100100111",
  M: "1000111011101011000110001",
  N: "1000111001101011001110001",
  O: "010101101101010",
  P: "110101110100100",
  Q: "010101101110011",
  R: "110101110101101",
  S: "011100010001110",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "1000110001101011101110001",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "111001111100111",
  "3": "110001010001110",
  "4": "101101111001001",
  "5": "111100110001110",
  "6": "011100111101111",
  "7": "111001010010010",
  "8": "111101111101111",
  "9": "111101111001110",
  ",": "000000000010100",
  ".": "000000000000010",
  "-": "000000111000000",
  " ": "000000000000000"
};
var GLYPH_WIDTH = 3;
var GLYPH_HEIGHT = 5;
function glyphWidth(ch) {
  const rows = GLYPHS[ch];
  return rows === void 0 ? GLYPH_WIDTH : rows.length / GLYPH_HEIGHT;
}
function textWidth(text, scale = 1) {
  let cells = 0;
  let count = 0;
  for (const ch of text.toUpperCase()) {
    cells += glyphWidth(ch) + 1;
    count++;
  }
  return count === 0 ? 0 : (cells - 1) * scale;
}
function drawText(canvas, text, x, y, color, scale = 1) {
  let cursor = x;
  for (const ch of text.toUpperCase()) {
    const rows = GLYPHS[ch];
    if (rows !== void 0) {
      const w = rows.length / GLYPH_HEIGHT;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i] !== "1") continue;
        canvas.fillRect(cursor + i % w * scale, y + Math.floor(i / w) * scale, scale, scale, color);
      }
    }
    cursor += (glyphWidth(ch) + 1) * scale;
  }
}

// src/themes/cosmos/readout.ts
var NAME_Y = 91;
var NAME_SCALE = 2;
var COUNT_Y = NAME_Y + GLYPH_HEIGHT * NAME_SCALE + 4;
function centered(canvas, text, y, color, scale) {
  const x = Math.round((WIDTH2 - textWidth(text, scale)) / 2);
  drawText(canvas, text, x + 1, y + 1, P.textShadow, scale);
  drawText(canvas, text, x, y, color, scale);
}
function paintReadout(canvas, stageName, stage, total) {
  centered(canvas, stageName, NAME_Y, ACCENTS[stage], NAME_SCALE);
  centered(canvas, `${Math.round(total)} CONTRIBUTIONS`, COUNT_Y, P.text, 1);
}

// src/themes/cosmos/stage.ts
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
var FRAME_DELAY_MS2 = 90;
var TAU3 = Math.PI * 2;
var INNER_ORBIT = [14, 16, 32, 26, 40];
var cosmos = {
  name: "cosmos",
  description: "A body that evolves from dust to comet, planet, star and black hole, orbited by your days.",
  render(activity, options) {
    const rng = new Rng(`cosmos:${activity.login.toLowerCase()}`);
    const stage = stageIndex(activity.total, options?.thresholds);
    const streaks = computeStreaks(activity.days);
    const inner = INNER_ORBIT[stage];
    const span = activity.days.length - 1;
    const languages = topLanguages(activity);
    const colored = languages.filter((l) => l.color !== null && parseHexColor(l.color) !== null);
    const { colors: colors2, ramps } = particlePalette(colored.map((l) => parseHexColor(l.color)));
    const totalSize = colored.reduce((sum, l) => sum + l.size, 0);
    let running = 0;
    const shares = colored.length > 0 ? colored.map((l) => running += l.size / totalSize) : [1];
    const particles = makeParticles(activity, shares, inner, streaks.current, rng.fork("particles"));
    particles.sort((a, b) => b.age - a.age);
    const base = new Canvas(WIDTH2, HEIGHT2);
    const stars = paintSpace(base, rng.fork("space"));
    const twinkling = rng.fork("twinkle");
    const twinklers = stars.filter((s) => s.level > 0).map((star2) => ({ star: star2, cycles: twinkling.int(1, 3), phase: twinkling.float() * TAU3 }));
    const frames = Array.from({ length: FRAMES }, (_, frame) => {
      const t = frame / FRAMES;
      const canvas = new Canvas(WIDTH2, HEIGHT2);
      canvas.pixels.set(base.pixels);
      for (const w of twinklers) {
        if (Math.sin(TAU3 * w.cycles * t + w.phase) > 0.75) paintStar(canvas, w.star, w.star.level - 1);
      }
      paintStreakRing(canvas, streaks.current, span, inner, t, false);
      for (const p of particles) paintParticle(canvas, p, ramps, t, false);
      paintBody(canvas, rng.fork("body"), stage, t);
      paintStreakRing(canvas, streaks.current, span, inner, t, true);
      for (const p of particles) paintParticle(canvas, p, ramps, t, true);
      paintReadout(canvas, STAGE_NAMES[stage].toUpperCase(), stage, activity.total);
      return canvas.pixels;
    });
    return { width: WIDTH2, height: HEIGHT2, palette: colors2, frames, delayMs: FRAME_DELAY_MS2 };
  }
};

// src/themes/index.ts
var ALL = [bonsai, cosmos];
var DEFAULT_THEME = "bonsai";
function themeNames() {
  return ALL.map((t) => t.name);
}
function getTheme(name) {
  const theme = ALL.find((t) => t.name === name);
  if (!theme) throw new RangeError(`unknown theme "${name}", choose one of: ${themeNames().join(", ")}`);
  return theme;
}

// src/generate.ts
var DEFAULT_SCALE = 4;
var MAX_SCALE = 8;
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
  const gif = renderGif(activity, scale, theme, { thresholds: options.thresholds });
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, gif);
  return { path: options.out, bytes: gif.length, login: activity.login };
}

// src/cli.ts
var VERSION = "0.1.0";
var USAGE = `akpixelart - your GitHub activity as animated pixel art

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
