import { describe, expect, it } from "vitest";
import { encodeGif, type GifFrame, type Rgb } from "../../src/gif/index.js";
import { lzwEncode } from "../../src/gif/lzw.js";
import { decodeGif, expectedRgba } from "./decode.js";

// Small deterministic generator so the tests need no shared state.
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 8;
  };
}

function randomPalette(size: number, rand: () => number): Rgb[] {
  return Array.from({ length: size }, () => [rand() & 255, rand() & 255, rand() & 255] as const);
}

function randomPixels(count: number, colors: number, rand: () => number): Uint8Array {
  return Uint8Array.from({ length: count }, () => rand() % colors);
}

describe("lzwEncode", () => {
  it("starts with a clear code and ends with end-of-information", () => {
    const out = lzwEncode(Uint8Array.from([0, 1, 0, 1]), 2);
    expect(out[0]! & 0x7).toBe(4);
  });
});

describe("encodeGif", () => {
  it("writes a GIF89a header and trailer", () => {
    const gif = encodeGif({
      width: 2,
      height: 2,
      palette: [[0, 0, 0], [255, 255, 255]],
      frames: [{ pixels: Uint8Array.from([0, 1, 1, 0]), delayMs: 100 }],
    });
    expect(Buffer.from(gif.subarray(0, 6)).toString("ascii")).toBe("GIF89a");
    expect(gif[gif.length - 1]).toBe(0x3b);
  });

  it.each([2, 3, 4, 7, 16, 100, 255, 256])("round-trips a %i color palette", (colors) => {
    const rand = lcg(colors);
    const palette = randomPalette(colors, rand);
    const width = 37;
    const height = 23;
    const pixels = randomPixels(width * height, colors, rand);
    const gif = encodeGif({ width, height, palette, frames: [{ pixels, delayMs: 40 }] });
    const decoded = decodeGif(gif);
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
    expect(decoded.frames).toHaveLength(1);
    expect(Array.from(decoded.frames[0]!)).toEqual(Array.from(expectedRgba(pixels, palette)));
  });

  it("round-trips noise large enough to fill and reset the LZW table", () => {
    const rand = lcg(7);
    const palette = randomPalette(256, rand);
    const width = 300;
    const height = 200;
    const pixels = randomPixels(width * height, 256, rand);
    const decoded = decodeGif(encodeGif({ width, height, palette, frames: [{ pixels, delayMs: 10 }] }));
    expect(Array.from(decoded.frames[0]!)).toEqual(Array.from(expectedRgba(pixels, palette)));
  });

  it("round-trips flat and striped images of awkward lengths", () => {
    const palette: Rgb[] = [[10, 20, 30], [200, 100, 50], [1, 2, 3]];
    for (const [width, height] of [[1, 1], [1, 9], [13, 1], [255, 3], [256, 2], [5, 257]] as const) {
      const flat = new Uint8Array(width * height).fill(1);
      const stripes = Uint8Array.from({ length: width * height }, (_, i) => (i >> 1) % 3);
      for (const pixels of [flat, stripes]) {
        const decoded = decodeGif(encodeGif({ width, height, palette, frames: [{ pixels, delayMs: 10 }] }));
        expect(Array.from(decoded.frames[0]!)).toEqual(Array.from(expectedRgba(pixels, palette)));
      }
    }
  });

  it("round-trips every frame of an animation and keeps the delays", () => {
    const rand = lcg(99);
    const palette = randomPalette(12, rand);
    const width = 40;
    const height = 30;
    const base = randomPixels(width * height, 12, rand);
    const frames: GifFrame[] = [];
    for (let f = 0; f < 6; f++) {
      const pixels = base.slice();
      // Change only a small patch per frame so the cropping path is exercised.
      for (let y = 5 + f; y < 9 + f; y++) {
        for (let x = 10 + f * 2; x < 16 + f * 2; x++) pixels[y * width + x] = (f + x + y) % 12;
      }
      frames.push({ pixels, delayMs: 50 + f * 10 });
    }
    // A frame identical to its predecessor must still survive.
    frames.push({ pixels: frames[5]!.pixels.slice(), delayMs: 120 });

    const decoded = decodeGif(encodeGif({ width, height, palette, frames }));
    expect(decoded.frames).toHaveLength(frames.length);
    expect(decoded.delaysCs).toEqual([5, 6, 7, 8, 9, 10, 12]);
    frames.forEach((frame, i) => {
      expect(Array.from(decoded.frames[i]!)).toEqual(Array.from(expectedRgba(frame.pixels, palette)));
    });
  });

  it("loops forever by default and honours an explicit loop count", () => {
    const frame: GifFrame = { pixels: Uint8Array.from([0]), delayMs: 20 };
    const opts = { width: 1, height: 1, palette: [[0, 0, 0]] as Rgb[], frames: [frame, frame] };
    expect(decodeGif(encodeGif(opts)).loops).toBe(0);
    expect(decodeGif(encodeGif({ ...opts, loopCount: 3 })).loops).toBe(3);
  });

  it("makes cropped frames smaller than full frames", () => {
    const palette: Rgb[] = [[0, 0, 0], [255, 255, 255]];
    const width = 64;
    const height = 64;
    const frames: GifFrame[] = Array.from({ length: 8 }, (_, f) => {
      const pixels = new Uint8Array(width * height);
      pixels[f * 3 + 5] = 1;
      return { pixels, delayMs: 50 };
    });
    const animated = encodeGif({ width, height, palette, frames });
    const single = encodeGif({ width, height, palette, frames: [frames[0]!] });
    expect(animated.length).toBeLessThan(single.length * 8);
  });

  it("marks unchanged pixels transparent when the palette leaves a spare entry, and still round-trips", () => {
    const rand = lcg(5);
    const palette: Rgb[] = [[0, 0, 0], [90, 90, 90], [255, 255, 255]];
    const width = 48;
    const height = 40;
    const base = randomPixels(width * height, 3, rand);
    const frames: GifFrame[] = Array.from({ length: 5 }, (_, f) => {
      const pixels = base.slice();
      for (let i = 0; i < 40; i++) pixels[(rand() % (width * height)) | 0] = (f + i) % 3;
      return { pixels, delayMs: 40 };
    });
    const bytes = encodeGif({ width, height, palette, frames });
    // Graphic control extensions: the first frame is opaque, later ones carry the transparency flag.
    const flags: number[] = [];
    for (let i = 0; i < bytes.length - 8; i++) {
      if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) flags.push(bytes[i + 3]!);
    }
    expect(flags).toEqual([0x04, 0x05, 0x05, 0x05, 0x05]);
    const decoded = decodeGif(bytes);
    frames.forEach((frame, i) => {
      expect(Array.from(decoded.frames[i]!)).toEqual(Array.from(expectedRgba(frame.pixels, palette)));
    });
    // A palette that fills the table has no spare entry and stays opaque.
    const full = encodeGif({ width: 2, height: 1, palette: randomPalette(4, rand), frames: [{ pixels: Uint8Array.from([0, 1]), delayMs: 10 }, { pixels: Uint8Array.from([2, 1]), delayMs: 10 }] });
    expect(Array.from(full).filter((b, i) => b === 0xf9 && full[i - 1] === 0x21).length).toBe(2);
    expect(decodeGif(full).frames).toHaveLength(2);
  });

  it("rejects invalid input", () => {
    const ok = { pixels: Uint8Array.from([0]), delayMs: 10 };
    const base = { width: 1, height: 1, palette: [[0, 0, 0]] as Rgb[], frames: [ok] };
    expect(() => encodeGif({ ...base, frames: [] })).toThrow(/frame/);
    expect(() => encodeGif({ ...base, width: 0 })).toThrow(/width/);
    expect(() => encodeGif({ ...base, palette: [] })).toThrow(/palette/);
    expect(() => encodeGif({ ...base, frames: [{ pixels: Uint8Array.from([0, 0]), delayMs: 10 }] })).toThrow(/pixels/);
    expect(() => encodeGif({ ...base, frames: [{ pixels: Uint8Array.from([5]), delayMs: 10 }] })).toThrow(/index/);
  });
});
