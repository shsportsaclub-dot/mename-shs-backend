// Player 3D characters: one realistic MakeHuman body per player, built once with Ara 3D Gen (MIT tool, CC0 MakeHuman data) and kept.
// The character's recipe (params) is the permanent record: the same params always rebuild the same person, so a lost file is simply rebuilt.
// Nothing here copies a face from a photo; the look comes from the player's country, age, role and a seed from his name.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rnd = (seed, k) => ((hash(seed + ':' + k) % 10000) / 10000);
const pick = (seed, k, list) => list[hash(seed + ':' + k) % list.length];
const lerp = (a, b, t) => a + (b - a) * t;

const REGION = [
  [/india|pakistan|sri ?lanka|bangladesh|nepal|afghanistan|bhutan|maldives|u\.?a\.?e|emirates|oman|bahrain|qatar|kuwait|saudi/i, 'sa'],
  [/west indies|windies|jamaica|barbados|trinidad|guyana|antigua|leeward|windward|zimbabwe|uganda|kenya|namibia|nigeria|ghana|tanzania|rwanda|botswana|malawi|sierra leone|cameroon|mozambique/i, 'af'],
  [/papua|png|vanuatu|fiji|samoa/i, 'pa'],
  [/hong kong|japan|china|korea|malaysia|singapore|thailand|indonesia|philippines|myanmar|mongolia/i, 'ea'],
  [/south africa|england|australia|new zealand|ireland|scotland|wales|netherlands|holland|usa|united states|canada|germany|italy|denmark|jersey|guernsey|france|spain|austria|belgium/i, 'mx'],
];
export const regionOf = where => (REGION.find(([re]) => re.test(String(where || ''))) || [])[1] || null;

// ethnic mix ranges per region (Ara/MakeHuman sliders are relative shares), with variety inside each region
const MIX = {
  sa: s => ({ african: 0.08 + 0.12 * rnd(s, 'a'), asian: 0.25 + 0.2 * rnd(s, 'b'), caucasian: 0.55 + 0.25 * rnd(s, 'c'), skin: 'young_caucasian_male', tint: ['#a8876b', '#9a7a5e', '#8c6d53', '#b0906f'][hash(s + 'tn') % 4] }),   // tints chosen from close-up renders: natural browns, not orange
  af: s => ({ african: 0.75 + 0.25 * rnd(s, 'a'), asian: 0.05 * rnd(s, 'b'), caucasian: 0.05 + 0.2 * rnd(s, 'c'), skin: 'young_african_male', tint: '#ffffff' }),
  pa: s => ({ african: 0.55 + 0.2 * rnd(s, 'a'), asian: 0.3 + 0.2 * rnd(s, 'b'), caucasian: 0.05, skin: 'young_african_male', tint: '#ffffff' }),
  ea: s => ({ african: 0.02, asian: 0.85 + 0.15 * rnd(s, 'b'), caucasian: 0.05 + 0.15 * rnd(s, 'c'), skin: 'young_asian_male', tint: '#ffffff' }),
  mx: s => { const r = rnd(s, 'm'); return r < 0.72 ? { african: 0.03, asian: 0.03, caucasian: 1, skin: 'young_caucasian_male', tint: '#ffffff' } : r < 0.86 ? { african: 0.1, asian: 0.3, caucasian: 0.7, skin: 'young_caucasian_male', tint: '#a8876b' } : { african: 0.8, asian: 0.05, caucasian: 0.25, skin: 'young_african_male', tint: '#ffffff' }; },
};
const HAIR = { sa: ['short01', 'short02', 'short03', 'short04'], af: ['buzz', 'short01', 'cornrows', 'short02'], pa: ['buzz', 'short01', 'afro01'], ea: ['short02', 'short03', 'short01'], mx: ['short01', 'short02', 'short03', 'short04', 'buzz'] };
const EYES = { sa: ['darkbrown', 'blackbrown', 'brown'], af: ['blackbrown', 'darkbrown'], pa: ['blackbrown', 'darkbrown'], ea: ['blackbrown', 'darkbrown'], mx: ['brown', 'blue', 'bluegreen', 'green', 'grey', 'brownlight', 'darkbrown'] };

// recipe from what the provider knows about the player; same inputs -> same person
export function buildParams(name, { country = '', team = '', role = '', style = '', born = '' } = {}) {
  const s = String(name || '').toLowerCase().trim(), known = regionOf(country) || regionOf(team), reg = known || 'sa';
  const pace = /fast|medium|seam|swing|pace/i.test(style), spin = /spin|break|orthodox|googly|chinaman|wrist|finger/i.test(style);
  const keeper = /keep|wk/i.test(role);
  let age = 27; const y = +(/(19|20)\d\d/.exec(String(born)) || [])[0]; if (y) age = Math.max(18, Math.min(42, new Date().getFullYear() - y));
  const height = pace ? lerp(0.6, 0.8, rnd(s, 'h')) : keeper ? lerp(0.3, 0.5, rnd(s, 'h')) : lerp(0.4, 0.66, rnd(s, 'h'));
  const muscle = pace ? lerp(0.5, 0.64, rnd(s, 'mu')) : lerp(0.4, 0.56, rnd(s, 'mu'));   // lean athletic cricketers, not bodybuilders
  const weight = lerp(0.28, 0.42, rnd(s, 'w'));
  const mix = MIX[reg](s);
  return {
    name: s.replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'player', seed: hash(s) % 1000000000, gender: 1, ageYears: age,
    muscle: +muscle.toFixed(3), weight: +weight.toFixed(3), height: +height.toFixed(3), proportions: +lerp(0.7, 0.9, rnd(s, 'p')).toFixed(3),
    african: +mix.african.toFixed(3), asian: +mix.asian.toFixed(3), caucasian: +mix.caucasian.toFixed(3), skin: mix.skin, skinTint: mix.tint,
    hair: pick(s, 'hair', HAIR[reg]), hairTint: reg === 'mx' ? pick(s, 'ht', ['#ffffff', '#ffffff', '#6a5040', '#3a2a22']) : '#2a1f1a', facialHair: 'none', eyes: pick(s, 'eyes', EYES[reg]), eyebrows: 'eyebrow' + String(1 + hash(s + 'eb') % 12).padStart(3, '0'), eyelashes: 'eyelashes01',
    top: 'football_shirt', bottom: 'trousers', shoes: 'sneakers', outfit: 'none', detail: 'medium',   // medium: a clearly better face for the close-ups (~2.6 MB)
    rig: 'game', restPose: 'T',
    modifiers: MALE_CHEST, bodyV: 2,   // men's chest: flat, firm pectorals and a V-shaped torso (no soft, breast-like chest)
    faceShapes: true, speechShapes: false, teeth: 'none', tongue: false, animations: false, region: reg, guessed: !known,
  };
}

export const MALE_CHEST = { 'breast/breast-volume-vert': -0.8, 'breast/breast-point': -0.7, 'torso/torso-muscle-pectoral': 0.35, 'torso/torso-vshape': 0.35 };

const CLI = () => path.join(process.cwd(), 'node_modules', 'ara3d', 'dist', 'cli.js');
export function available() { try { return fs.existsSync(CLI()); } catch { return false; } }

// run the Ara command line once for this recipe -> raw GLB bytes
export async function generate(params, timeoutMs = 120000) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p3d-')), f = path.join(dir, 'p.json'), { region, guessed, own, bodyV, ...p } = params;
  fs.writeFileSync(f, JSON.stringify({ kind: 'ara-character', version: 1, params: p }));
  try {
    await new Promise((res, rej) => {
      const c = spawn(process.execPath, [CLI(), 'export', '--params', f, '--formats', 'glb', '--out', dir], { stdio: 'ignore' });
      const t = setTimeout(() => { c.kill('SIGKILL'); rej(new Error('timeout')); }, timeoutMs);
      c.on('exit', code => { clearTimeout(t); code === 0 ? res() : rej(new Error('ara exit ' + code)); }); c.on('error', rej);
    });
    const g = fs.readdirSync(dir).find(x => x.endsWith('.glb')); if (!g) throw new Error('no glb');
    return fs.readFileSync(path.join(dir, g));
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
}

// phone-sized GLB: textures down to 512 px (JPEG unless they need alpha), normal maps dropped, unused bytes removed
export async function slim(glb, maxPx = 512) {
  let sharp; try { sharp = (await import('sharp')).default; } catch { return glb; }
  let o = 12, J = null, B = null;
  while (o < glb.length) { const L = glb.readUInt32LE(o), t = glb.readUInt32LE(o + 4), c = glb.subarray(o + 8, o + 8 + L); if (t === 0x4E4F534A) J = JSON.parse(c.toString('utf8')); else B = c; o += 8 + L; }
  if (!J || !B) return glb;
  for (const m of J.materials || []) { delete m.normalTexture; if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  const usedTex = new Set(); for (const m of J.materials || []) for (const v of [...Object.values(m), ...Object.values(m.pbrMetallicRoughness || {})]) if (v && typeof v === 'object' && 'index' in v) usedTex.add(v.index);
  const usedImg = new Set([...usedTex].map(t => J.textures[t].source));
  const views = (J.bufferViews || []).map(v => B.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
  const keepView = new Set();
  for (const a of J.accessors || []) { if ('bufferView' in a) keepView.add(a.bufferView); if (a.sparse) { keepView.add(a.sparse.indices.bufferView); keepView.add(a.sparse.values.bufferView); } }   // morph targets use sparse accessors
  for (const [i, im] of (J.images || []).entries()) {
    if (!('bufferView' in im)) continue;
    if (!usedImg.has(i)) { views[im.bufferView] = Buffer.alloc(0); continue; }
    keepView.add(im.bufferView);
    try {
      const img = sharp(views[im.bufferView]), md = await img.metadata(), alpha = md.hasAlpha && (await sharp(views[im.bufferView]).stats()).channels[3]?.min < 255;
      const r = img.resize({ width: maxPx, height: maxPx, fit: 'inside', withoutEnlargement: true });
      views[im.bufferView] = alpha ? await r.png({ compressionLevel: 9 }).toBuffer() : await r.flatten({ background: '#000' }).jpeg({ quality: 82 }).toBuffer();
      im.mimeType = alpha ? 'image/png' : 'image/jpeg';
    } catch {}
  }
  const out = []; let off = 0;
  J.bufferViews.forEach((v, i) => { const d = keepView.has(i) ? views[i] : Buffer.alloc(0); const pad = (4 - off % 4) % 4; if (pad) { out.push(Buffer.alloc(pad)); off += pad; } v.byteOffset = off; v.byteLength = d.length; out.push(d); off += d.length; });
  const nb = Buffer.concat(out); J.buffers = [{ byteLength: nb.length }];
  let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const bin = Buffer.concat([nb, Buffer.alloc((4 - nb.length % 4) % 4)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.writeUInt32LE(0x4E4F534A, 4);
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(bin.length, 0); c2.writeUInt32LE(0x004E4942, 4);
  return Buffer.concat([head, c1, js, c2, bin]);
}
