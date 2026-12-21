// SH AVATAR STUDIO (from ashscoreline-alt/sh-avatar-studio), built into Scoring Heroes.
// Free and local: every picture is made here with Sharp. No AI service, no key, nothing leaves the server.
//  - portrait(): a real photo -> 512x512 sports portrait (Oil / Studio / Real look, Studio / Stadium / Warm light,
//    optional jersey-colour tint on the lower part, skin never tinted). The face stays the person's own face.
//  - sheet(): one square 4x4 sheet -> 15 player portraits (row by row, the bottom-right cell is skipped).
import sharp from 'sharp';

const OPT = { limitInputPixels: 16_000_000, failOn: 'error' };
const FORMATS = new Set(['jpeg', 'png', 'webp']);
export const STYLES = { real: 'Real', oil: 'Oil paint', studio: 'Studio' };
export const LIGHTS = { studio: 'Studio', stadium: 'Stadium', warm: 'Warm' };
export const KITS = { none: null, 'royal blue': [40, 76, 195], navy: [25, 47, 95], green: [30, 119, 77], red: [184, 45, 52], crimson: [169, 43, 70], gold: [212, 156, 52], orange: [217, 107, 40], purple: [103, 57, 160], maroon: [135, 38, 73], pink: [204, 72, 133] };

export function fromDataUrl(s, max = 7 * 1024 * 1024) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ''));
  if (!m) throw new Error('Send a PNG, JPEG or WebP picture');
  const b = Buffer.from(m[2], 'base64'); if (!b.length || b.length > max) throw new Error('Picture is too big (under 7 MB please)');
  return b;
}
async function open(bytes) {
  const img = sharp(bytes, OPT), m = await img.metadata();
  if (!FORMATS.has(m.format) || m.pages > 1 || Math.min(m.width, m.height) < 128) throw new Error('Use a clear photo at least 128 pixels wide');
  return { img, m };
}
const out = async buf => 'data:image/webp;base64,' + (await sharp(buf).webp({ quality: 88 }).toBuffer()).toString('base64');

export async function portrait(bytes, { style = 'oil', light = 'studio', kit = 'none' } = {}) {
  if (!STYLES[style]) style = 'oil'; if (!LIGHTS[light]) light = 'studio'; const tint = KITS[kit] || null;
  const { img } = await open(bytes);
  const square = await img.rotate().resize(512, 512, { fit: 'cover', position: sharp.strategy.attention }).removeAlpha().png().toBuffer();
  const base = sharp(square, OPT); if (style === 'oil') base.median(3);
  const { data, info } = await base.modulate({ saturation: style === 'oil' ? 1.13 : style === 'studio' ? 1.0 : 1.05, brightness: light === 'stadium' ? 1.035 : 1.015 })
    .sharpen({ sigma: style === 'studio' ? 0.5 : 0.75 }).raw().toBuffer({ resolveWithObject: true });
  if (tint || light === 'warm' || style === 'studio') {
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * info.channels, r = data[i], g = data[i + 1], b = data[i + 2];
      if (light === 'warm') { data[i] = Math.min(255, r + 4); data[i + 2] = Math.max(0, b - 3); }
      if (style === 'studio') { const v = Math.hypot(x - 256, y - 230) / 362; const k = 1 - Math.max(0, v - .55) * .55; data[i] = r * k; data[i + 1] = g * k; data[i + 2] = b * k; }   // soft vignette
      if (!tint || (r > g + 10 && g > b + 4)) continue;   // never tint skin
      const w = .31 * Math.max(0, Math.min(1, (y - 340) / 95)) * Math.max(0, 1 - Math.abs(x - 256) / 255); if (w <= 0) continue;
      const lum = (.2126 * r + .7152 * g + .0722 * b) / 255;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - w) + Math.min(255, tint[c] * (.46 + .9 * lum)) * w);
    }
  }
  return out(await sharp(data, { raw: info }).png().toBuffer());
}

export async function sheet(bytes) {
  const { img, m } = await open(bytes);
  const side = Math.min(m.width, m.height), cell = Math.floor(side / 4);
  if (cell < 96) throw new Error('Use a square 4×4 sheet (2048×2048 is best)');
  const sq = await img.rotate().extract({ left: Math.floor((m.width - side) / 2), top: Math.floor((m.height - side) / 2), width: side, height: side }).png().toBuffer();
  const tiles = [];
  for (let k = 0; k < 15; k++) {
    const r = Math.floor(k / 4), c = k % 4;
    const t = await sharp(sq, OPT).extract({ left: c * cell, top: r * cell, width: cell, height: cell }).resize(512, 512, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
    tiles.push(await out(t));
  }
  return tiles;
}
