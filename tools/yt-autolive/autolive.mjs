// Scoring Heroes YouTube auto-streamer: every live provider match goes live on the channel by itself.
// For each stream ("slot") it opens the virtual broadcast (/virtual-live: 3D ground, graphics, commentary,
// records, voice, crowd sound) in its own hidden Chromium with its own virtual screen, speaker and voice server,
// and pushes picture + sound to YouTube over RTMP.
//
// Plan: the top live match (India first, then T20/T10) in English, Telugu and Hindi; every other live match in
// English; at most MAX_STREAMS at once (the server's capacity). A finished match stays on air for its result,
// then its stream stops and the next match takes the slot.
//
// Two ways to reach YouTube:
//  A) Channel connected once with "Allow" (recommended): YT_STREAMER_SECRET set. The streamer gets a token from
//     the app (APP_URL/api/yt/token) and creates one YouTube live per match (in Hindi), with the match title.
//  B) Fixed stream keys: YT_KEY_EN / YT_KEY_TE / YT_KEY_HI (or YT_STREAM_KEY). Only the top match, one stream per key.
//
// Other settings: APP_URL (default the Render app), MAX_STREAMS (default 4), FORMAT h|v, FPS (default 30),
// PRIVACY public|unlisted|private (default public), CHECK_SECONDS (default 30), DELAY 0..30,
// OUT_DIR (testing: write <slot>.flv files instead of YouTube), RUN_SECONDS (testing).
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const E = process.env;
const APP = String(E.APP_URL || 'https://scoring-heroes-api.onrender.com').replace(/\/+$/, '');
const RTMP = String(E.RTMP_URL || 'rtmp://a.rtmp.youtube.com/live2').replace(/\/+$/, '');
const OUT_DIR = E.OUT_DIR || '';
const VERT = E.FORMAT === 'v';
import os from 'node:os';
const CORES = os.cpus().length || 1;
// a 1-core box (smallest free Oracle size) cannot draw the 3D ground and encode 720p smoothly: drop to 480p there so the
// video stays smooth (audio is unaffected). A 2+ core box uses full 720p. Override with WIDTH/HEIGHT if needed.
const LAND = (+E.WIDTH && +E.HEIGHT) ? [+E.WIDTH, +E.HEIGHT] : (CORES <= 1 ? [854, 480] : [1280, 720]);
const [W, H] = VERT ? [LAND[1], LAND[0]] : LAND;
const VBIT = Math.min(W, H) <= 480 ? '1400k' : '2500k';   // bitrate to match the resolution
const FPS = Math.max(15, Math.min(60, +E.FPS || (CORES <= 1 ? 20 : 30)));
const CHECK = Math.max(15, +E.CHECK_SECONDS || 30) * 1000;
const DELAY = Math.max(0, Math.min(30, +E.DELAY || 0));
// how many matches this box can stream at once: each stream draws the 3D ground in Chromium and encodes video, about
// 1.5 cores and 1.5 GB each. A 1-2 core box streams one match, the free Oracle Ampere box (4 cores, 24 GB) two. MAX_STREAMS
// stays the upper limit; FORCE_STREAMS=1 uses MAX_STREAMS as it is (for a box known to handle more).
const FIT = Math.max(1, Math.min(CORES <= 2 ? 1 : Math.floor(CORES / 1.5), Math.floor(os.totalmem() / 1.5e9) || 1));
const MAX = Math.max(1, Math.min(12, +E.MAX_STREAMS || 4, E.FORCE_STREAMS ? 12 : FIT));
const CHROME = E.CHROME_PATH || 'chromium';
// ---- local commentator voices (Piper, open source, free): the broadcast page asks http://127.0.0.1:TTS_PORT/tts for each line ----
const PIPER_DIR = E.PIPER_DIR || '/opt/piper', TTS_PORT = +E.TTS_PORT || 5005;
const PV = { en: { lead: 'en_US-ryan-high', expert: 'en_GB-alan-medium' }, hi: { lead: 'hi_IN-rohan-medium', expert: 'hi_IN-pratham-medium' }, te: { lead: 'te_IN-venkatesh-medium', expert: 'te_IN-padmavathi-medium' } };
const LOCAL_TTS = fs.existsSync(PIPER_DIR + '/piper') && Object.values(PV).some(v => fs.existsSync(`${PIPER_DIR}/${v.lead}.onnx`));
const tcache = new Map(); let tq = Promise.resolve();
// livelier delivery for big moments (four, six, wicket), calmer otherwise: same settings as the app's own voice
const pArgs = (role, mood) => mood === 'big' ? ['--length_scale', '0.8', '--noise_scale', '0.8', '--noise_w', '1.0', '--sentence_silence', '0.08'] : ['--length_scale', role === 'lead' ? '0.9' : '0.97', '--noise_scale', '0.72', '--noise_w', '0.9', '--sentence_silence', '0.18'];
const piper = (model, text, role, mood) => new Promise((res, rej) => { const out = `/tmp/tts-${crypto.randomUUID()}.wav`, p = spawn(PIPER_DIR + '/piper', ['--model', `${PIPER_DIR}/${model}.onnx`, '--output_file', out, ...pArgs(role, mood)], { stdio: ['pipe', 'ignore', 'ignore'] });
  p.on('error', rej); p.on('exit', c => { try { const b = fs.readFileSync(out); fs.unlinkSync(out); c === 0 && b.length > 1000 ? res(b) : rej(new Error('piper ' + c)); } catch (e) { rej(e); } }); p.stdin.end(text); });
if (LOCAL_TTS) http.createServer(async (q, r) => {
  const h = { 'access-control-allow-origin': '*', 'access-control-allow-private-network': 'true' };
  if (q.method === 'OPTIONS') { r.writeHead(204, { ...h, 'access-control-allow-methods': 'GET' }); return r.end(); }
  const u = new URL(q.url, 'http://x'), lang = PV[u.searchParams.get('lang')] ? u.searchParams.get('lang') : 'en', role = u.searchParams.get('role') === 'expert' ? 'expert' : 'lead';
  let m = PV[lang][role]; if (!fs.existsSync(`${PIPER_DIR}/${m}.onnx`)) m = PV[lang][role === 'lead' ? 'expert' : 'lead'];
  const text = String(u.searchParams.get('text') || '').replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!text || !fs.existsSync(`${PIPER_DIR}/${m}.onnx`)) { r.writeHead(404, { ...h, 'content-type': 'application/json' }); return r.end('{"ok":false}'); }
  try { const mood = u.searchParams.get('mood') === 'big' ? 'big' : '', k = m + '|' + mood + '|' + text; let b = tcache.get(k); if (!b) { const job = tq.then(() => piper(m, text, role, mood)); tq = job.catch(() => {}); b = await job; tcache.set(k, b); if (tcache.size > 500) tcache.delete(tcache.keys().next().value); }
    r.writeHead(200, { ...h, 'content-type': 'audio/wav' }); r.end(b); } catch (e) { r.writeHead(500, h); r.end(); }
}).listen(TTS_PORT, '127.0.0.1');
const SECRET = String(E.YT_STREAMER_SECRET || '').trim();
// cloud = the always-on server; pc = a home computer that streams only until the cloud server is up, then steps aside
const WHO = E.STREAMER_WHO === 'pc' ? 'pc' : 'cloud';
const rtmpOut = t => E.RTMPS === '1' ? String(t).replace(/^rtmp:\/\/([a-z0-9.-]*?)\.rtmp\.youtube\.com(:\d+)?\//, 'rtmps://$1.rtmps.youtube.com:443/') : t;
const SELF_URL = E.SPACE_HOST ? 'https://' + E.SPACE_HOST : (E.SELF_URL || '');
// small status page (hosts such as Hugging Face Spaces need the app to answer on a port)
if (E.PORT) http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ ok: true, who: WHO, mode: MODE, streams: [...slots.values()].map(x => ({ name: x.name, lang: x.lang })), up: Math.round(process.uptime()) })); }).listen(+E.PORT, '0.0.0.0');
const PRIVACY = ['public', 'unlisted', 'private'].includes(E.PRIVACY) ? E.PRIVACY : 'public';
const LANGS = { en: 'English', te: 'Telugu', hi: 'Hindi' };
// "SH ref" line, same as yt-planner.mjs (kept inline: this file runs on its own on the streamer boxes)
const refGmt = m => { const x = String(m.dateTimeGMT || ''); const t = Date.parse(x + (/Z|[+-]\d\d:?\d\d$/.test(x) ? '' : 'Z')); return isFinite(t) ? t : 0; };
const refTeam = x => String(x || '').toLowerCase().replace(/\bwomen\b/g, 'w').replace(/\bmen\b/g, '').replace(/[^a-z0-9]/g, '');
const refLine = (m, lang) => { const teams = (m.teams || []).map(t => refTeam(t && t.name)).filter(Boolean).sort().join('-') || refTeam(m.name) || String(m.id || ''), t0 = refGmt(m), day = t0 ? new Date(t0 + 5.5 * 36e5).toISOString().slice(0, 10) : 'nodate'; return `SH ref: ${String(m.id || '').replace(/\s/g, '').slice(0, 40)} ${(teams.slice(0, 70) + '@' + day).replace(/\s/g, '')} ${lang}`; };

const keyOf = l => String(E['YT_KEY_' + l.toUpperCase()] || (l === 'en' ? E.YT_STREAM_KEY : '') || '').trim();
const MODE = OUT_DIR ? 'file' : SECRET ? 'api' : 'keys';
const log = (...a) => console.log(new Date().toISOString(), ...a);
if (MODE === 'keys' && !['en', 'te', 'hi'].some(keyOf)) { console.error('Set YT_STREAMER_SECRET (channel connected in the app) or YT_KEY_EN / YT_KEY_TE / YT_KEY_HI.'); process.exit(1); }

const kids = new Set();
function run(cmd, args, opts = {}) {
  const p = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts });
  kids.add(p); p.on('exit', () => kids.delete(p)); p.on('error', e => log(cmd, 'failed:', e.message)); return p;
}
const stopAll = () => { for (const p of kids) try { p.kill('SIGTERM'); } catch {} };
process.on('SIGTERM', () => { stopAll(); process.exit(0); });
process.on('SIGINT', () => { stopAll(); process.exit(0); });

// fallback priority (when the app isn't assigning): biggest-draw matches first. The app sends drawRank with every match
// (stream-rank.mjs); this copy of the same rule is used only when it is missing. The list's "prio" is the app's display
// order (India first, then T20) and is NOT used: it put small T20 matches ahead of Big Bash / ILT20.
const BIG = ['india', 'pakistan', 'australia', 'england', 'south africa', 'new zealand', 'sri lanka', 'bangladesh', 'west indies', 'afghanistan'];
const FRANCH = /^(adelaide strikers|brisbane heat|hobart hurricanes|melbourne renegades|melbourne stars|perth scorchers|sydney sixers|sydney thunder|chennai super kings|mumbai indians|royal challengers|kolkata knight riders|sunrisers hyderabad|rajasthan royals|delhi capitals|punjab kings|lucknow super giants|gujarat titans|karachi kings|lahore qalandars|islamabad united|peshawar zalmi|quetta gladiators|multan sultans|paarl royals|pretoria capitals|joburg super kings|durban'?s? super giants|mi cape town|sunrisers eastern cape|abu dhabi knight riders|desert vipers|dubai capitals|gulf giants|mi emirates|sharjah warriors|trinbago knight riders|guyana amazon warriors|barbados royals|jamaica tallawahs|st lucia kings|saint lucia kings|antigua (and|&) barbuda falcons|st kitts (and|&) nevis patriots|seattle orcas|texas super kings|washington freedom|san francisco unicorns|los angeles knight riders|mi new york)\b/i;
const LEAGUES = /(indian premier|\bipl\b|big bash|\bbbl\b|pakistan super|\bpsl\b|caribbean premier|\bcpl\b|\bsa20\b|international league t20|\bilt20\b|the hundred|major league cricket|\bmlc\b|bangladesh premier|\bbpl\b|lanka premier|\blpl\b|abu dhabi t10|super smash|vitality blast|t20 blast|global t20|women'?s premier league|\bwpl\b|\bwbbl\b)/i;
const ICC = /(world cup|champions trophy|world test championship|asia cup)/i, NOT_TOP = /(qualifier|qualifying|playoff|play-off|challenge league|cwc league|division|regional|sub.?regional)/i;
const baseRank = m => {
  const teams = (m.teams || []).map(t => String(t && t.name || '').toLowerCase()), series = String(m.series || m.seriesName || '').toLowerCase();
  const base = n => n.replace(/\s+(women|w|a|u19|u-19|under.?19|xi|emerging)\b.*$/, '').trim();
  const bigCount = teams.filter(n => BIG.includes(base(n))).length;
  const women = !!m.women || /\bwomen\b/.test(series) || teams.some(n => /\bwomen\b/.test(n));
  const youth = /(u19|u-19|under.?19|youth|academy)/.test(series) || teams.some(n => /(u19|u-19|under.?19)/.test(n));
  const second = teams.some(n => /\s(a|xi|emerging)$/.test(n.replace(/\s+women$/, '')));
  const india = teams.some(n => /^india\b/.test(n)), pak = teams.some(n => /^pakistan\b/.test(n)), icc = ICC.test(series) && !NOT_TOP.test(series);
  let s = india && pak ? 0 : india ? 6 : /indian premier|\bipl\b/.test(series) ? 6 : icc && bigCount >= 1 ? 8 : bigCount === 2 ? 12 : LEAGUES.test(series) || teams.filter(n => FRANCH.test(n)).length === 2 ? 16 : icc ? 20 : bigCount === 1 ? 22 : 40;
  if (second) s += 14; if (women) s += 16; if (youth) s += 26;
  return s;
};
const prio = m => {
  if (m.drawRank != null && isFinite(+m.drawRank)) return +m.drawRank;
  const t = String(m.type || '').toLowerCase();
  return baseRank(m) + (/t20|t10|hundred/.test(t) ? 0 : /odi|list/.test(t) ? 6 : 14);
};
async function liveList() {
  try { const r = await fetch(APP + '/api/live', { signal: AbortSignal.timeout(40000) }); const d = await r.json(); return (d.matches || []).filter(m => m && m.id); }   // the first call may wake a sleeping server
  catch (e) { log('live list not reachable:', e.message); return null; }
}

// ---------- YouTube Data API (mode A) ----------
let tok = null;
async function access() {
  if (tok && tok.exp > Date.now() + 120e3) return tok.t;
  const r = await fetch(APP + '/api/yt/token?k=' + encodeURIComponent(SECRET), { signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error('YouTube not connected (' + (j.error || r.status) + ')');
  tok = { t: j.access_token, exp: Date.now() + (j.expires_in || 600) * 1000 }; return tok.t;
}
async function yt(method, path, body) {
  const r = await fetch('https://www.googleapis.com/youtube/v3/' + path, { method, headers: { authorization: 'Bearer ' + await access(), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`YouTube ${path.split('?')[0]} ${r.status}: ${j.error?.message || ''}`);
  return j;
}
async function createLive(m, lang) {
  // the app lists every match on YouTube ahead (title, tags, thumbnail, schedule): take that live
  let said = '';
  try { const r = await fetch(`${APP}/api/yt/slot?k=${encodeURIComponent(SECRET)}&id=${encodeURIComponent(m.id)}&lang=${lang}`, { signal: AbortSignal.timeout(120000) }); const j = await r.json(); if (j.ok && j.target) return { target: j.target, broadcast: j.broadcast }; said = String(j.error || r.status); log('planned live not available:', said); } catch (e) { log('planned live not reachable:', e.message); }
  // the app said no on purpose (quota kept for main matches, quota used up, teams not decided, paused): respect it, never make our own
  if (/quota|budget|teams not decided|paused|not found/i.test(said)) throw new Error(said);
  const title = `${m.name} | Live Score & ${LANGS[lang]} Commentary | Scoring Heroes`.slice(0, 100);
  const desc = `${m.name}${m.series ? ' · ' + m.series : ''}\nLive score, ball-by-ball ${LANGS[lang]} commentary, player records and match graphics by Scoring Heroes.\nFollow the match in the app: ${APP}\n#cricket #livescore #ScoringHeroes\n\n${refLine(m, lang)}`;   // the ref line lets the app find this live again and delete it if it never goes on air
  const s = await yt('POST', 'liveStreams?part=snippet,cdn,contentDetails', { snippet: { title: title.slice(0, 128) }, cdn: { frameRate: FPS >= 60 ? '60fps' : '30fps', ingestionType: 'rtmp', resolution: VERT ? 'variable' : '720p' }, contentDetails: { isReusable: false } });
  const b = await yt('POST', 'liveBroadcasts?part=snippet,status,contentDetails', { snippet: { title, description: desc, scheduledStartTime: new Date(Date.now() + 30e3).toISOString() }, status: { privacyStatus: PRIVACY, selfDeclaredMadeForKids: false }, contentDetails: { enableAutoStart: true, enableAutoStop: true, latencyPreference: 'low', monitorStream: { enableMonitorStream: false } } });
  await yt('POST', `liveBroadcasts/bind?id=${b.id}&part=id&streamId=${s.id}`);
  const ing = s.cdn.ingestionInfo;
  return { target: `${ing.ingestionAddress}/${ing.streamName}`, broadcast: b.id, stream: s.id, own: true };
}
async function endLive(slot) {
  if (!slot.broadcast) return;
  let life = '';
  try { const r = await yt('GET', `liveBroadcasts?part=status&id=${slot.broadcast}`); life = r.items?.[0]?.status?.lifeCycleStatus || ''; } catch {}
  if (/^(created|ready)$/.test(life)) {   // never went on air: a live this streamer made itself is deleted now (the app cleans its own planned ones)
    if (slot.own) { try { await yt('DELETE', `liveBroadcasts?id=${slot.broadcast}`); if (slot.stream) await yt('DELETE', `liveStreams?id=${slot.stream}`); log('removed the unaired live', slot.broadcast); } catch (e) { log('could not remove the unaired live:', e.message); } }
    return;
  }
  try { await yt('POST', `liveBroadcasts/transition?broadcastStatus=complete&id=${slot.broadcast}&part=id`); } catch (e) { /* auto-stop also ends it */ }
}

// ---------- one stream = one screen + speaker + voice server + browser + encoder ----------
const free = Array.from({ length: MAX }, (_, i) => i);
const slots = new Map();   // key "matchId|lang" -> slot
let pulse = null;
async function sound() {
  if (pulse) return;
  pulse = run('pulseaudio', ['--daemonize=no', '--exit-idle-time=-1', '--disallow-exit', '-n', '--load=module-native-protocol-unix',
    ...Array.from({ length: MAX }, (_, i) => `--load=module-null-sink sink_name=sh_${i} sink_properties=device.description=sh_${i}`)]);
  await sleep(2500);
}
async function startSlot(m, lang) {
  const i = free.shift(); if (i == null) return;
  const s = { key: m.id + '|' + lang, id: m.id, lang, i, disp: ':' + (99 + i), sink: 'sh_' + i, sock: `/tmp/spd-${i}.sock`, kids: [], since: Date.now(), name: m.name };
  slots.set(s.key, s);
  try {
    if (MODE === 'api') Object.assign(s, await createLive(m, lang));
    else if (MODE === 'keys') s.target = `${RTMP}/${keyOf(lang)}`;
    else s.target = `${OUT_DIR}/${m.id}-${lang}.flv`;
  } catch (e) { log('could not create the YouTube live for', m.name, lang, '-', e.message); slots.delete(s.key); free.push(i); s.failedAt = Date.now(); failed.set(s.key, Date.now()); return; }
  const env = { ...E, DISPLAY: s.disp, PULSE_SINK: s.sink, SPEECHD_ADDRESS: 'unix_socket:' + s.sock };
  s.kids.push(run('Xvfb', [s.disp, '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' }));
  s.kids.push(spawn('speech-dispatcher', ['-d', '-c', 'unix_socket', '-S', s.sock, '-t', '0', '-P', `/tmp/spd-${i}.pid`], { stdio: 'ignore', env }));
  await sleep(1500);
  const url = `${APP}/virtual-live?id=${encodeURIComponent(m.id)}&auto=1&lang=${lang}${VERT ? '&fmt=v' : ''}${DELAY ? '&delay=' + DELAY : ''}${LOCAL_TTS ? '&tts=local&ttsport=' + TTS_PORT : ''}`;
  s.browser = () => { const b = run(CHROME, ['--kiosk', `--app=${url}`, `--window-size=${W},${H}`, '--window-position=0,0', '--autoplay-policy=no-user-gesture-required', '--enable-speech-dispatcher',
    ...GL_MODES[s.gl || 0], '--no-first-run', '--no-default-browser-check', '--disable-infobars', '--hide-scrollbars',
    '--disable-translate', '--disable-features=Translate,MediaRouter,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests,LocalNetworkAccessChecks', '--disable-session-crashed-bubble', '--noerrdialogs', '--no-sandbox', '--disable-dev-shm-usage', `--user-data-dir=/tmp/sh-autolive-${i}`], { env, stdio: 'ignore' });
    s.bp = b; b.on('exit', () => { if (slots.get(s.key) === s && !s.stopping) { log(s.key, 'browser closed, reopening'); setTimeout(() => s.browser(), 3000); } }); s.kids.push(b); };
  s.encoder = () => { const f = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'warning', '-f', 'x11grab', '-video_size', `${W}x${H}`, '-framerate', String(FPS), '-draw_mouse', '0', '-i', s.disp + '.0', '-f', 'pulse', '-i', s.sink + '.monitor',
    '-c:v', 'libx264', '-preset', CORES <= 1 ? 'ultrafast' : 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-b:v', VBIT, '-maxrate', VBIT, '-bufsize', String(parseInt(VBIT) * 2) + 'k', '-g', String(FPS * 2), '-keyint_min', String(FPS * 2),
    '-af', 'acompressor=threshold=0.25:ratio=4:attack=5:release=200,alimiter=limit=0.89', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-f', 'flv', rtmpOut(s.target)], { env });
    f.on('exit', code => { if (slots.get(s.key) === s && !s.stopping) { log(s.key, 'encoder stopped', code, '- restarting'); setTimeout(() => s.encoder(), 3000); } }); s.kids.push(f); };
  s.browser(); await sleep(7000); s.encoder();
  s.watch = setInterval(() => watchSlot(s).catch(() => {}), 20000);
  log('ON AIR', m.name, `(${LANGS[lang]})`, MODE === 'api' ? 'youtube.com/watch?v=' + s.broadcast : MODE);
}
// ---------- picture watchdog: a stream must never stay black ----------
// Every 20 s a tiny grey copy of the virtual screen is taken. A black screen for a minute means the browser is not drawing:
// it is restarted, and from the second time with a safer drawing mode
// (0: 3D by SwiftShader, 1: same with software page drawing, 2: no GPU at all - graphics and score still show).
const GL_MODES = [
  ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-compositing'],
  ['--disable-gpu', '--disable-gpu-compositing']];
function grabTiny(disp) {
  return new Promise(res => { const out = []; const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'x11grab', '-video_size', `${W}x${H}`, '-i', disp + '.0', '-frames:v', '1', '-vf', 'scale=32:18,format=gray', '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, 15000);
    p.stdout.on('data', d => out.push(d)); p.on('exit', () => { clearTimeout(t); const b = Buffer.concat(out); res(b.length >= 32 * 18 ? b.subarray(0, 32 * 18) : null); }); p.on('error', () => { clearTimeout(t); res(null); }); });
}
async function watchSlot(s) {
  if (s.stopping || s.checking || Date.now() - (s.browserAt || s.since) < 90e3) return;   // give a fresh browser 90 s to load
  s.checking = true;
  try {
    const f = await grabTiny(s.disp); if (!f) return;
    let sum = 0, lo = 255, hi = 0; for (let k = 0; k < f.length; k++) { sum += f[k]; lo = Math.min(lo, f[k]); hi = Math.max(hi, f[k]); }
    const lum = sum / f.length, black = lum < 14 && hi - lo < 16;   // an empty screen is one flat dark colour; a dark scene still has detail
    s.bad = black ? (s.bad || 0) + 1 : 0; s.health = { lum: Math.round(lum), black, gl: s.gl || 0, restarts: s.restarts || 0, at: Date.now() };
    if (s.bad >= 3) {
      s.restarts = (s.restarts || 0) + 1; if (s.restarts >= 2) s.gl = Math.min(GL_MODES.length - 1, (s.gl || 0) + 1);
      log(s.key, 'picture is black - restarting the browser, drawing mode', s.gl || 0);
      s.bad = 0; s.browserAt = Date.now(); try { s.bp && s.bp.kill('SIGKILL'); } catch {}
    }
  } finally { s.checking = false; }
}
async function stopSlot(s, why) {
  s.stopping = true; clearInterval(s.watch); log('off air', s.name, `(${LANGS[s.lang]})`, '-', why);
  for (const k of s.kids.slice().reverse()) try { k.kill('SIGINT'); } catch {}
  await sleep(1500); for (const k of s.kids) try { k.kill('SIGKILL'); } catch {}
  if (MODE === 'api') await endLive(s);
  slots.delete(s.key); free.push(s.i); free.sort((a, b) => a - b);
}

// ---------- what should be on air right now ----------
const endedAt = new Map(), failed = new Map();
const PRIMARY = ['en', 'te', 'hi'].includes(String(E.PRIMARY_LANG || '').toLowerCase()) ? String(E.PRIMARY_LANG).toLowerCase() : '';
function plan(list) {
  const live = list.filter(m => m.started && !m.ended).sort((a, b) => prio(a) - prio(b));
  const want = [];
  if (PRIMARY) {   // this box is dedicated to one language: top match first, then the next matches, all in that language
    for (const m of live) want.push([m, PRIMARY]);
    return want.slice(0, MAX);
  }
  // one live per match, in Hindi (the app's rule): never the same match twice in other languages
  const l = MODE === 'keys' ? ['hi', 'en', 'te'].find(keyOf) : 'hi';
  if (l) for (const m of (MODE === 'keys' ? live.slice(0, 1) : live)) want.push([m, l]);
  return want.slice(0, MAX);
}

// a stable id for this box, so the app can hand each box a distinct share of the work. Use the Oracle instance name when
// available (stable across restarts), otherwise a random id for this run.
let SELFNAME = '';
if (WHO === 'cloud') try { const r = await fetch('http://169.254.169.254/opc/v2/instance/', { headers: { Authorization: 'Bearer Oracle' }, signal: AbortSignal.timeout(5000) }); if (r.ok) SELFNAME = (await r.json()).displayName || ''; } catch {}
const BOXID = E.BOX_ID || SELFNAME || (WHO + '-' + Math.random().toString(36).slice(2, 9));

await sound();
log(`Scoring Heroes auto-streamer: ${MODE} mode, box ${BOXID}, up to ${MAX} streams, ${W}x${H} ${FPS}fps`);
for (;;) {
  let beat = null;
  if (MODE === 'api') try { beat = await (await fetch(`${APP}/api/yt/beat?k=${encodeURIComponent(SECRET)}&who=${WHO}&box=${encodeURIComponent(BOXID)}&cap=${MAX}${SELF_URL ? '&url=' + encodeURIComponent(SELF_URL) : ''}&st=${encodeURIComponent(JSON.stringify({ cores: CORES, fps: FPS, slots: [...slots.values()].map(x => ({ name: x.name, lang: x.lang, since: x.since, ...(x.health || {}) })) }).slice(0, 1800))}`, { signal: AbortSignal.timeout(20000) })).json(); } catch {}
  if (beat && beat.paused) {   // the admin paused the streams in the app: everything goes off air until resumed
    if (slots.size) { log('streams paused by the admin'); for (const s of [...slots.values()]) await stopSlot(s, 'paused by the admin'); }
    await sleep(CHECK); continue;
  }
  if (WHO === 'pc' && beat && beat.cloud) {   // the cloud server streams now: this computer hands over
    if (slots.size) { log('the cloud server is streaming now: this computer stops'); for (const s of [...slots.values()]) await stopSlot(s, 'handed over to the cloud server'); }
    await sleep(CHECK); continue;
  }
  const list = await liveList();
  if (list) {
    const byId = new Map(list.map(m => [m.id, m]));
    // the app tells this box which matches+languages to stream (its share of all live matches); fall back to the local plan
    const want = (beat && Array.isArray(beat.assign)) ? beat.assign.map(a => [byId.get(a.id), a.lang]).filter(([m]) => m) : plan(list);
    const wantKeys = new Set(want.map(([m, l]) => m.id + '|' + l));
    for (const s of [...slots.values()]) {
      const m = byId.get(s.id);
      if (m && m.ended) { if (!endedAt.has(s.key)) endedAt.set(s.key, Date.now()); if (Date.now() - endedAt.get(s.key) > 150e3) await stopSlot(s, 'match finished'); continue; }   // keep the result board on air for 2.5 minutes
      if (!m) { if (!endedAt.has(s.key)) endedAt.set(s.key, Date.now()); if (Date.now() - endedAt.get(s.key) > 300e3) await stopSlot(s, 'no longer in the live list'); continue; }
      if (!wantKeys.has(s.key) && free.length === 0 && want.some(([w, l]) => !slots.has(w.id + '|' + l))) await stopSlot(s, 'a higher-priority match needs the slot');
    }
    for (const [m, l] of want) { const k = m.id + '|' + l; if (slots.has(k) || !free.length) continue; if (failed.has(k) && Date.now() - failed.get(k) < 10 * 60e3) continue; await startSlot(m, l); }
  }
  if (E.RUN_SECONDS && process.uptime() > +E.RUN_SECONDS) { for (const s of [...slots.values()]) await stopSlot(s, 'test finished'); stopAll(); process.exit(0); }
  await sleep(CHECK);
}
