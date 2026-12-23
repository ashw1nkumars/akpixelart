import { lzwEncode } from "./lzw.js";

export type Rgb = readonly [number, number, number];

export interface GifFrame {
  /** One palette index per pixel, row-major, width * height entries. */
  pixels: Uint8Array;
  delayMs: number;
}

export interface GifOptions {
  width: number;
  height: number;
  /** 1 to 256 colors. Shared by every frame. */
  palette: readonly Rgb[];
  frames: readonly GifFrame[];
  /** Number of times to repeat after the first play. 0 loops forever. */
  loopCount?: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

class ByteSink {
  private parts: Uint8Array[] = [];
  private small: number[] = [];

  push(...values: number[]): void {
    this.small.push(...values);
  }

  append(data: Uint8Array): void {
    this.flush();
    this.parts.push(data);
  }

  private flush(): void {
    if (this.small.length > 0) this.parts.push(Uint8Array.from(this.small));
    this.small = [];
  }

  toBytes(): Uint8Array {
    this.flush();
    return Buffer.concat(this.parts);
  }
}

function u16(value: number): number[] {
  return [value & 0xff, (value >> 8) & 0xff];
}

function validate(opts: GifOptions): void {
  const { width, height, palette, frames } = opts;
  const dimOk = (n: number) => Number.isInteger(n) && n >= 1 && n <= 0xffff;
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

/** Smallest bounding box of pixels that differ between two frames, or null if identical. */
function diffRect(prev: Uint8Array, next: Uint8Array, width: number, height: number): Rect | null {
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

function crop(pixels: Uint8Array, width: number, rect: Rect): Uint8Array {
  const out = new Uint8Array(rect.w * rect.h);
  for (let y = 0; y < rect.h; y++) {
    const start = (rect.y + y) * width + rect.x;
    out.set(pixels.subarray(start, start + rect.w), y * rect.w);
  }
  return out;
}

function subBlocks(data: Uint8Array): Uint8Array {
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

function bitDepth(colors: number): number {
  let depth = 1;
  while (1 << depth < colors) depth++;
  return depth;
}

/**
 * Encodes an animated GIF89a. Frames after the first only carry the region that
 * changed, which keeps animations with a mostly static scene small.
 */
export function encodeGif(opts: GifOptions): Uint8Array {
  validate(opts);
  const { width, height, palette, frames } = opts;
  const depth = bitDepth(palette.length);
  const tableSize = 1 << depth;
  const out = new ByteSink();

  out.push(...Buffer.from("GIF89a", "ascii"));
  // Global color table flag, 8 bits of color resolution, table size field.
  out.push(...u16(width), ...u16(height), 0x80 | 0x70 | (depth - 1), 0, 0);
  for (let i = 0; i < tableSize; i++) out.push(...(palette[i] ?? [0, 0, 0]));

  if (frames.length > 1) {
    out.push(0x21,0xff, 0x0b, ...Buffer.from("NETSCAPE2.0", "ascii"));
    out.push(0x03, 0x01, ...u16(opts.loopCount ?? 0), 0x00);
  }

  const minCodeSize = Math.max(2, depth);
  // A spare table entry, when there is one, marks "unchanged" so patches compress to long runs.
  const transparent = palette.length < tableSize ? palette.length : -1;
  let previous: Uint8Array | null = null;
  for (const frame of frames) {
    let rect: Rect = { x: 0, y: 0, w: width, h: height };
    let data = frame.pixels;
    if (previous !== null) {
      // An unchanged frame still needs an image to carry its delay: send one pixel.
      rect = diffRect(previous, frame.pixels, width, height) ?? { x: 0, y: 0, w: 1, h: 1 };
      data = crop(frame.pixels, width, rect);
      if (transparent >= 0) {
        const before = crop(previous, width, rect);
        data = data.map((v, i) => (v === before[i] ? transparent : v));
      }
    }
    previous = frame.pixels;

    const delay = Math.min(0xffff, Math.max(0, Math.round(frame.delayMs / 10)));
    // Disposal method 1: leave the canvas as is so the next frame can patch it.
    const keyed = previous !== null && frame !== frames[0] && transparent >= 0;
    out.push(0x21, 0xf9, 0x04, keyed ? 0x05 : 0x04, ...u16(delay), keyed ? transparent : 0x00, 0x00);
    out.push(0x2c, ...u16(rect.x), ...u16(rect.y), ...u16(rect.w), ...u16(rect.h), 0x00);
    out.push(minCodeSize);
    out.append(subBlocks(lzwEncode(data, minCodeSize)));
  }
  out.push(0x3b);
  return out.toBytes();
}
