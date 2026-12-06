/**
 * Tiny raster canvas and PNG encoder for the demo cover images (no image dependency needed).
 * Shapes are anti-aliased by edge distance; output is 8-bit RGB.
 */
import { deflateSync } from 'node:zlib';

export type Rgb = [number, number, number];

export const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Canvas {
  readonly px: Float32Array;
  constructor(readonly w: number, readonly h: number) {
    this.px = new Float32Array(w * h * 3);
  }

  private blend(x: number, y: number, c: Rgb, a: number) {
    if (a <= 0) return;
    const i = (y * this.w + x) * 3;
    this.px[i] += (c[0] - this.px[i]) * a;
    this.px[i + 1] += (c[1] - this.px[i + 1]) * a;
    this.px[i + 2] += (c[2] - this.px[i + 2]) * a;
  }

  /** Vertical tone shift between two shades of one colour. */
  fill(top: Rgb, bottom: Rgb = top) {
    for (let y = 0; y < this.h; y++) {
      const t = y / (this.h - 1);
      const c: Rgb = [top[0] + (bottom[0] - top[0]) * t, top[1] + (bottom[1] - top[1]) * t, top[2] + (bottom[2] - top[2]) * t];
      for (let x = 0; x < this.w; x++) this.blend(x, y, c, 1);
    }
  }

  /** Paints every pixel whose signed distance to the shape is negative (inside), anti-aliased at the edge. */
  shape(sdf: (x: number, y: number) => number, c: Rgb, alpha = 1, box?: [number, number, number, number]) {
    const [x0, y0, x1, y1] = box ?? [0, 0, this.w, this.h];
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x1)); x++) {
        this.blend(x, y, c, alpha * clamp01(0.5 - sdf(x + 0.5, y + 0.5)));
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: Rgb, alpha = 1) {
    this.shape((x, y) => Math.hypot(x - cx, y - cy) - r, c, alpha, [cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1]);
  }

  ring(cx: number, cy: number, r: number, width: number, c: Rgb, alpha = 1) {
    const o = r + width / 2;
    this.shape((x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - width / 2, c, alpha, [cx - o - 1, cy - o - 1, cx + o + 1, cy + o + 1]);
  }

  rect(x: number, y: number, w: number, h: number, c: Rgb, radius = 0, alpha = 1) {
    const hw = w / 2;
    const hh = h / 2;
    const cx = x + hw;
    const cy = y + hh;
    this.shape(
      (px, py) => {
        const qx = Math.abs(px - cx) - hw + radius;
        const qy = Math.abs(py - cy) - hh + radius;
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
      },
      c,
      alpha,
      [x - 1, y - 1, x + w + 1, y + h + 1],
    );
  }

  /** Parallel bands at `angle` degrees, `period` apart and `width` wide, inside an optional box. */
  stripes(angle: number, period: number, width: number, c: Rgb, alpha = 1, box?: [number, number, number, number]) {
    const a = (angle * Math.PI) / 180;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    this.shape(
      (x, y) => {
        const d = x * nx + y * ny;
        const m = ((d % period) + period) % period;
        return Math.abs(m - period / 2) - width / 2;
      },
      c,
      alpha,
      box,
    );
  }

  /** A horizontal sine line. */
  wave(baseY: number, amp: number, length: number, phase: number, width: number, c: Rgb, alpha = 1) {
    const k = (2 * Math.PI) / length;
    this.shape(
      (x, y) => {
        const fy = baseY + amp * Math.sin(k * x + phase);
        const slope = amp * k * Math.cos(k * x + phase);
        return Math.abs(y - fy) / Math.sqrt(1 + slope * slope) - width / 2;
      },
      c,
      alpha,
      [0, baseY - amp - width - 2, this.w, baseY + amp + width + 2],
    );
  }

  toPng(): Buffer {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) {
      const row = y * (this.w * 3 + 1);
      raw[row] = 0;
      for (let i = 0; i < this.w * 3; i++) raw[row + 1 + i] = Math.round(Math.min(255, Math.max(0, this.px[y * this.w * 3 + i])));
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  }
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
