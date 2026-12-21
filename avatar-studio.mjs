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

// KIT: the player's jersey is recoloured to his team colour (skin and background untouched) and two crests are put on the chest:
// the Scoring Heroes crest on one side, his team's official logo on the other. Positions follow the jersey found in the picture.
const hex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
export async function kit(dataUrl, { colour = '', left = '', right = '' } = {}) {
  const src = Buffer.from(String(dataUrl).split(',')[1] || '', 'base64');
  const { data, info } = await sharp(src).resize(512, 512).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const C = info.channels, at = (x, y) => (y * 512 + x) * C, col = hex(colour);
  // the jersey = the region grown from the lower chest over pixels of the same chroma (shading allowed); skin (YCbCr rule) never joins
  const isSkin = (r, g, b) => { const cr = .5 * r - .4187 * g - .0813 * b + 128, cb = -.1687 * r - .3313 * g + .5 * b + 128; return cr > 136 && cr < 178 && cb > 82 && cb < 130 && r > 70; };
  const chroma = i => { const r = data[i], g = data[i + 1], b = data[i + 2], s = r + g + b + 1; return [r / s, g / s, s / 3]; };
  const mask = new Uint8Array(512 * 512), seeds = [];
  for (const xs of [[24, 96], [110, 180], [332, 402], [416, 488]]) for (let x = xs[0]; x <= xs[1]; x += 7) for (let y = 440; y <= 506; y += 6) { const i = at(x, y); if (!isSkin(data[i], data[i + 1], data[i + 2])) seeds.push([x, y]); }   // shirt body on both sides (not the collar or placket)
  if (seeds.length) {
    const ref = seeds.map(([x, y]) => chroma(at(x, y))), med = k => ref.map(v => v[k]).sort((p, q) => p - q)[ref.length >> 1], R = [med(0), med(1), med(2)];
    const ok = i => { const c = chroma(i); if (isSkin(data[i], data[i + 1], data[i + 2])) return false; const dl = c[2] / (R[2] + 1); return Math.abs(c[0] - R[0]) < .085 && Math.abs(c[1] - R[1]) < .085 && dl > .25 && dl < 3; };
    const st = []; for (const [x, y] of seeds) if (ok(at(x, y))) { mask[y * 512 + x] = 1; st.push(x, y); }
    while (st.length) { const y = st.pop(), x = st.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || nx > 511 || ny < 260 || ny > 511 || mask[ny * 512 + nx]) continue; if (ok(at(nx, ny))) { mask[ny * 512 + nx] = 1; st.push(nx, ny); } } }
  }
  if (col) for (let y = 260; y < 512; y++) for (let x = 0; x < 512; x++) {
    if (!mask[y * 512 + x]) continue; const i = at(x, y), lum = (.2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]) / 255, w = .88;
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - w) + Math.min(255, col[c] * (.3 + 1.0 * lum)) * w);
  }
  // chest band: where the jersey is across rows 400..440
  let x0 = 512, x1 = 0; for (let y = 400; y < 440; y++) { let a = -1, b = -1; for (let x = 0; x < 512; x++) if (mask[y * 512 + x]) { if (a < 0) a = x; b = x; } if (a >= 0 && b - a > 120) { x0 = Math.min(x0, a); x1 = Math.max(x1, b); } }
  if (x1 - x0 < 160) { x0 = 96; x1 = 416; }
  const w = x1 - x0, size = Math.round(Math.min(72, Math.max(48, w * .17))), cy = 452;
  const comps = [];
  for (const [file, fx] of [[left, .23], [right, .77]]) {
    if (!file) continue;
    try { const crest = await sharp(file).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(); comps.push({ input: crest, left: Math.round(x0 + w * fx - size / 2), top: cy - Math.round(size / 2) }); } catch {}
  }
  const out = await sharp(data, { raw: info }).composite(comps).webp({ quality: 88 }).toBuffer();
  return 'data:image/webp;base64,' + out.toString('base64');
}

// HD HEADSHOT (optional, paid): the official team-headshot look — waist-up, arms crossed, white studio background, the player's
// team-colour jersey — made by the Gemini image model from his photo, then our own crests are placed on the chest (SH crest
// on one side, his official team logo on the other). The model is told to leave the chest plain: no sponsor or brand marks.
// Off unless AVATAR_AI=gemini and a Google key + image model are set, because every picture is a paid call.
export const HEADSHOT_PROMPT = ({ colour = 'royal blue', hex = '#1f4fd1', trim = 'white' } = {}) => [
  'Edit this photo of the same real person into an official-style cricket team headshot.',
  'Keep his exact face, skin tone, hair, beard and expression; do not change who he is.',
  'Waist-up, facing the camera, arms crossed over the chest, standing straight, pure white seamless studio background,',
  'soft even studio lighting, sharp focus, square 1:1 frame, head in the upper third.',
  `Dress him in a short-sleeved cricket match jersey in ${colour} (${hex}) with a contrasting ${trim} collar and sleeve trim.`,
  'Leave the chest plain: no text, no sponsor logos, no brand marks, no numbers and no team names (badges are added later).',
  'Photorealistic, high detail, no watermark, no border.'
].join(' ');
export async function geminiHeadshot(bytes, { key, model, base = 'https://generativelanguage.googleapis.com', colour, hex, trim, fetchImpl = fetch } = {}) {
  if (!key || !model) throw new Error('HD headshots are not switched on');
  const jpg = await sharp(bytes, OPT).rotate().resize(1024, 1024, { fit: 'inside' }).jpeg({ quality: 90 }).toBuffer();
  const r = await fetchImpl(base + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent', { method: 'POST', signal: AbortSignal.timeout(90000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: jpg.toString('base64') } }, { text: HEADSHOT_PROMPT({ colour, hex, trim }) }] }], generationConfig: { responseModalities: ['IMAGE'] } }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error('Image model ' + r.status);
  const part = (j.candidates?.[0]?.content?.parts || []).find(p => p.inlineData || p.inline_data); const d = part && (part.inlineData || part.inline_data);
  if (!d || !d.data) throw new Error('No picture came back');
  return sharp(Buffer.from(d.data, 'base64')).resize(512, 512, { fit: 'cover', position: 'north' }).png().toBuffer();
}
export async function headshotCrests(png, { left = '', right = '' } = {}) {   // crests on the chest of the waist-up, arms-crossed frame
  const comps = [], size = 58;
  for (const [file, cx] of [[left, 190], [right, 322]]) { if (!file) continue; try { comps.push({ input: await sharp(file).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: cx - size / 2, top: 288 - size / 2 }); } catch {} }
  return 'data:image/webp;base64,' + (await sharp(png).composite(comps).webp({ quality: 90 }).toBuffer()).toString('base64');
}
