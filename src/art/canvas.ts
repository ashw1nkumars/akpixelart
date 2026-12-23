/** A fixed-size canvas of palette indices with the few primitives pixel art needs. */
export class Canvas {
  readonly pixels: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
    fill = 0,
  ) {
    this.pixels = new Uint8Array(width * height).fill(fill);
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number): number {
    return this.inside(x, y) ? this.pixels[y * this.width + x]! : 0;
  }

  set(x: number, y: number, color: number): void {
    x = Math.round(x);
    y = Math.round(y);
    if (this.inside(x, y)) this.pixels[y * this.width + x] = color;
  }

  fillRect(x: number, y: number, w: number, h: number, color: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }

  /** Filled ellipse; radii are in pixels and a radius of 0 is a single column or row. */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: number): void {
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

  disc(cx: number, cy: number, r: number, color: number): void {
    this.ellipse(cx, cy, r, r, color);
  }

  /** Line drawn by stamping a disc of the given radius along it. */
  line(x0: number, y0: number, x1: number, y1: number, radius: number, color: number): void {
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
  scaled(factor: number): Uint8Array {
    return scalePixels(this.pixels, this.width, this.height, factor);
  }
}

/** Nearest-neighbour upscale of a row-major image by an integer factor. */
export function scalePixels(pixels: Uint8Array, width: number, height: number, factor: number): Uint8Array {
  if (!Number.isInteger(factor) || factor < 1) throw new RangeError("scale must be a positive integer");
  const w = width * factor;
  const out = new Uint8Array(w * height * factor);
  const row = new Uint8Array(w);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) row.fill(pixels[y * width + x]!, x * factor, (x + 1) * factor);
    for (let k = 0; k < factor; k++) out.set(row, (y * factor + k) * w);
  }
  return out;
}
