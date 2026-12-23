import { GifReader } from "omggif";

export interface Decoded {
  width: number;
  height: number;
  loops: number | null;
  delaysCs: number[];
  /** Fully composited RGBA for each frame. */
  frames: Uint8Array[];
}

// Dev-only reference decoder, used to check the encoder byte for byte.
export function decodeGif(data: Uint8Array): Decoded {
  const reader = new GifReader(Buffer.from(data));
  const canvas = new Uint8Array(reader.width * reader.height * 4);
  const frames: Uint8Array[] = [];
  const delaysCs: number[] = [];
  for (let i = 0; i < reader.numFrames(); i++) {
    reader.decodeAndBlitFrameRGBA(i, canvas);
    frames.push(canvas.slice());
    delaysCs.push(reader.frameInfo(i).delay);
  }
  const loops = reader.loopCount();
  return { width: reader.width, height: reader.height, loops, delaysCs, frames };
}

export function expectedRgba(pixels: Uint8Array, palette: readonly (readonly number[])[]): Uint8Array {
  const out = new Uint8Array(pixels.length * 4);
  pixels.forEach((index, i) => {
    const c = palette[index]!;
    out.set([c[0]!, c[1]!, c[2]!, 255], i * 4);
  });
  return out;
}
