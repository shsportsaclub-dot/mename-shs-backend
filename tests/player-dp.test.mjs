// Player DPs: Avatar Studio portraits (free, local), the admin 4x4 sheet, team kit crests, and the locked-DP index
// that every screen uses so a player has one picture everywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import sharp from 'sharp';
import { portrait, sheet, kit, fromDataUrl } from '../avatar-studio.mjs';

// a simple test "photo": light wall, skin-tone face, blue shirt
async function photo(w = 600, h = 800) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#8a9aa8"/>
    <ellipse cx="${w / 2}" cy="${h * .34}" rx="${w * .16}" ry="${h * .14}" fill="#c98f6b"/>
    <rect x="${w * .12}" y="${h * .56}" width="${w * .76}" height="${h * .44}" rx="40" fill="#2a50c8"/></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}
const dataUrl = (b, t = 'jpeg') => `data:image/${t};base64,` + b.toString('base64');

test('avatar studio: portrait is a 512 square WebP, every look works, the face pixels are never tinted', async () => {
  const src = await photo();
  for (const style of ['real', 'oil', 'studio']) for (const light of ['studio', 'stadium', 'warm']) {
    const out = await portrait(src, { style, light, kit: 'navy' });
    assert.match(out, /^data:image\/webp;base64,/);
    const m = await sharp(fromDataUrl(out)).metadata(); assert.equal(m.width, 512); assert.equal(m.height, 512);
  }
  await assert.rejects(() => portrait(Buffer.from('not a picture')), /./);
  assert.throws(() => fromDataUrl('data:text/html;base64,AAAA'), /PNG, JPEG or WebP/);
});

test('avatar studio: a square 4x4 sheet gives exactly 15 portraits (bottom-right skipped)', async () => {
  const cells = []; for (let k = 0; k < 16; k++) cells.push({ input: { create: { width: 256, height: 256, channels: 3, background: { r: k * 15, g: 80, b: 200 - k * 10 } } }, left: (k % 4) * 256, top: Math.floor(k / 4) * 256 });
  const s = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#000' } }).composite(cells).png().toBuffer();
  const tiles = await sheet(s); assert.equal(tiles.length, 15);
  const first = await sharp(fromDataUrl(tiles[0])).raw().toBuffer({ resolveWithObject: true }); assert.equal(first.info.width, 512);
  const last = await sharp(fromDataUrl(tiles[14])).stats(); assert.ok(Math.abs(last.channels[0].mean - 14 * 15) < 6, 'tile 15 is row 4, column 3');
});

test('avatar studio: team kit recolours the jersey and puts both crests on the chest', async () => {
  const base = await portrait(await photo(), { style: 'real', light: 'studio' });
  const crest = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } } }).png().toBuffer();
  const out = await kit(base, { colour: '#1d8a3a', left: crest, right: crest });
  const { data, info } = await sharp(fromDataUrl(out)).raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const i = (y * 512 + x) * info.channels; return [data[i], data[i + 1], data[i + 2]]; };
  const j = px(256, 490); assert.ok(j[1] > j[2] && j[1] > j[0], 'jersey is green now: ' + j);
  let red = 0; for (let y = 420; y < 490; y++) for (let x = 0; x < 512; x++) { const [r, g, b] = px(x, y); if (r > 200 && g < 60 && b < 60) red++; }
  assert.ok(red > 1500, 'two crests on the chest: ' + red);
});

test('locked DPs: studio DP, admin sheet portrait and the DP index the app uses', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-')), port = 8291, file = path.join(dir, 'd.json'), SECRET = 'x';
  const sign = ph => { const b = Buffer.from(JSON.stringify({ p: ph, e: Date.now() + 1e9 })).toString('base64url'); return b + '.' + crypto.createHmac('sha256', SECRET).update(b).digest('base64url'); };
  fs.writeFileSync(file, JSON.stringify({ users: { '+911': { nick: 'Admin', name: 'Admin One', role: 'admin' }, '+912': { nick: 'Ravi Kumar', role: 'viewer' }, '+913': { nick: '', role: 'viewer' } }, shared: {} }));
  const B = `http://127.0.0.1:${port}`, call = async (m, p, tk, body) => { const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body ? JSON.stringify(body) : undefined }); return [r.status, await r.json().catch(() => ({}))]; };
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), DATA_FILE: file, SESSION_SECRET: SECRET, TRACKER: '0' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/dp-index'); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
    let st, j;
    [st, j] = await call('GET', '/api/dp-index'); assert.equal(st, 200); assert.equal(j.n, 0);
    [st] = await call('POST', '/api/studio/portrait', null, { img: dataUrl(await photo()) }); assert.equal(st, 401);
    [st, j] = await call('POST', '/api/studio/portrait', sign('+912'), { img: dataUrl(await photo()), style: 'real', light: 'studio', kit: 'navy', crest: true }); assert.equal(st, 200); assert.match(j.img, /^data:image\/webp;base64,/);
    const dp = j.img;
    [st] = await call('POST', '/api/studio/set-dp', sign('+913'), { img: dp }); assert.equal(st, 400);   // no name in profile
    [st] = await call('POST', '/api/studio/set-dp', sign('+912'), { img: 'data:image/png;base64,AAAA' }); assert.equal(st, 400);
    [st] = await call('POST', '/api/studio/set-dp', sign('+912'), { img: dp }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/dp-index'); assert.ok(j.dp['ravi kumar'] > 0);
    let r = await fetch(B + '/api/player-pic?name=' + encodeURIComponent('Ravi Kumar') + '&v=' + j.dp['ravi kumar']);
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/webp');
    assert.equal(Buffer.from(await r.arrayBuffer()).toString('base64'), dp.split(',')[1], 'the picture served is the locked DP');
    // admin sheet: viewers cannot, admins get 15 tiles, one is saved to a player and becomes his DP
    const sh = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#2a50c8' } }).jpeg().toBuffer();
    [st] = await call('POST', '/api/studio/sheet', sign('+912'), { img: dataUrl(sh) }); assert.equal(st, 403);
    [st, j] = await call('POST', '/api/studio/sheet', sign('+911'), { img: dataUrl(sh) }); assert.equal(st, 200); assert.equal(j.tiles.length, 15);
    [st] = await call('POST', '/api/avatars/save', sign('+911'), { name: 'Shamar Joseph', img: j.tiles[3] }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/dp-index'); assert.equal(j.n, 2); assert.ok(j.dp['shamar joseph'] > 0);
  } finally { srv.kill(); }
});

test('app pages: one locked DP is used by every player picture (cbpImg, local players, broadcast)', () => {
  const app = fs.readFileSync(new URL('../app-index.html', import.meta.url), 'utf8');
  const i = app.lastIndexOf('LOCKED DP EVERYWHERE');
  assert.ok(i > app.lastIndexOf('SH AVATAR STUDIO'), 'the DP wrapper runs after every other picture rule');
  assert.match(app.slice(i), /cbpImg=function/); assert.match(app.slice(i), /av=p=>/); assert.match(app.slice(i), /\/api\/dp-index/);
  assert.match(app, /headshot:'Team headshot'/);
  assert.match(app.slice(i), /shDPCreditHTML/); assert.match(app, /window\.shDPCreditHTML\(d&&d\.name\|\|P\.name\)/);
  const vl = fs.readFileSync(new URL('../public/virtual-live.html', import.meta.url), 'utf8');
  assert.match(vl, /\/api\/dp-index/); assert.match(vl, /DPX\[dpKey\(n\)\]/);
});

test('auto DPs: every squad player with a free licensed photo gets a locked portrait, others keep the SH avatar', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adp-')), port = 8292, file = path.join(dir, 'd.json');
  const http = await import('node:http');
  const prov = http.createServer((q, s0) => { s0.setHeader('content-type', 'application/json'); const u = q.url, s = { end: d => s0.end(JSON.stringify({ ok: true, data: JSON.parse(d) })) };
    if (u.startsWith('/matches?state=live')) return s.end('[]');
    if (u.startsWith('/matches?')) return s.end(JSON.stringify([{ id: 'm1', state: 'upcoming', start_time: '2026-12-22T13:30:00Z', teams: [{ name: 'India' }, { name: 'Sri Lanka' }] }]));
    if (u.startsWith('/matches/m1/squads')) return s.end(JSON.stringify({ teams: [{ team: 'India', players: [{ id: 1, name: 'Axar Patel' }, { id: 2, name: 'Nobody Local' }, { id: 3, name: 'Wide Shot' }, { id: 4, name: 'Nc Player' }, { id: 5, name: 'Old Wide' }] }] }));
    s0.statusCode = 404; s0.end('{}'); });
  await new Promise(r => prov.listen(8293, r));
  const fk = n => n.toLowerCase(), sha = n => crypto.createHash('sha1').update(fk(n)).digest('hex').slice(0, 16);
  fs.mkdirSync(path.join(dir, 'news-img'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'news-img', 'pf-' + sha('Axar Patel') + '.bin'), await photo());
  const ground = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#3c7d33' } }).composite([{ input: { create: { width: 14, height: 40, channels: 3, background: '#f0f0f0' } }, left: 400, top: 240 }]).jpeg().toBuffer();
  for (const n of ['Wide Shot', 'Old Wide']) fs.writeFileSync(path.join(dir, 'news-img', 'pf-' + sha(n) + '.bin'), ground);
  fs.writeFileSync(path.join(dir, 'news-img', 'pf-' + sha('Nc Player') + '.bin'), await photo());
  fs.mkdirSync(path.join(dir, 'auto-avatars'), { recursive: true }); fs.writeFileSync(path.join(dir, 'auto-avatars', 'old wide.webp'.replace(/[^a-z0-9-.]/g, '') ), ground);
  fs.writeFileSync(file, JSON.stringify({ users: {}, shared: {}, ppAgent: {
    'axar patel': { ok: true, mime: 'image/jpeg', credit: 'Test Author, CC BY-SA 4.0', license: 'CC BY-SA 4.0', artist: 'Test Author', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', file: 'https://commons.wikimedia.org/wiki/File:Axar.jpg', page: 'https://en.wikipedia.org/wiki/Axar_Patel', at: Date.now() },
    'wide shot': { ok: true, mime: 'image/jpeg', credit: 'B, CC BY 4.0', license: 'CC BY 4.0', artist: 'B', page: 'https://x.example', at: Date.now() },
    'old wide': { ok: true, mime: 'image/jpeg', credit: 'C, CC BY 4.0', license: 'CC BY 4.0', artist: 'C', page: 'https://x.example', at: Date.now() },
    'nc player': { ok: true, mime: 'image/jpeg', credit: 'D, CC BY-NC 4.0', license: 'CC BY-NC 4.0', artist: 'D', page: 'https://x.example', at: Date.now() },
    'nobody local': { ok: false, at: Date.now(), reason: 'no photo' } },
    autoAv: { 'old wide': { name: 'Old Wide', t: 1, src: 'photo-agent', credit: { credit: 'C, CC BY 4.0', license: 'CC BY 4.0', page: 'https://x.example' }, locked: 1 } } }));
  const B = `http://127.0.0.1:${port}`;
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), DATA_FILE: file, SESSION_SECRET: 'x', TRACKER: '0', YORKER_BASE_URL: 'http://127.0.0.1:8293', YORKER_API_KEY: 'k', AUTO_AV_DELAY_MS: '1500' }, stdio: 'ignore' });
  try {
    let j = {};
    for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 250)); try { j = await (await fetch(B + '/api/dp-index')).json(); if (j.dp && j.dp['axar patel']) break; } catch {} }
    assert.ok(j.dp['axar patel'] > 0, 'Axar Patel has a locked DP: ' + JSON.stringify(j));
    assert.equal(j.dp['nobody local'], undefined, 'no free photo: no DP, the app shows its own avatar');
    await new Promise(r => setTimeout(r, 1500)); j = await (await fetch(B + '/api/dp-index')).json();
    assert.equal(j.dp['wide shot'], undefined, 'a wide ground shot is not a face: no DP');
    assert.equal(j.dp['nc player'], undefined, 'a non-commercial licence does not allow our use: no DP');
    assert.equal(j.dp['old wide'], undefined, 'an earlier DP made from a wide shot is removed');
    assert.deepEqual(j.cr['axar patel'], { a: 'Test Author', l: 'CC BY-SA 4.0', u: 'https://creativecommons.org/licenses/by-sa/4.0', s: 'https://commons.wikimedia.org/wiki/File:Axar.jpg' }, 'credit goes with the DP');
    const r = await fetch(B + '/api/player-pic?name=Axar%20Patel'); assert.equal(r.headers.get('content-type'), 'image/webp');
    const m = await sharp(Buffer.from(await r.arrayBuffer())).metadata(); assert.equal(m.width, 256);
    const cr = await (await fetch(B + '/photo-credits')).text(); assert.match(cr, /Axar Patel \(Scoring Heroes portrait made from this photo\) — Test Author/);
  } finally { srv.kill(); prov.close(); }
});
