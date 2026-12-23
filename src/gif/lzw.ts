const MAX_CODES = 4096;

// Packs variable-width codes least-significant-bit first, as GIF requires.
class BitWriter {
  private bytes: number[] = [];
  private acc = 0;
  private nbits = 0;

  write(code: number, width: number): void {
    this.acc |= code << this.nbits;
    this.nbits += width;
    while (this.nbits >= 8) {
      this.bytes.push(this.acc & 0xff);
      this.acc >>>= 8;
      this.nbits -= 8;
    }
  }

  finish(): Uint8Array {
    if (this.nbits > 0) this.bytes.push(this.acc & 0xff);
    return Uint8Array.from(this.bytes);
  }
}

/** GIF flavour of LZW. `minCodeSize` is the bit depth of the palette indices (2..8). */
export function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  const out = new BitWriter();

  let width = minCodeSize + 1;
  let nextCode = eoi + 1;
  // key = (prefix code << 8) | next byte
  let table = new Map<number, number>();

  out.write(clear, width);
  if (indices.length === 0) {
    out.write(eoi, width);
    return out.finish();
  }

  let prefix = indices[0]!;
  for (let i = 1; i < indices.length; i++) {
    const byte = indices[i]!;
    const key = (prefix << 8) | byte;
    const hit = table.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    out.write(prefix, width);
    if (nextCode === MAX_CODES) {
      out.write(clear, width);
      table = new Map();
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
