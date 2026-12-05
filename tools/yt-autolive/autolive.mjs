// Scoring Heroes YouTube auto-streamer, three languages at once.
// Watches the app for live provider matches. As soon as one is live it opens the virtual broadcast
// (/virtual-live?id=auto: own graphics, own commentary, voice, crowd sound) once per language in a
// hidden Chromium, and pushes picture + sound to YouTube over RTMP, one stream key per language.
// When no match is live it stops, so YouTube closes those broadcasts; the next match starts new ones by itself.
//
// Settings (environment):
//   YT_KEY_EN, YT_KEY_TE, YT_KEY_HI   YouTube stream keys (YouTube Studio > Go live > Stream > Stream key; one key per language).
//                                     A language without a key is skipped. YT_STREAM_KEY alone = English only.
//   APP_URL         the app address, default https://scoring-heroes-api.onrender.com
//   FORMAT          h = 1280x720 landscape (default), v = 720x1280 vertical
//   FPS             frames per second, default 30 (use 25 on a small server)
//   RTMP_URL        default rtmp://a.rtmp.youtube.com/live2
//   OUT_DIR         write <lang>.flv files there instead of YouTube (testing); LANGS=en,te,hi picks which
//   DELAY           seconds the graphics wait behind the feed (0-30), default 0
//   CHECK_SECONDS   how often the live list is checked, default 60
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const E = process.env;
const APP = String(E.APP_URL || 'https://scoring-heroes-api.onrender.com').replace(/\/+$/, '');
const RTMP = String(E.RTMP_URL || 'rtmp://a.rtmp.youtube.com/live2').replace(/\/+$/, '');
const OUT_DIR = E.OUT_DIR || '';
const VERT = E.FORMAT === 'v';
const [W, H] = VERT ? [720, 1280] : [1280, 720];
const FPS = Math.max(15, Math.min(60, +E.FPS || 30));
const CHECK = Math.max(15, +E.CHECK_SECONDS || 60) * 1000;
const DELAY = Math.max(0, Math.min(30, +E.DELAY || 0));
const CHROME = E.CHROME_PATH || 'chromium';
const log = (...a) => console.log(new Date().toISOString(), ...a);

const keyOf = l => String(E['YT_KEY_' + l.toUpperCase()] || (l === 'en' ? E.YT_STREAM_KEY : '') || '').trim();
const CH = ['en', 'te', 'hi'].map((lang, i) => ({ lang, key: keyOf(lang), disp: ':' + (99 + i), sink: 'sh_' + lang, sock: `/tmp/spd-${lang}.sock`, browser: null, ffmpeg: null, onAir: false }))
  .filter(c => OUT_DIR ? (!E.LANGS || E.LANGS.split(',').includes(c.lang)) : !!c.key);
if (!CH.length) { console.error('No stream key set: give YT_KEY_EN, YT_KEY_TE and/or YT_KEY_HI.'); process.exit(1); }

const kids = new Set();
function run(cmd, args, opts = {}) {
  const p = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts });
  kids.add(p); p.on('exit', () => kids.delete(p)); p.on('error', e => log(cmd, 'failed:', e.message)); return p;
}
function stopAll() { for (const p of kids) try { p.kill('SIGTERM'); } catch {} }
process.on('SIGTERM', () => { stopAll(); process.exit(0); });
process.on('SIGINT', () => { stopAll(); process.exit(0); });

async function liveNow() {
  try {
    const r = await fetch(APP + '/api/live', { signal: AbortSignal.timeout(30000) });   // the first call may wake a sleeping free server
    const d = await r.json();
    return (d.matches || []).filter(m => m && m.id && m.started && !m.ended);   // every provider's live cricket match
  } catch (e) { log('live list not reachable:', e.message); return null; }
}

// one sound server with a separate virtual speaker per language; per language its own screen and its own voice server
async function devices() {
  run('pulseaudio', ['--daemonize=no', '--exit-idle-time=-1', '--disallow-exit', '-n', '--load=module-native-protocol-unix',
    ...CH.map(c => `--load=module-null-sink sink_name=${c.sink} sink_properties=device.description=${c.sink}`)]);
  await sleep(2500);
  for (const c of CH) {
    run('Xvfb', [c.disp, '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
    spawn('speech-dispatcher', ['-d', '-c', 'unix_socket', '-S', c.sock, '-t', '0', '-P', `/tmp/spd-${c.lang}.pid`],
      { stdio: 'ignore', env: { ...E, PULSE_SINK: c.sink, SPEECHD_ADDRESS: 'unix_socket:' + c.sock } });
  }
  await sleep(1500);
}

function openBroadcast(c) {
  const url = `${APP}/virtual-live?id=auto&auto=1&lang=${c.lang}${VERT ? '&fmt=v' : ''}${DELAY ? '&delay=' + DELAY : ''}`;
  c.browser = run(CHROME, ['--kiosk', `--app=${url}`, `--window-size=${W},${H}`, '--window-position=0,0',
    '--autoplay-policy=no-user-gesture-required', '--enable-speech-dispatcher', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check', '--disable-infobars',
    '--hide-scrollbars', '--disable-translate', '--disable-features=Translate,MediaRouter', '--disable-session-crashed-bubble', '--noerrdialogs',
    '--no-sandbox', '--disable-dev-shm-usage', `--user-data-dir=/tmp/sh-autolive-${c.lang}`],
    { env: { ...E, DISPLAY: c.disp, PULSE_SINK: c.sink, SPEECHD_ADDRESS: 'unix_socket:' + c.sock }, stdio: 'ignore' });
  c.browser.on('exit', code => { log(c.lang, 'browser closed', code); c.browser = null; });
}
function closeBroadcast(c) { try { c.browser?.kill('SIGTERM'); } catch {} c.browser = null; }

function startEncoder(c) {
  const target = OUT_DIR ? `${OUT_DIR}/${c.lang}.flv` : `${RTMP}/${c.key}`;
  c.ffmpeg = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'warning',
    '-f', 'x11grab', '-video_size', `${W}x${H}`, '-framerate', String(FPS), '-draw_mouse', '0', '-i', c.disp + '.0',
    '-f', 'pulse', '-i', c.sink + '.monitor',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '5000k', '-g', String(FPS * 2), '-keyint_min', String(FPS * 2),
    '-af', 'acompressor=threshold=0.25:ratio=4:attack=5:release=200,alimiter=limit=0.89',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-f', 'flv', target]);
  c.ffmpeg.on('exit', code => { log(c.lang, 'encoder stopped', code); c.ffmpeg = null; });
}
function stopEncoder(c) { try { c.ffmpeg?.kill('SIGINT'); } catch {} c.ffmpeg = null; }

async function goLive() {
  log('match live: going on air in', CH.map(c => c.lang).join(', '));
  for (const c of CH) openBroadcast(c);
  await sleep(7000);
  for (const c of CH) { startEncoder(c); c.onAir = true; }
}
async function goOff() {
  log('no live match: going off air');
  for (const c of CH) stopEncoder(c);
  await sleep(1500);
  for (const c of CH) { closeBroadcast(c); c.onAir = false; }
}

await devices();
let quiet = 0;
for (;;) {
  const L = await liveNow(), onAir = CH.some(c => c.onAir);
  if (L && L.length) {
    quiet = 0;
    if (!onAir) await goLive();
    else for (const c of CH) {   // keep every language running: restart whatever dropped
      if (!c.browser) { log(c.lang, 'reopening the broadcast'); openBroadcast(c); }
      if (!c.ffmpeg) { log(c.lang, 'restarting the encoder'); startEncoder(c); }
    }
  } else if (L && onAir && ++quiet >= 3) await goOff();   // three empty checks in a row: the result board has been shown
  if (E.RUN_SECONDS && process.uptime() > +E.RUN_SECONDS) { await goOff(); stopAll(); process.exit(0); }
  await sleep(onAir ? Math.min(CHECK, 30000) : CHECK);
}
