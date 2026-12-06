/**
 * Generated cover images for demo businesses: a quiet tonal field with one motif from the trade
 * (barber-pole stripes, a wheel, an aperture…). Deterministic per (motif, variant).
 */
import { Canvas, hex } from './png.js';

export type Motif = 'barber' | 'beauty' | 'dental' | 'medical' | 'physio' | 'fitness' | 'pilates' | 'car' | 'detailing' | 'photo' | 'massage';

const W = 1200;
const H = 400;

export function coverPng(motif: Motif, variant = 0): Buffer {
  const c = new Canvas(W, H);
  const shift = (variant % 3) * 140;
  switch (motif) {
    case 'barber': {
      c.fill(hex('#2d2723'), hex('#231e1b'));
      const band: [number, number, number, number] = [700 - shift, 0, 900 - shift, H];
      c.rect(band[0], 0, 200, H, hex('#ece4d8'));
      c.stripes(35, 90, 34, hex('#a8432c'), 1, band);
      c.stripes(35, 90, 14, hex('#33465c'), 1, [band[0], 0, band[2], H]);
      c.rect(band[0] - 14, 0, 14, H, hex('#3b342f'));
      c.rect(band[2], 0, 14, H, hex('#3b342f'));
      for (let i = 0; i < 6; i++) c.rect(80 + i * 46, 300, 26, 2, hex('#5a5049'));
      break;
    }
    case 'beauty': {
      c.fill(hex('#f1e6de'), hex('#eadbd0'));
      const base = 780 - shift;
      c.circle(base, 210, 170, hex('#e2c6b8'));
      c.circle(base + 150, 140, 110, hex('#d6ad9b'), 0.85);
      c.circle(base - 120, 300, 80, hex('#f7efe9'));
      c.ring(base + 40, 230, 220, 2, hex('#b98a76'), 0.7);
      break;
    }
    case 'dental': {
      c.fill(hex('#e9eff0'), hex('#dfe8ea'));
      for (let i = 0; i < 5; i++) {
        const x = 600 - shift + i * 110;
        c.rect(x, 90 + (i % 2) * 40, 84, 220, hex(i === 2 ? '#ffffff' : '#d1e0e4'), 38);
      }
      c.ring(1060, 80, 60, 2, hex('#7d9ca6'), 0.6);
      break;
    }
    case 'medical': {
      c.fill(hex('#eaf0ea'), hex('#e0e9e1'));
      for (let gy = 0; gy < 4; gy++) {
        for (let gx = 0; gx < 6; gx++) {
          const x = 640 - shift + gx * 90;
          const y = 70 + gy * 90;
          const col = gx === 3 && gy === 1 ? hex('#4f7d60') : hex('#c3d6c8');
          c.rect(x - 22, y - 7, 44, 14, col, 4);
          c.rect(x - 7, y - 22, 14, 44, col, 4);
        }
      }
      break;
    }
    case 'physio': {
      c.fill(hex('#ecefe9'), hex('#e2e8df'));
      for (let i = 0; i < 4; i++) c.wave(120 + i * 60, 26 - i * 4, 420, i * 0.9 + variant, 6, hex(i === 1 ? '#5d8a6a' : '#bccdbf'));
      c.circle(980 - shift, 300, 64, hex('#d3dfd4'));
      break;
    }
    case 'fitness': {
      c.fill(hex('#23282c'), hex('#1c2024'));
      const lengths = [220, 340, 280, 420, 300, 380, 260];
      lengths.forEach((len, i) => c.rect(W - 120 - len - shift / 2, 70 + i * 38, len, 18, hex(i === 3 ? '#d48a3e' : '#3b444b'), 9));
      break;
    }
    case 'pilates': {
      c.fill(hex('#f0ebe4'), hex('#e7e0d6'));
      const cx = 860 - shift;
      c.ring(cx, 200, 150, 10, hex('#c9b8a1'));
      c.ring(cx, 200, 108, 2, hex('#a68f74'), 0.8);
      c.rect(cx - 300, 330, 600, 10, hex('#bfae97'), 5);
      c.circle(cx, 200, 26, hex('#8f7a62'));
      break;
    }
    case 'car': {
      c.fill(hex('#2a2d32'), hex('#22252a'));
      const cx = 900 - shift;
      c.circle(cx, 220, 170, hex('#1b1d21'));
      c.ring(cx, 220, 150, 26, hex('#3c4048'));
      c.ring(cx, 220, 92, 8, hex('#555b65'));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        c.circle(cx + Math.cos(a) * 52, 220 + Math.sin(a) * 52, 11, hex('#6a717c'));
      }
      c.circle(cx, 220, 24, hex('#c9a43a'));
      c.rect(60, 352, 520, 4, hex('#3c4048'), 2);
      break;
    }
    case 'detailing': {
      c.fill(hex('#e7ecef'), hex('#dbe3e8'));
      for (let i = 0; i < 9; i++) c.circle(640 - shift + ((i * 137) % 480), 70 + ((i * 89) % 260), 18 + ((i * 7) % 26), hex(i === 4 ? '#3f6f8f' : '#c7d5de'), 0.9);
      c.wave(330, 16, 600, variant, 4, hex('#9fb4c2'));
      break;
    }
    case 'photo': {
      c.fill(hex('#201d1b'), hex('#1a1816'));
      const cx = 880 - shift;
      c.circle(cx, 200, 150, hex('#2c2825'));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        c.shape((x, y) => {
          const dx = x - cx;
          const dy = y - 200;
          const r = Math.hypot(dx, dy);
          const t = Math.atan2(dy, dx) - a;
          const ang = Math.atan2(Math.sin(t), Math.cos(t));
          return Math.max(r - 140, -(r - 52), Math.abs(ang) * r - 38);
        }, hex(i % 2 ? '#3d3833' : '#48413a'), 1, [cx - 150, 50, cx + 150, 350]);
      }
      c.circle(cx, 200, 46, hex('#e6cf9f'));
      c.rect(90, 80, 300, 200, hex('#2c2825'), 6);
      c.rect(104, 94, 272, 172, hex('#201d1b'), 4);
      break;
    }
    case 'massage': {
      c.fill(hex('#efe8dd'), hex('#e6ddcf'));
      for (let i = 0; i < 5; i++) c.wave(110 + i * 48, 14, 520 + i * 30, i * 0.7 + variant, 3, hex(i === 2 ? '#8c7454' : '#cfc0a8'));
      const x = 900 - shift;
      for (let i = 0; i < 3; i++) c.circle(x + i * 18, 310 - i * 46, 34 - i * 6, hex(['#6f665c', '#857b70', '#9b9185'][i] as string));
      break;
    }
  }
  return c.toPng();
}
