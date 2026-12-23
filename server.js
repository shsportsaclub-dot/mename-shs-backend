import {createScorelineForwarder} from './scoreline-forwarder.mjs';
import { BODY_TAIL as SERVED_BODY_TAIL } from './served-html.mjs';
import {createJsonOutbox,createPostgresOutbox} from './scoreline-outbox.mjs';
import { reviewFeedUrl, reviewScoreFeed } from './scripts/review-live-feed.mjs';
import {lockFace, lookupFace, playerKey} from './public/vendor/sh-live-face-id.js';
import {externalCatalogue} from './external-watch.mjs';
import {createWatchGuide} from './watch-guide.mjs';
import {resolveLanguage, languageCatalog} from './media-studio/languages.mjs';
import {prepareMedia, publishDecision, normalizeLanguage} from './media-studio/media-engine.mjs';
import {runPipeline, generateImage, renderNewsPoster, publicJob, buildImagePrompt, buildMatchImagePrompt, seedFor, sniff} from './media-studio/news-pipeline.mjs';
import {storageFromEnv} from './media-studio/media-storage.mjs';
import {qaJob} from './media-studio/media-qa.mjs';
import {createMotionLibrary} from './motion-library.mjs';
import {findPlayerPhoto} from './media-studio/player-photo.mjs';
import * as P3D from './media-studio/player3d.mjs';
// Scoring Heroes backend: OTP SMS from "SH Sports" + magic login link + live cricket proxy.
// Run npm install, then npm start. Environment may come from Render or dotenv.
import './env.mjs';
import { createNeonQuery } from './neon-postgres.mjs';
import { createOciLauncher } from './oci-launcher.mjs';
import { createYtPlanner } from './yt-planner.mjs';
import { createMatchJournal } from './match-journal.mjs';
import * as YKP from './yorker-provider.mjs';
import { drawRank as streamRank, isMain as streamMain } from './stream-rank.mjs';
import { createSportmonks } from './sportmonks.mjs';
import { createFootball } from './sportmonks-football.mjs';
import { createHighlightly, SPORTS as HL_SPORTS } from './highlightly.mjs';
import { createLiveTennis } from './livetennis.mjs';
import { createEspn, ESPN_SPORTS } from './espnfeed.mjs';
const ESPN = createEspn();
import http from 'node:http';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
const path_ = path;
import net from 'node:net';
import { answersFrom, board as pollBoard, POLL_POINTS } from './poll-score.mjs';
import tls from 'node:tls';
import { createHistory, sameTeamName } from './history.mjs';
import { genVapid, sendPush } from './webpush.mjs';
import { snapshotOf, diffSnapshots } from './observer.mjs';
import { createRecent, buildBbb, buildFow, buildPartnerships, inningsTotals, RECENT_SOURCE } from './recent.mjs';
import { oddsOrWinningProbability } from './odds-probability.mjs';
import { createIds } from './ids.mjs';
import { createDurableIds } from './durable-ids.mjs';

const E = process.env;
const PORT = +E.PORT || 8080;
const APP_URL = (E.APP_URL || 'http://localhost:5500').replace(/\/$/, '');   // where the Scoring Heroes web app is hosted (HTTPS in production)
const ORIGINS = (E.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean); // empty = allow any origin (dev only)
const svcLast = { email: null, sms: null };
const SMS_PROVIDER = E.SMS_PROVIDER || 'console';           // console | msg91 | textbee
// Allow a 50-user OTP burst behind a shared network; per-number and gateway quotas still apply.
const SMS_TOTAL_BUDGET = Math.max(0, parseInt(E.SMS_TOTAL_BUDGET, 10) || 0);   // trial pack cap (0 = unlimited)
const SMS_OTP_IP_HOURLY_LIMIT = Number.isInteger(Number(E.SMS_OTP_IP_HOURLY_LIMIT)) && Number(E.SMS_OTP_IP_HOURLY_LIMIT) >= 50 && Number(E.SMS_OTP_IP_HOURLY_LIMIT) <= 1000 ? Number(E.SMS_OTP_IP_HOURLY_LIMIT) : 100;
const EMAIL_PROVIDER = E.EMAIL_PROVIDER || 'console';       // console | brevo | resend | smtp (Render free blocks SMTP ports; use brevo)
const EMAIL_FROM = E.EMAIL_FROM || E.SMTP_USER || 'SH Sports <no-reply@example.com>';
const COUNTRY = E.COUNTRY_CODE || '91';
const CRIC_KEY = E.CRIC_API_KEY || '';
const CRIC_BASE = E.CRIC_BASE || 'https://api.cricapi.com/v1';
const SM_TOKEN = E.SPORTMONKS_TOKEN || '';
let SM = SM_TOKEN ? createSportmonks({ token: SM_TOKEN, base: E.SPORTMONKS_BASE || undefined }) : null;
const HL_KEY = E.HIGHLIGHTLY_KEY || '';
const TN = E.LIVETENNIS_KEY ? createLiveTennis({ key: E.LIVETENNIS_KEY, base: E.LIVETENNIS_BASE || undefined }) : null;
let HL = HL_KEY ? createHighlightly({ key: HL_KEY, base: E.HIGHLIGHTLY_BASE || undefined }) : null;
const FB_TOKEN = E.FOOTBALL_TOKEN || '';
let FB = FB_TOKEN ? createFootball({ token: FB_TOKEN, base: E.FOOTBALL_BASE || undefined }) : null;
const LIVE_TTL = (+E.LIVE_CACHE_SECONDS || 60) * 1000;
const envKey = s => { if (String(s).includes('@')) return 'e:' + String(s).trim().toLowerCase().replace(/^e:/i, ''); const d = String(s).replace(/\D/g, ''); return d.length === 10 ? d : (d.startsWith('91') && d.length === 12 ? d.slice(2) : d); };
// Test mode: SMS_SCREEN_OTP=1 shows the code on the phone screen instead of sending an SMS. Anyone who knows a number can then sign in as it, so admin/scorer numbers are always excluded.
const SCREEN_OTP = E.SMS_SCREEN_OTP === '1';
// Owner-approved extra admins (applied on every start, in addition to ADMIN_PHONES)
const ADMINS = ((E.ADMIN_PHONES || '') + ',9897520402').split(',').map(envKey).filter(Boolean);
const SCORERS = (E.SCORER_PHONES || '').split(',').map(envKey).filter(Boolean);
const MO_NUMBER = E.MO_NUMBER || '';            // the SH Sports number users send the SMS to, e.g. +919XXXXXXXXX
const MO_KEYWORD = (E.MO_KEYWORD || 'SH').toUpperCase();
const WEBHOOK_SECRET = E.WEBHOOK_SECRET || '';
const WA_NUMBER = String(E.WA_NUMBER || '').replace(/\D/g, '');   // SH Sports WhatsApp number with country code, e.g. 919XXXXXXXXX
const WA_VERIFY_TOKEN = E.WA_VERIFY_TOKEN || '';                 // any secret word; paste the same in Meta webhook setup
const DATA_FILE = E.DATA_FILE || './data.json';
const SECRET = E.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!E.SESSION_SECRET) console.warn('SESSION_SECRET not set: sessions reset on every restart.');

const DATABASE_URL = E.DATABASE_URL || '';   // optional Neon/Postgres connection string: makes accounts and shared data survive restarts
let db = { users: {}, shared: {} };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch {}
const neon = createNeonQuery(DATABASE_URL);
let neonTimer = null, neonOk = false;
const saveDb = () => {
  let localSaved = false;
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(db)); localSaved = true; } catch {}
  if (!DATABASE_URL || !neonOk) return localSaved;
  clearTimeout(neonTimer);
  neonTimer = setTimeout(() => neon('insert into kv(k,v) values($1,$2) on conflict(k) do update set v=excluded.v', ['db', JSON.stringify(db)]).catch(e => console.error('db save failed', e.message)), 1500);
  return localSaved;
};
const OCI = createOciLauncher({ db: () => db, save: () => saveDb(), env: E });
setTimeout(() => OCI.start(), 60000);   // after the database has loaded
const legacyIds = createIds({ db: () => db, save: () => saveDb(), tz: E.ID_TZ || 'Asia/Kolkata' });
// Durable database mode holds new ID allocation until the coordinated registry seed exists.
const ID_MODE = E.SH_ID_REGISTRY_MODE || (DATABASE_URL ? 'durable' : 'legacy');
const holdId = () => { throw new Error('SH-ID maintenance: please retry shortly'); };
const IDS = ID_MODE === 'legacy' ? legacyIds : ID_MODE === 'durable'
  ? createDurableIds({ query: neon, tz: E.ID_TZ || 'Asia/Kolkata', lookupWhileUninitialized: legacyIds.lookup })
  : { allocPlayer: holdId, allocMatch: holdId, mapExternal: holdId, lookup: legacyIds.lookup };
if (!['legacy','hold','durable'].includes(ID_MODE)) console.error('Invalid SH_ID_REGISTRY_MODE; writes held');
// stadium backdrops for the virtual broadcast (free Pollinations picture by default; VL_BG_PROVIDER=auto uses the paid image key instead)
const VLBG = (() => {
  const base = 'ultra realistic wide-angle broadcast photograph of a huge packed international cricket stadium, oval green outfield with neat mowing stripes, light brown pitch with white creases in the centre, white boundary rope, two tiers of colourful crowd, big floodlight towers, giant video screens, shot from a high camera behind the bowler end, sharp, 8k, natural colours, no text, no letters, no logos, no watermark';
  const prompts = { day: base + ', bright sunny afternoon, blue sky with a few clouds, soft shadows', dusk: base + ', golden hour sunset, orange and purple sky, floodlights just switched on', night: base + ', night match under brilliant white floodlights, dark sky, glowing stands, light haze' };
  const dir = path.join(path.dirname(DATA_FILE), 'vl-bg'), mem = new Map(), busy = new Map();
  const seedOf = k => 7300 + ['day-h', 'day-v', 'dusk-h', 'dusk-v', 'night-h', 'night-v'].indexOf(k);
  async function make(k) {
    const [t, f] = k.split('-'), file = path.join(dir, k + '.img');
    try { const b = fs.readFileSync(file); return { mime: b[0] === 0xff ? 'image/jpeg' : b[0] === 0x89 ? 'image/png' : 'image/webp', bytes: b }; } catch {}
    const prov = E.VL_BG_PROVIDER || 'pollinations';
    const r = await generateImage({ prompt: prompts[t], seed: seedOf(k), provider: prov, hfToken: E.HF_TOKEN || '', openaiKey: E.OPENAI_API_KEY || '', openaiModel: E.OPENAI_IMAGE_MODEL || '', googleKey: E.GOOGLE_API_KEY || E.GEMINI_API_KEY || '', googleModel: E.GOOGLE_IMAGE_MODEL || '', googleBase: E.GOOGLE_API_BASE || '', width: f === 'h' ? 1280 : 720, height: f === 'h' ? 720 : 1280, timeoutMs: 90000 });
    if (!r || !r.ok || !r.bytes || r.bytes.length < 20000) return null;
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, r.bytes); } catch {}
    return { mime: r.mime || 'image/jpeg', bytes: r.bytes };
  }
  async function get(k) {
    const m = mem.get(k); if (m && m.bytes) return m; if (m && m.fail > Date.now()) return null;
    if (!busy.has(k)) busy.set(k, make(k).then(v => { mem.set(k, v || { fail: Date.now() + 10 * 60e3 }); return v; }).catch(() => { mem.set(k, { fail: Date.now() + 10 * 60e3 }); return null; }).finally(() => busy.delete(k)));
    return busy.get(k);
  }
  return { prompts, get };
})();
const YTL = (await import('./yt-live.mjs')).createYtLive({ db: () => db, save: () => saveDb() });
let ytSeenSaved = 0; const vlHealth = new Map();   // streamed broadcast pages: 3D on air or not (see /api/vl-health)   // the streamer checks in through /api/yt/token: lives are listed on YouTube only while it runs
// SUBSCRIBER THANKS: once a minute the channel's newest subscribers (YouTube shows only people whose subscriptions are public) are read;
// anyone new is thanked on air by name and picture. 1 quota unit a call. The first read after a start only remembers who is already there.
setInterval(async () => {
  try {
    if (db.ytPaused) return; const t = await YTL.accessToken(); if (!t) return;
    const r = await fetch('https://www.googleapis.com/youtube/v3/subscriptions?part=subscriberSnippet&myRecentSubscribers=true&maxResults=20', { headers: { authorization: 'Bearer ' + t }, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({})); if (!r.ok) return;
    const S = db.ytSubs ||= { seen: [], list: [] }, first = !S.seeded, now = Date.now();
    for (const it of (j.items || []).slice().reverse()) {
      const sn = it.subscriberSnippet || {}, id = String(sn.channelId || it.id || ''); if (!id || S.seen.includes(id)) continue;
      S.seen.push(id); if (first) continue;
      const th = sn.thumbnails || {}, pic = String((th.medium || th.default || th.high || {}).url || '');
      S.list.unshift({ id, name: String(sn.title || 'New subscriber').slice(0, 40), pic: /^https:\/\/[a-z0-9.-]*(ggpht|googleusercontent|ytimg)\.com\//i.test(pic) ? pic : '', t: now });
    }
    S.seeded = 1; S.seen = S.seen.slice(-2000); S.list = S.list.slice(0, 50); saveDb();
  } catch {}
}, 60e3);
// THUMBNAIL ASSETS: the official team logos and league logo kept in public/logos, and a photo of each side's best-known player
// (licensed Wikimedia photos via ppGet). Everything as PNG data URLs (the thumbnail renderer cannot read WebP).
const LOGO_IDX = (() => { try { return JSON.parse(fs.readFileSync(path.join(HERE_DIR(), 'public/logos/index.json'), 'utf8')).logos || []; } catch { return []; } })();
function HERE_DIR() { return path.dirname(new URL(import.meta.url).pathname); }
const tnorm = x => String(x || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').replace(/\b(women|womens|men|mens|w)\b/g, ' ').replace(/\s+/g, ' ').trim();
const STAR_NAMES = ['virat kohli','rohit sharma','shubman gill','jasprit bumrah','hardik pandya','suryakumar yadav','rishabh pant','ravindra jadeja','kl rahul','yashasvi jaiswal','abhishek sharma','shreyas iyer','sanju samson','mohammed siraj','kuldeep yadav','axar patel','smriti mandhana','harmanpreet kaur','jemimah rodrigues','shafali verma','richa ghosh','deepti sharma',
 'steve smith','pat cummins','mitchell starc','travis head','glenn maxwell','david warner','marnus labuschagne','josh hazlewood','adam zampa','mitchell marsh','cameron green','josh inglis','marcus stoinis','tim david','jake fraser-mcgurk','nathan lyon','usman khawaja','alex carey','matthew short','chris lynn','ashton agar','jhye richardson','ashton turner','sam konstas','beth mooney','ellyse perry','alyssa healy','meg lanning','ash gardner','annabel sutherland','phoebe litchfield','sophie molineux',
 'joe root','ben stokes','jos buttler','harry brook','jofra archer','mark wood','phil salt','liam livingstone','jonny bairstow','zak crawley','ben duckett','moeen ali','adil rashid','sam curran','jamie smith','nat sciver-brunt','heather knight','sophie ecclestone',
 'babar azam','mohammad rizwan','shaheen shah afridi','fakhar zaman','shadab khan','haris rauf','naseem shah','saim ayub','kane williamson','trent boult','rachin ravindra','devon conway','daryl mitchell','mitchell santner','glenn phillips','tim southee','kagiso rabada','quinton de kock','aiden markram','david miller','heinrich klaasen','anrich nortje','marco jansen','temba bavuma','rassie van der dussen','tristan stubbs',
 'rashid khan','mohammad nabi','rahmanullah gurbaz','fazalhaq farooqi','shakib al hasan','mushfiqur rahim','litton das','mustafizur rahman','wanindu hasaranga','kusal mendis','pathum nissanka','charith asalanka','nicholas pooran','andre russell','sunil narine','shimron hetmyer','shai hope','kieron pollard','jason holder','rovman powell','sikandar raza','paul stirling','lockie ferguson','faf du plessis','chris jordan','colin munro','james vince','lewis gregory','tom curran'];
async function pngOf(file, size) { try { const sharp = (await import('sharp')).default; const b = await sharp(file).resize(size, size, { fit: 'inside', withoutEnlargement: false }).png().toBuffer(); return 'data:image/png;base64,' + b.toString('base64'); } catch { return ''; } }
function logoFor(name) { const n = tnorm(name); if (!n) return null; const L = LOGO_IDX.find(l => (l.names || []).some(x => tnorm(x) === n)) || LOGO_IDX.find(l => { const f = tnorm(String(l.file).replace(/^\d+_[a-z0-9-]+_|\.(png|webp)$/g, '').replace(/-/g, ' ')); return f && f === n; }); return L ? path.join(HERE_DIR(), 'public/logos', L.file) : null; }
function leagueFor(m) {
  const x = tnorm((m.series || '') + ' ' + (m.teams || []).map(t => t.name).join(' ')), w = /\bwomen|wbbl\b/i.test((m.series || '') + ' ' + (m.teams || []).map(t => t.name).join(' '));
  const F = [[/big bash|\bbbl\b|scorchers|sixers|adelaide strikers|brisbane heat|hurricanes|renegades|melbourne stars|sydney thunder/, w ? 'league-wbbl.webp' : 'league-bbl.webp'], [/indian premier|\bipl\b|super kings|mumbai indians|royal challengers|knight riders|sunrisers hyderabad|rajasthan royals|delhi capitals|punjab kings|lucknow super|gujarat titans/, 'league-ipl.webp'], [/bangladesh premier|\bbpl\b/, 'league-bpl.webp'], [/\bilt20\b|international league t20|desert vipers|gulf giants|mi emirates|sharjah warriors|dubai capitals/, 'league-ilt20.webp']];
  for (const [r, f] of F) if (r.test(x)) return path.join(HERE_DIR(), 'public/logos', f); return null;
}
// Official logos we do not keep in public/logos (ICC, other leagues): the logo shown on that body's Wikipedia page, fetched once and kept on disk.
const WIKI_LOGO = { icc: 'International Cricket Council', psl: 'Pakistan Super League', sa20: 'SA20', cpl: 'Caribbean Premier League', mlc: 'Major League Cricket', hundred: 'The Hundred (cricket)', lpl: 'Lanka Premier League', smash: 'Super Smash (cricket)' };
const wikiLogoMem = new Map();
async function wikiLogo(k) {
  if (!WIKI_LOGO[k]) return ''; if (wikiLogoMem.has(k)) return wikiLogoMem.get(k);
  const f = path.join(path.dirname(DATA_FILE), 'wiki-logos', k + '.png');
  try { const b = fs.readFileSync(f); const v = 'data:image/png;base64,' + b.toString('base64'); wikiLogoMem.set(k, v); return v; } catch {}
  try {
    const UA = { 'user-agent': 'ScoringHeroes/1.1 (https://scoring-heroes-api.onrender.com; sports media app)' };
    const j = await (await fetch('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', titles: WIKI_LOGO[k], prop: 'pageimages', piprop: 'original', redirects: '1' }), { headers: UA, signal: AbortSignal.timeout(15000) })).json();
    const src = Object.values(j?.query?.pages || {})[0]?.original?.source; if (!src) return '';
    const raw = Buffer.from(await (await fetch(src, { headers: UA, signal: AbortSignal.timeout(20000) })).arrayBuffer());
    const sharp = (await import('sharp')).default, b = await sharp(raw, { density: 200 }).resize(400, 400, { fit: 'inside' }).png().toBuffer();
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); const v = 'data:image/png;base64,' + b.toString('base64'); wikiLogoMem.set(k, v); return v;
  } catch { return ''; }
}
function wikiKeyFor(m) {
  const x = tnorm((m.series || '') + ' ' + (m.teams || []).map(t => t.name).join(' '));
  if (/pakistan super|\bpsl\b|qalandars|zalmi|gladiators|multan sultans|islamabad united|karachi kings/.test(x)) return 'psl';
  if (/\bsa20\b|paarl royals|pretoria capitals|joburg super kings|mi cape town|eastern cape|durban/.test(x)) return 'sa20';
  if (/caribbean premier|\bcpl\b|tallawahs|amazon warriors|trinbago|barbados royals|saint lucia kings|st lucia kings|falcons|patriots/.test(x)) return 'cpl';
  if (/major league cricket|\bmlc\b|seattle orcas|texas super kings|washington freedom|unicorns|mi new york|los angeles knight/.test(x)) return 'mlc';
  if (/the hundred|birmingham phoenix|london spirit|manchester super giants|mi london|southern brave|sunrisers leeds|trent rockets|welsh fire|oval invincibles|northern superchargers/.test(x)) return 'hundred';
  if (/lanka premier|\blpl\b/.test(x)) return 'lpl';
  if (/super smash/.test(x)) return 'smash';
  return '';
}
const thumbStarCache = new Map();
async function thumbAssets(m) {
  const [a, b] = m.teams || [], out = { league: '', logos: ['', ''], stars: [null, null] };
  const lf = leagueFor(m); if (lf) out.league = await pngOf(lf, 360);
  const wk = !lf && wikiKeyFor(m); if (wk) out.league = await wikiLogo(wk);
  const intlNat = n => /^(india|australia|england|pakistan|south africa|new zealand|sri lanka|bangladesh|afghanistan|west indies|zimbabwe|ireland|netherlands|scotland|nepal|uae|united arab emirates|oman|usa|united states|namibia|canada)\b/i.test(String(n || '').trim());
  if (!out.league && (m.teams || []).length === 2 && m.teams.every(t => intlNat(t.name) && !/\b(a|xi|u19|emerging)\b/i.test(t.name))) { out.league = await wikiLogo('icc'); out.icc = !!out.league; }
  for (const [i, t] of [[0, a], [1, b]]) { const f = logoFor(t && t.name); if (f) out.logos[i] = await pngOf(f, 300); }
  let sq = thumbStarCache.get(m.id); if (!sq) { try { sq = await YKP.squad(m.id); } catch { sq = null; } if (sq) thumbStarCache.set(m.id, sq); if (thumbStarCache.size > 60) thumbStarCache.clear(); }
  for (const [i, t] of [[0, a], [1, b]]) {
    const team = (sq || []).find(s2 => tnorm(s2.teamName) === tnorm(t && t.name)) || (sq || [])[i]; if (!team) continue;
    const rank = p => { const k = STAR_NAMES.indexOf(String(p.name || '').toLowerCase().trim()); return k >= 0 ? k : /captain/i.test(p.role || '') && !/vice/i.test(p.role || '') ? 500 : 9999; };
    const cand = (team.players || []).filter(p => p.name && rank(p) < 9999).sort((x, y) => rank(x) - rank(y)).slice(0, 3);
    for (const p of cand) { try { const r = await ppGet(p.name); if (r && r.ok && r.bytes) { const sharp = (await import('sharp')).default; const b2 = await sharp(r.bytes).resize(420, 420, { fit: 'cover', position: 'attention' }).jpeg({ quality: 86 }).toBuffer(); out.stars[i] = { name: p.name, img: 'data:image/jpeg;base64,' + b2.toString('base64') }; break; } } catch {} }
  }
  return out;
}
const YTP = createYtPlanner({ db: () => db, save: () => saveDb(), env: E, accessToken: () => YTL.accessToken(), liveMatches: () => liveMatches(), background: k => VLBG.get(k), art: (() => {   // match-poster artwork (free Pollinations picture), kept on disk and in memory
    const dir = path.join(path.dirname(DATA_FILE), 'yt-art'), mem = new Map();
    return async (prompt, seed) => { const k = crypto.createHash('md5').update(prompt + '|' + seed).digest('hex').slice(0, 16), f = path.join(dir, k + '.img');
      if (mem.has(k)) return mem.get(k);
      try { const b = fs.readFileSync(f); const v = { mime: b[0] === 0x89 ? 'image/png' : 'image/jpeg', bytes: b }; mem.set(k, v); return v; } catch {}
      const r = await generateImage({ prompt, seed, provider: 'pollinations', width: 1280, height: 790, timeoutMs: 90000 }).catch(() => null);
      if (!r || !r.ok || !r.bytes || r.bytes.length < 20000 || !/^(\xff|\x89)/.test(r.bytes.slice(0, 1).toString('latin1'))) return null;
      try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, r.bytes); } catch {}
      const v = { mime: r.bytes[0] === 0x89 ? 'image/png' : 'image/jpeg', bytes: r.bytes }; mem.set(k, v); if (mem.size > 40) mem.delete(mem.keys().next().value); return v; };
  })(), base: 'https://scoring-heroes-api.onrender.com', assets: m => thumbAssets(m),
  streamerAlive: () => !db.ytPaused && (Date.now() - (db.ytSeen || 0) < 24 * 36e5 || !!OCI.status().created) });   // paused by the admin: no new lives listed
setTimeout(() => YTP.start(), 60000);
const YT_AFTER_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>After the match on YouTube</title>
<body style="font:15px system-ui;background:#0b1630;color:#fff;margin:0;padding:16px;max-width:680px;margin:auto">
<h2 style="margin:6px 0 4px">After the match on YouTube</h2>
<p style="opacity:.85;margin:0 0 12px">When this is on, the app's own match lives go out unlisted while the match is on (they still play inside the app), and when the match is over and YouTube has finished the recording, the recording becomes public on the channel by itself. One video per match, never twice. Recordings shorter than 10 minutes, matches with a paid viewing pass and matches you switch off here stay as they are.</p>
<div id="msg">Loading…</div>
<button id="go" style="display:none;margin:14px 0;padding:14px 18px;border:0;border-radius:10px;background:#1a73ff;color:#fff;font:700 16px system-ui;width:100%"></button>
<div style="display:flex;gap:8px"><input id="mid" placeholder="Match id to keep as it is" style="flex:1;padding:10px;border-radius:8px;border:0"><button id="off" style="padding:10px 14px;border:0;border-radius:8px;background:#444;color:#fff;font-weight:700">Keep this one</button></div>
<ol id="list" style="padding-left:22px;line-height:1.5"></ol>
<script>
const tok = (() => { try { return (JSON.parse(localStorage.getItem('sh.sess.v1') || 'null') || {}).tok || ''; } catch { return ''; } })();
const msg = document.getElementById('msg'), go = document.getElementById('go'), ol = document.getElementById('list');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let on = false;
async function call(body) {
  const r = await fetch('/api/yt/after-match', body ? { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: { Authorization: 'Bearer ' + tok } });
  const j = await r.json().catch(() => ({})); if (!j.ok) { msg.textContent = j.error || 'Could not read the setting right now.'; return; }
  on = j.on; msg.textContent = on ? 'On. Finished recordings become public after the match.' : 'Off. Lives keep the usual setting and nothing is changed after the match.';
  go.style.display = 'block'; go.textContent = on ? 'Turn off' : 'Turn on';
  ol.innerHTML = (j.items || []).map(x => '<li>Match ' + esc(x.id) + ': ' + esc(x.result) + (x.at ? ' (' + esc(x.at.slice(0, 16).replace('T', ' ')) + ' UTC)' : '') + '</li>').join('') + (j.off || []).map(x => '<li>Match ' + esc(x) + ': kept as it is (switched off)</li>').join('');
}
go.onclick = () => call({ on: !on });
document.getElementById('off').onclick = () => { const id = document.getElementById('mid').value.trim(); if (id) call({ id, off: true }); };
if (!tok) msg.textContent = 'Please sign in to Scoring Heroes as the admin on this same site, then open this page again.'; else call();
</script>`;
const YT_CLEANUP_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Old empty YouTube lives</title>
<body style="font:15px system-ui;background:#0b1630;color:#fff;margin:0;padding:16px;max-width:680px;margin:auto">
<h2 style="margin:6px 0 4px">Old empty YouTube lives</h2>
<p style="opacity:.8;margin:0 0 12px">Scheduled lives made by the app that never went on air (0 views). Lives that streamed are not in this list.</p>
<div id="msg">Loading…</div><button id="go" style="display:none;margin:14px 0;padding:14px 18px;border:0;border-radius:10px;background:#e8141b;color:#fff;font:700 16px system-ui;width:100%"></button>
<ol id="list" style="padding-left:22px;line-height:1.5"></ol>
<script>
const tok = (() => { try { return (JSON.parse(localStorage.getItem('sh.sess.v1') || 'null') || {}).tok || ''; } catch { return ''; } })();
const msg = document.getElementById('msg'), go = document.getElementById('go'), ol = document.getElementById('list');
let ids = [];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function load() {
  if (!tok) { msg.textContent = 'Please sign in to Scoring Heroes as the admin on this same site, then open this page again.'; return; }
  const r = await fetch('/api/yt/cleanup-old', { headers: { Authorization: 'Bearer ' + tok } }); const j = await r.json().catch(() => ({}));
  if (!j.ok) { msg.textContent = j.error || 'Could not read YouTube right now.'; return; }
  ids = j.lives.map(x => x.id);
  ol.innerHTML = j.lives.map(x => '<li>' + esc(x.title) + ' <span style="opacity:.6">' + esc((x.start || '').slice(0, 16).replace('T', ' ')) + ' UTC</span></li>').join('');
  msg.textContent = ids.length ? ids.length + ' empty lives found.' : 'No old empty lives left. Nothing to do.';
  go.style.display = ids.length ? 'block' : 'none'; go.textContent = 'Delete these ' + ids.length + ' lives from YouTube';
}
go.onclick = async () => {
  if (!confirm('Delete these ' + ids.length + ' empty lives from YouTube? This cannot be undone.')) return;
  go.disabled = true; go.textContent = 'Deleting…';
  const r = await fetch('/api/yt/cleanup-old', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ ids }) });
  const j = await r.json().catch(() => ({})); go.disabled = false;
  msg.textContent = j.ok ? ('Deleted ' + j.removed + '.' + (j.failed ? ' ' + j.failed + ' could not be deleted.' : '') + ' Left: ' + j.left + '.') : (j.error || 'Something went wrong.');
  if (j.ok) { const done = msg.textContent; await load(); msg.textContent = done + ' ' + msg.textContent; }
};
load();
</script>`;

// a streamer on a free host that sleeps when nobody visits (Hugging Face Space): visit it every 3 hours
setInterval(() => { if (db.ytWakeUrl) fetch(db.ytWakeUrl, { signal: AbortSignal.timeout(60000) }).catch(() => {}); }, 3 * 36e5);   // YouTube channel connection for the automatic match streams   // permanent Player / Match IDs
const userPid = async (phone, u) => { if (!u) return null; if (u.shPid) return u.shPid; try { const em = String(phone).startsWith('e:'); const r = await IDS.allocPlayer({ phone: em ? '' : phone, email: em ? String(phone).slice(2) : (u.email || ''), ref: 'u:' + phone, name: u.nick || u.name || '', verified: true }); u.shPid = r.public_player_id; saveDb(); return u.shPid; } catch (e) { console.error('player id', e.message); return null; } };
if (DATABASE_URL) {
  try {
    await neon('create table if not exists kv(k text primary key, v text not null)');
    const r = await neon('select v from kv where k=$1', ['db']);
    if (r.rows && r.rows[0]) db = JSON.parse(r.rows[0].v); else await neon('insert into kv(k,v) values($1,$2)', ['db', JSON.stringify(db)]);
    neonOk = true; console.log('Database connected: accounts and shared data are durable');
  } catch (e) { console.error('DATABASE_URL set but not usable, using the local file only:', e.message); }
}
const scorelineStore = neonOk
  ? createPostgresOutbox(createNeonQuery(DATABASE_URL, { timeoutMs: 2000 }))
  : (!DATABASE_URL && !E.RENDER && !E.RENDER_SERVICE_ID ? createJsonOutbox(DATA_FILE + '.scoreline-outbox.json') : null);
const scorelineForwarder = createScorelineForwarder({env:E,store:scorelineStore});
// Do not wait for the network delivery in the scorer. Limit the impact of a
// degraded outbox: the scorer's own save and response remain authoritative.
function queueScoreline(id,source,data,balls) {
  const persisted=scorelineForwarder.enqueue(id,source,data,balls);
  let timer;
  return Promise.race([persisted,new Promise(resolve=>{
    timer=setTimeout(()=>resolve(false),2500);
    timer.unref?.();
  })]).finally(()=>clearTimeout(timer));
}
db.users = db.users || {}; db.shared = db.shared || {};
db.providerKeys = db.providerKeys || {};
if (!SM && db.providerKeys.sportmonks) SM = createSportmonks({ token: db.providerKeys.sportmonks, base: E.SPORTMONKS_BASE || undefined });
if (!HL && db.providerKeys.highlightly) HL = createHighlightly({ key: db.providerKeys.highlightly, base: E.HIGHLIGHTLY_BASE || undefined });
if (!FB && db.providerKeys.football) FB = createFootball({ token: db.providerKeys.football, base: E.FOOTBALL_BASE || undefined });
// Server journal: a shared replay log; observations never become invented deliveries.
const JOURNAL_FILE=E.MATCH_JOURNAL_FILE||path.join(path.dirname(DATA_FILE),'match-journal.json');
let journalState={},journalTimer=null,journalRemote=Promise.resolve();
const journalStorage={databaseConnected:!!neonOk,localSavedAt:0,remoteSavedAt:0,error:''};
try{journalState=JSON.parse(fs.readFileSync(JOURNAL_FILE,'utf8'));journalStorage.localSavedAt=fs.statSync(JOURNAL_FILE).mtimeMs}catch{}
if(neonOk){try{const r=await neon('select v from kv where k=$1',['match-journal-v1']);if(r.rows?.[0])journalState=JSON.parse(r.rows[0].v)}catch{journalStorage.error='Could not restore database journal'}}
const journalArchivePending=new Map();
function shTeamCode(name,given){name=String(name||'').trim();const w=name.split(/\s+/),q=w.length>1?w[w.length-1].replace(/['\u2019]s$/i,''):'';const isQ=/^(A|B|C|XI|U-?\d{2}|Women|Emerging|Academy|Development|Juniors?|Select)$/i.test(q);let base=String(given||'').trim().toUpperCase();if(!base)base=(isQ?w.slice(0,-1).join(' '):name).replace(/[^A-Za-z ]/g,'').slice(0,3).toUpperCase();if(!isQ)return base;const tag=({women:'W',emerging:'EM',academy:'ACA',development:'DEV',junior:'JR',juniors:'JR',select:'SEL'})[q.toLowerCase()]||q.toUpperCase().replace('-','');return new RegExp('\\b'+tag+'$').test(base)?base:base+' '+tag}
function saveMatchJournal(state){
 for(const [id,match] of Object.entries(state.matches||{}))journalArchivePending.set(id,JSON.stringify({match,engine:state.engine?.[id]}));
 clearTimeout(journalTimer);journalTimer=setTimeout(()=>{const raw=JSON.stringify(state),rows=[...journalArchivePending];journalArchivePending.clear();
  try{fs.mkdirSync(JOURNAL_FILE+'.matches',{recursive:true});for(const [id,value]of rows){const file=path.join(JOURNAL_FILE+'.matches',id+'.json');fs.writeFileSync(file+'.tmp',value);fs.renameSync(file+'.tmp',file)}fs.writeFileSync(JOURNAL_FILE+'.tmp',raw);fs.renameSync(JOURNAL_FILE+'.tmp',JOURNAL_FILE);journalStorage.localSavedAt=Date.now();journalStorage.error=''}catch{journalStorage.error='Server file save failed'}
  if(neonOk)journalRemote=journalRemote.then(async()=>{for(const [id,value]of rows)await neon('insert into kv(k,v) values($1,$2) on conflict(k) do update set v=excluded.v',['match-journal:'+id,value]);await neon('insert into kv(k,v) values($1,$2) on conflict(k) do update set v=excluded.v',['match-journal-v1',raw]);journalStorage.remoteSavedAt=Date.now()}).catch(()=>{journalStorage.error='Database journal save failed; server file retained'})
 },500);journalTimer.unref()
}
async function restoreArchivedJournal(id){let row;try{row=JSON.parse(fs.readFileSync(path.join(JOURNAL_FILE+'.matches',id+'.json'),'utf8'))}catch{}if(!row&&neonOk){try{const r=await neon('select v from kv where k=$1',['match-journal:'+id]);if(r.rows?.[0])row=JSON.parse(r.rows[0].v)}catch{}}if(row)matchJournal.restore(row)}

const matchJournal=createMatchJournal({state:journalState,save:saveMatchJournal,load:id=>{try{return JSON.parse(fs.readFileSync(path.join(JOURNAL_FILE+'.matches',id+'.json'),'utf8'))}catch{return null}}});
const matchWatch=new Map(),matchWatchBusy=new Set();
async function pollMatchJournal(id){if(matchWatchBusy.has(id))return;if(!ppWarmAt.has(id)&&!ppJobs.has(id))ppWarm(id).catch(()=>{});const watch=matchWatch.get(id);if(!watch)return;matchWatchBusy.add(id);try{const n=Date.now(),j=matchJournal.view(id),eps=['match_scorecard'];if(!watch.infoAt||n-watch.infoAt>=60000){eps.push('match_info');watch.infoAt=n}if(!watch.squadAt||n-watch.squadAt>=300000){eps.push('match_squad');watch.squadAt=n}if(!watch.ballAt||n-watch.ballAt>=(j?.balls?.length?20000:60000)){eps.push('match_bbb');watch.ballAt=n}await Promise.allSettled(eps.map(ep=>routes['GET /api/cric']({}, {ep,id},'journal-monitor-'+id)))}finally{matchWatchBusy.delete(id)}}
setInterval(()=>{const now=Date.now();for(const [id,w]of matchWatch){if(w.until<now||matchJournal.view(id)?.ended){matchWatch.delete(id);continue}if(w.auto&&!(w.viewed&&now-w.viewed<90000)&&now-(w.autoAt||0)<44000)continue;w.autoAt=now;pollMatchJournal(id)}},20000).unref();
// Auto-record: every live match (and one about to start, for the toss) is journalled without anyone opening it, so the full history exists from the first ball
const AUTO_REC_MAX=Math.max(0,Math.min(25,parseInt(E.AUTO_RECORD_MAX,10)||12));
async function autoRecordTick(){try{if(!AUTO_REC_MAX)return;const d=await liveMatches(),ms=(d&&d.matches)||[],now=Date.now(),t0=m=>{const s=String(m.dateTimeGMT||m.time||''),x=Date.parse(s+(/Z|[+-]\d\d:?\d\d$/.test(s)?'':'Z'));return isFinite(x)?x:0};
 const cand=ms.filter(m=>m&&m.id&&!m.ended&&(m.started||(t0(m)&&t0(m)-now<40*60000&&t0(m)-now>-6*3600000))).sort((a,b)=>(b.started?1:0)-(a.started?1:0)||t0(a)-t0(b)).slice(0,AUTO_REC_MAX);
 for(const m of cand){const id=String(m.id);if(!/^(sm)?[0-9a-z-]{1,40}$/i.test(id))continue;const w=matchWatch.get(id)||{};w.until=Math.max(w.until||0,now+25*60000);if(!matchWatch.has(id)){w.auto=1;matchWatch.set(id,w)}}}catch(e){}}
setTimeout(autoRecordTick,15000).unref();setInterval(autoRecordTick,60000).unref();


const pending = new Map();   // phone -> {hash,salt,exp,tries,mode,profile,linkToken}
const links = new Map();     // linkToken -> {phone,exp}
const sends = new Map();     // key -> [timestamps]

const digits = s => String(s || '').replace(/\D/g, '').slice(-10);
const validPhone = p => /^[6-9]\d{9}$/.test(p);   // India only: used by the SMS-to-number (MO) flow
// International numbers: the account key is the 10-digit number for India (so existing accounts keep working) and country code + number elsewhere.
const validEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e) && e.length <= 100;
const pk = b => { const raw = String(b.phone || '').trim(); if (raw.includes('@')) { const em = raw.replace(/^e:/i, '').toLowerCase(); return { cc: '', nat: '', key: 'e:' + em, email: em, isEmail: true }; } const cc = String(b.cc || '').replace(/\D/g, '').slice(0, 4) || COUNTRY; let nat = String(b.phone || '').replace(/\D/g, '').replace(/^0+/, ''); if (cc === '91') nat = nat.slice(-10); else { if (nat.startsWith(cc) && nat.length > 10) nat = nat.slice(cc.length); nat = nat.slice(0, 14); } return { cc, nat, key: cc === '91' ? nat : cc + nat }; };
const validIntl = ({ cc, nat, isEmail, email }) => isEmail ? validEmail(email) : cc === '91' ? /^[6-9]\d{9}$/.test(nat) : (/^\d{6,14}$/.test(nat) && cc.length + nat.length <= 15);
const BADNUM = 'Enter a valid mobile number for the selected country';
const e164 = ({ cc, nat, isEmail }) => isEmail ? '' : '+' + cc + nat;   // canonical international form, kept private (never shown publicly)
// Countries where OTP SMS is actually delivered. SMS_REGIONS="91,1,44" lists calling codes; unset means every code with the console provider, and only the home country with MSG91.
const SMS_REGIONS = E.SMS_REGIONS ? E.SMS_REGIONS.split(',').map(x => x.replace(/\D/g, '')).filter(Boolean) : null;
const smsOk = cc => SMS_REGIONS ? SMS_REGIONS.includes(cc) : (['msg91', 'textbee'].includes(SMS_PROVIDER) ? cc === COUNTRY : true);
const hashCode = (code, salt) => crypto.createHash('sha256').update(salt + code).digest('hex');
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = phone => { const body = b64({ p: phone, e: Date.now() + 3650 * 864e5, i: Date.now() }); return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url'); };
function readSession(tok) {
  const [body, sig] = String(tok || '').split('.');
  if (!body || !sig) return null;
  const ok = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (!safeEq(sig, ok)) return null;
  try {
    const o = JSON.parse(Buffer.from(body, 'base64url').toString()); if (!(o.e > Date.now())) return null;
    const u = typeof db !== 'undefined' && db && db.users && db.users[o.p];
    if (u && (u.closed || (u.revokeBefore && (o.i || 0) < u.revokeBefore))) return null;   // closed account, or signed out of all devices
    return o.p;
  } catch { return null; }
}
function limited(key, max, windowMs) {
  const now = Date.now(), arr = (sends.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) { sends.set(key, arr); return true; }
  arr.push(now); sends.set(key, arr); return false;
}
function promote(u, key) {   // ADMIN_PHONES / SCORER_PHONES (numbers or emails) apply to existing accounts too, not only at sign-up
  const k = key || (u && u.phone); if (!u || !k) return u;
  if (ADMINS.includes(k)) u.role = 'admin'; else if (SCORERS.includes(k) && u.role !== 'admin') u.role = 'scorer';
  return u;
}
function roleFor(phone, kind) {
  if (ADMINS.includes(phone) || Object.keys(db.users).length === 0) return 'admin';   // the very first user becomes admin
  if (kind === 'Scorer' && SCORERS.includes(phone)) return 'scorer';
  if (db.invites && db.invites[phone] === 'scorer') return 'scorer';   // invited by an admin from the app before the account existed
  return 'viewer';                                                                    // everyone else; promote via ADMIN_PHONES / SCORER_PHONES
}
function cleanProfile(p) {
  p = p || {};
  const nick = String(p.nick || '').replace(/\s+/g, ' ').trim(), kind = ['Player', 'Fan', 'Scorer', 'Organiser'].includes(p.kind) ? p.kind : 'Fan';
  if (!/^[^<>\p{C}]{3,20}$/u.test(nick)) return { error: 'Nickname must be 3-20 characters (letters, numbers, spaces and symbols are fine; < and > are not allowed)' };
  let age = Math.round(+p.age), dob = '';
  if (p.dob != null && p.dob !== '') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(p.dob)), d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!d || isNaN(d) || d.getUTCDate() !== +m[3] || d > new Date()) return { error: 'Enter a valid date of birth' };
    const n = new Date(); age = n.getUTCFullYear() - d.getUTCFullYear();
    if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) age--;
    dob = m[0];
  }
  if (!(age >= 5 && age <= 90)) return { error: 'Enter a valid date of birth (age 5 to 90)' };
  const email = String(p.email || '').trim().slice(0, 100);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'That email does not look right. Fix it or leave it empty.' };   // optional
  return { profile: { nick, name: nick, email, age, dob, loc: String(p.loc || '').trim().slice(0, 60), kind } };
}
const pub = u => { promote(u); return pubRaw(u); };
const pubRaw = u => ({ nick: u.nick, name: u.nick, email: u.email, age: u.age, loc: u.loc, kind: u.kind, role: u.role, phone: u.phone, shPid: u.shPid || '' });

async function sendSms(phone, code, link, cc) {
  cc = String(cc || '').replace(/\D/g, '').slice(0, 4) || COUNTRY;
  if (SMS_PROVIDER === 'console') { console.log(`[SMS to ${phone}] code ${code}  link ${link}`); return; }
  if (SMS_PROVIDER === 'msg91') {
    // MSG91 Flow API. Template variables in your MSG91 template: ##otp## and ##link##
    const r = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { authkey: E.MSG91_AUTHKEY || '', 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ template_id: E.MSG91_TEMPLATE_ID, short_url: E.MSG91_SHORT_URL || '1', recipients: [{ mobiles: cc + phone, otp: code, link }] })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.type === 'error') throw new Error('MSG91 ' + JSON.stringify(j));
    return;
  }
  if (SMS_PROVIDER === 'textbee') {
    if (!E.TEXTBEE_API_KEY || !E.TEXTBEE_DEVICE_ID) {
      throw Object.assign(new Error('TextBee API key and device ID are required'), { statusCode: 503, publicMessage: 'SMS gateway is not configured yet' });
    }
    const body = {
      recipients: ['+' + cc + phone],
      message: 'Your Scoring Heroes OTP is ' + code + '. Valid for 5 minutes. Do not share this code. - SH Sports',
      deviceId: E.TEXTBEE_DEVICE_ID
    };
    if (E.TEXTBEE_SIM_SUBSCRIPTION_ID) {
      const sim = Number(E.TEXTBEE_SIM_SUBSCRIPTION_ID);
      if (!Number.isInteger(sim) || sim < 0) throw Object.assign(new Error('Invalid TextBee SIM setting'), { statusCode: 503, publicMessage: 'SMS gateway SIM configuration is invalid' });
      body.simSubscriptionId = sim;
    }
    let r;
    try {
      r = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', {
        method: 'POST',
        headers: { 'x-api-key': E.TEXTBEE_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000)
      });
    } catch {
      throw Object.assign(new Error('TextBee connection timed out or failed'), { statusCode: 502, publicMessage: 'SMS gateway did not confirm the request. Please try again later.' });
    }
    const j = await r.json().catch(() => null);
    if (r.status === 429) throw Object.assign(new Error('TextBee quota/rate limit reached'), { statusCode: 429, publicMessage: 'SMS gateway limit reached. Check the daily/monthly quota.' });
    if (!r.ok || j?.data?.success !== true || !j.data.smsBatchId) {
      throw Object.assign(new Error('TextBee rejected request: HTTP ' + r.status), { statusCode: 502, publicMessage: 'SMS gateway rejected the request. Check device connection and configuration.' });
    }
    return { deliveryStatus: 'queued', smsBatchId: j.data.smsBatchId, provider: 'textbee' };
  }
  throw new Error('Unknown SMS_PROVIDER');
}

async function complete(phone, p) {
  pending.delete(phone); links.delete(p.linkToken);
  let u = db.users[phone];
  if (!u && p.mode === 'reg' && p.profile) {
    u = db.users[phone] = { ...p.profile, phone, e164: p.e164, role: roleFor(phone, p.profile.kind), created: Date.now() };
    await userPid(phone, u);
    saveDb();
  }
  const session = sign(phone);
  return { ok: true, phone, profile: u ? pub(u) : null, session, token: session };
}

let live = { t: 0, data: null, ttl: LIVE_TTL, err: '' };
let sched = { t: 0, rows: [] };            // the "matches" (upcoming) list changes slowly, so fetch it rarely
const LIVE_FILE = path.join(path.dirname(E.DATA_FILE || './data.json'), 'live-cache.json');
try { const c = JSON.parse(fs.readFileSync(LIVE_FILE, 'utf8')); if (c && c.data) live = { t: 0, data: c.data, ttl: LIVE_TTL, err: '' }; } catch (e) {}
// The free cricket plan allows ~100 calls a day, so spread the remaining calls over the rest of the (UTC) day.
function liveTtl(info) {
  if ((+(info && info.hitsLimit) || 0) > 5000) return (+E.LIVE_CACHE_SECONDS || 15) * 1000;   // unlimited plan: refresh every 15 s unless LIVE_CACHE_SECONDS says otherwise   // generous plan: refresh every LIVE_CACHE_SECONDS (default 60 s)
  const lim = +(info && info.hitsLimit) || 100, used = +(info && info.hitsToday) || 0, left = Math.max(1, lim - used - 8);
  const now = new Date(), end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1), secs = (end - now) / 1000;
  return Math.min(60 * 60e3, Math.max(5 * 60e3, secs / left * 1000 * 1.15));
}
// Share in-flight refreshes between the background engine and HTTP viewers.
let liveRefreshPromise = null;
const YK = () => !!process.env.YORKER_API_KEY;   // Cricket Score API: used for the live list only while no CricketData key is set
const ykPhotos = new Map(); let ykPhotoBusy = 0; let p3dQueue = Promise.resolve();   // player 3D bodies are built one at a time
const P3D_DIR = path.join(path.dirname(DATA_FILE), 'p3d'), P3D_FILE = f => path.join(P3D_DIR, f);
let ykLiveC = { t: 0, data: null };
async function ykLive() {
  if (ykLiveC.data && Date.now() - ykLiveC.t < 20e3) return ykLiveC.data;
  const matches = await YKP.liveMatches();
  ykLiveC = { t: Date.now(), data: { ok: true, matches, info: {}, refreshEverySec: 20, updated: new Date().toISOString(), source: 'Cricket Score API' } };
  return ykLiveC.data;
}
async function liveMatches() {
  if (YK() && !CRIC_KEY) return ykLive();
  if (SM && !CRIC_KEY) return smLive();
  const base = await cdLive();
  return SM ? hybridLive(base) : base;
}
// Both providers together: CricketData gives every match and score; Sportmonks is used for the ball by ball of a match whenever it has deliveries for it.
const smBy = new Map(), smBbbC = new Map();   // CricketData match id -> Sportmonks fixture number; Sportmonks fixture number -> {t,n,b}
let hy = { t: 0, src: null, data: null };
const normT = s => String(s || '').toLowerCase().replace(/\b(womens?|w)\b/g, 'women').replace(/[^a-z]/g, '');
const pairKey = m => [m && m.teams && m.teams[0] && m.teams[0].name, m && m.teams && m.teams[1] && m.teams[1].name].map(normT).sort().join('|');
const dayOf = d => Date.parse(String(d || '').slice(0, 10) + 'T00:00:00Z');
const smHits = [];   // timestamps of Sportmonks ball-by-ball calls in the last hour, kept under the plan's hourly API limit
const SM_HOURLY = +E.SPORTMONKS_HOURLY_BUDGET || 700;
async function smBalls(num, ttl = 15e3) {
  const c = smBbbC.get(num);
  if (c && Date.now() - c.t < ttl) return c.b || [];
  const cut = Date.now() - 36e5; while (smHits.length && smHits[0] < cut) smHits.shift();
  if (smHits.length >= SM_HOURLY) return c ? c.b || [] : [];   // budget used up: keep what we have, call again later
  smHits.push(Date.now());
  try { const b = await SM.bbb(num); smBbbC.set(num, { t: Date.now(), n: b.length, b }); if (smBbbC.size > 300) smBbbC.clear(); return b; }
  catch { smBbbC.set(num, { t: Date.now(), n: 0, b: [] }); return []; }
}
async function hybridLive(base) {
  if (!base || !Array.isArray(base.matches)) return base;
  if (hy.data && hy.src === base && Date.now() - hy.t < 15e3) return hy.data;
  let sm = []; try { sm = ((await smLive()).matches) || []; } catch {}
  const idx = new Map(); sm.forEach(m => { const k = pairKey(m); if (!idx.has(k)) idx.set(k, []); idx.get(k).push(m); });
  // A fixture the main provider never lists (e.g. India's own matches) is added from the second provider automatically.
  const used = new Set(); const baseKeys = new Set(base.matches.map(m => pairKey(m)));
  const out = base.matches.map(m => {
    const c = (idx.get(pairKey(m)) || []).find(x => Math.abs(dayOf(x.date) - dayOf(m.date)) <= 864e5);
    if (!c) return m;
    smBy.set(m.id, String(c.id).replace(/^sm/, ''));
    return { ...m, smId: c.id };
  });
  for (const c of sm) { if (!c || !c.id || !(c.teams && c.teams.length >= 2) || c.ended && Date.now() - Date.parse(c.time || c.date || 0) > 3 * 864e5) continue; const k = pairKey(c); const near = base.matches.some(m => pairKey(m) === k && Math.abs(dayOf(m.date) - dayOf(c.date)) <= 864e5); if (!near && !used.has(c.id)) { used.add(c.id); out.push({ ...c, smId: c.id, extra: 'sportmonks' }); } }
  await Promise.all(out.filter(m => m.smId && m.started && !m.ended).slice(0, 12).map(async m => { const b = await smBalls(m.smId.slice(2), 90e3); if (b.length) { m.bbb = true; m.bbbSrc = 'sportmonks'; } }));
  hy = { t: Date.now(), src: base, data: { ...base, matches: out } };
  return hy.data;
}
async function cdLive() {
  if (liveRefreshPromise) return liveRefreshPromise;
  liveRefreshPromise = fetchLiveMatches();
  try { return await liveRefreshPromise; }
  finally { liveRefreshPromise = null; }
}
async function fetchLiveMatches() {
  if (!CRIC_KEY) throw Object.assign(new Error('CRIC_API_KEY is not set on the server'), { code: 503 });
  if (live.data && Date.now() - live.t < live.ttl) return live.data;
  try {
    const get = async ep => (await fetch(`${CRIC_BASE}/${ep}?apikey=${encodeURIComponent(CRIC_KEY)}&offset=0`)).json();
    const j = await get('currentMatches');
    if (j.status !== 'success') throw new Error(j.reason || 'Cricket API error');
    // Discover additional current-match pages; preserve primary results if
    // later pages fail. Page count is bounded to protect provider quotas.
    const currentRows = [...(Array.isArray(j.data) ? j.data : [])];
    const pages = Math.max(1, Math.min(4, Number(E.CRICKETDATA_SYNC_PAGES) || 2));
    const pageSize = 25;
    if (currentRows.length >= pageSize) {
      for (let page = 1; page < pages; page++) {
        try {
          const extra = await (await fetch(`${CRIC_BASE}/currentMatches?apikey=${encodeURIComponent(CRIC_KEY)}&offset=${page * pageSize}`, { signal: AbortSignal.timeout(10000) })).json();
          if (extra.status !== 'success' || !Array.isArray(extra.data) || !extra.data.length) break;
          const existing = new Set(currentRows.map(m => m && m.id));
          const unseen = extra.data.filter(m => m && m.id && !existing.has(m.id));
          if (!unseen.length) break;
          currentRows.push(...unseen);
          if (extra.data.length < pageSize) break;
        } catch (error) {
          console.warn('CricketData additional currentMatches page unavailable:', error.message);
          break;
        }
      }
    }
    if (Date.now() - sched.t > 3 * 3600e3) {
      try {
        // The schedule list is paged (25 per page). Reading only page 1 hid upcoming matches such as India fixtures, so read several pages.
        const sp = Math.max(1, Math.min(10, Number(E.CRICKETDATA_SCHEDULE_PAGES) || 6)), rows = [];
        for (let pg = 0; pg < sp; pg++) {
          const jx = await (await fetch(`${CRIC_BASE}/matches?apikey=${encodeURIComponent(CRIC_KEY)}&offset=${pg * 25}`, { signal: AbortSignal.timeout(10000) })).json();
          if (jx.status !== 'success' || !Array.isArray(jx.data) || !jx.data.length) { if (pg === 0) throw new Error(jx.reason || 'schedule unavailable'); break; }
          rows.push(...jx.data); if (jx.data.length < 25) break;
        }
        // The paged list can still miss big fixtures (India). Also read the fixture list of any current India series.
        try {
          const sj = await (await fetch(`${CRIC_BASE}/series?apikey=${encodeURIComponent(CRIC_KEY)}&offset=0&search=India`, { signal: AbortSignal.timeout(10000) })).json();
          const now = Date.now(), yr = new Date().getFullYear();
          const cand = (Array.isArray(sj.data) ? sj.data : []).filter(x => x && x.id && /india/i.test(x.name || '')).filter(x => { const e = Date.parse(String(x.endDate || x.enddate || '') + (/\d{4}/.test(String(x.endDate || x.enddate || '')) ? '' : ' ' + yr)); return !e || e > now - 2 * 864e5; }).slice(0, 4);
          for (const x of cand) {
            try {
              const si = await (await fetch(`${CRIC_BASE}/series_info?apikey=${encodeURIComponent(CRIC_KEY)}&id=${encodeURIComponent(x.id)}`, { signal: AbortSignal.timeout(10000) })).json();
              const ml = si && si.data && Array.isArray(si.data.matchList) ? si.data.matchList : [];
              rows.push(...ml.map(m => ({ ...m, series_id: m.series_id || x.id, seriesName: m.seriesName || x.name })));
            } catch (e2) {}
          }
        } catch (e1) {}
        sched = { t: Date.now(), rows };
      } catch (e) { sched.t = Date.now() - 2 * 3600e3; }
    }
    const seen = new Set(), rows = [...currentRows, ...sched.rows].filter(m => m && m.id && !seen.has(m.id) && seen.add(m.id));
    const matches = rows.map(m => ({
      id: m.id, name: m.name, type: m.matchType, seriesId: m.series_id || m.seriesId || '', seriesName: m.seriesName || m.series_name || '', status: liveStatusFix({ status: m.status, score: m.score, type: m.matchType, ended: m.matchEnded }).status, venue: m.venue, date: m.date, time: m.dateTimeGMT || '',
      started: !!m.matchStarted, ended: !!m.matchEnded,
      teams: (m.teamInfo && m.teamInfo.length ? m.teamInfo : (m.teams || []).map(n => ({ name: n, shortname: '' })))
        .map(t => ({ name: t.name, short: shTeamCode(t.name, t.shortname), img: t.img || '' })),
      score: (m.score || []).map(s => ({ inning: s.inning, r: s.r, w: s.w, o: s.o })),
      bbb: typeof m.bbbEnabled === 'boolean' ? m.bbbEnabled : undefined, fantasy: typeof m.fantasyEnabled === 'boolean' ? m.fantasyEnabled : undefined
    }));
    const info = { hitsToday: j.info && j.info.hitsToday, hitsLimit: j.info && j.info.hitsLimit };
    live = { t: Date.now(), ttl: liveTtl(j.info), err: '', data: { ok: true, matches, info, refreshEverySec: Math.round(liveTtl(j.info) / 1000), updated: new Date().toISOString() } };
    for(const m of matches)if(m.started&&!m.ended||matchJournal.view(m.id)){if(!matchJournal.view(m.id))await restoreArchivedJournal(m.id);matchJournal.record(m.id,'currentMatches',{...m,matchStarted:m.started,matchEnded:m.ended,matchType:m.type},{source:'CricketData current matches'})}
    try { fs.writeFileSync(LIVE_FILE, JSON.stringify({ data: live.data })); } catch (e) {}
    return live.data;
  } catch (e) {
    live.t = Date.now(); live.ttl = 30 * 60e3; live.err = e.message;   // provider refused (usually the daily limit): back off 30 min
    if (live.data) return { ...live.data, stale: true, note: e.message };
    throw e;
  }
}

let smLiveC = { t: 0, data: null };
async function smLive() {
  if (smLiveC.data && Date.now() - smLiveC.t < 60e3) return smLiveC.data;
  try {
    const matches = await SM.liveMatches();
    smLiveC = { t: Date.now(), data: { ok: true, matches, info: {}, refreshEverySec: 60, updated: new Date().toISOString() } };
    return smLiveC.data;
  } catch (e) { if (smLiveC.data) return { ...smLiveC.data, stale: true, note: e.message }; throw e; }
}
// Automatic discovery continues without visitors or daily GitHub pushes.
// The provider TTL (including low-quota backoff) remains authoritative.
if (E.LIVE_AUTO_SYNC !== '0') {
  const tick = () => {
    if (!CRIC_KEY && !SM) return;
    if (liveRefreshPromise) return;
    const age = Date.now() - live.t;
    const due = SM ? 60000 : Math.max(1000, live.ttl || LIVE_TTL);
    if (live.t && age < due) return;
    liveMatches().catch(error => console.warn('Automatic live discovery:', error.message));
  };
  setTimeout(tick, 2000).unref();
  setInterval(tick, 1000).unref();
}
const routes = {
  'POST /api/otp/send': async (req, body, ip) => {
    const P = pk(body), phone = P.key;
    if (!validIntl(P)) return [400, { ok: false, error: BADNUM }];
    if (!smsOk(P.cc)) return [200, { ok: false, unsupported: true, error: 'SMS codes are not available for +' + P.cc + ' yet. Please use the PIN option instead.' }];
    const mode = body.mode === 'reg' ? 'reg' : body.mode === 'login' ? 'login' : 'plain', existing = db.users[phone];
    if (mode === 'reg' && existing) return [200, { ok: true, exists: true }];
    if (mode === 'login' && !existing) return [200, { ok: false, noAccount: true, error: phone.startsWith('e:') ? 'No account for this email. Please register.' : 'No account for this number. Please register.' }];
    let profile = null;
    if (mode === 'reg') {
      const c = cleanProfile(body.profile);
      if (c.error) return [400, { ok: false, error: c.error }];
      if (Object.values(db.users).some(u => u.nick.toLowerCase() === c.profile.nick.toLowerCase())) return [400, { ok: false, error: 'That nickname is taken' }];
      profile = c.profile;
    }
    if (limited('p:' + phone + ':30s', 1, 30e3)) return [429, { ok: false, error: 'Please wait 30 seconds before asking for another code' }];
    if (limited('p:' + phone, 5, 36e5) || limited('ip:' + ip, SMS_OTP_IP_HOURLY_LIMIT, 36e5)) return [429, { ok: false, error: 'Too many requests. Try again later.' }];
    const code = String(crypto.randomInt(100000, 1000000)), salt = crypto.randomBytes(8).toString('hex'), linkToken = crypto.randomBytes(16).toString('hex');
    pending.set(phone, { e164: e164(P), hash: hashCode(code, salt), salt, exp: Date.now() + 5 * 60e3, tries: 0, mode, profile, linkToken });
    links.set(linkToken, { phone, exp: Date.now() + 10 * 60e3 });
    if (SMS_PROVIDER !== 'console' && SMS_TOTAL_BUDGET && (db.smsSent || 0) >= SMS_TOTAL_BUDGET) {
      pending.delete(phone); links.delete(linkToken);
      return [429, { ok: false, error: 'SMS trial quota is finished. Please use email to sign in.' }];
    }
    const onScreen = SMS_PROVIDER === 'console' || (SCREEN_OTP && !ADMINS.includes(phone) && !SCORERS.includes(phone) && !['admin', 'scorer'].includes(db.users[phone]?.role) && Object.keys(db.users).length > 0);
    if (SCREEN_OTP && SMS_PROVIDER !== 'console' && onScreen) return [200, { ok: true, exists: false, screenOtp: true, devCode: code, devOtp: code }];
    let transport;
    try { transport = await sendSms(P.nat, code, `${APP_URL}/#v=${linkToken}`, P.cc); svcLast.sms = SMS_PROVIDER === 'console' ? { ok: false, at: Date.now(), err: 'console mode: the code was only printed in the server log, no SMS was sent' } : { ok: true, at: Date.now() }; }
    catch (e) {
      svcLast.sms = { ok: false, at: Date.now(), err: String(e.message).slice(0, 300) };
      if (pending.get(phone)?.salt === salt) pending.delete(phone);
      links.delete(linkToken);
      console.error(e.message);
      return [e.statusCode || 502, { ok: false, error: e.publicMessage || 'SMS provider error' }];
    }
    if (SMS_PROVIDER !== 'console') { db.smsSent = (db.smsSent || 0) + 1; saveDb(); }
    return [200, { ok: true, exists: false, ...(transport || {}), ...(SMS_PROVIDER === 'console' ? { devCode: code, devOtp: code } : {}) }];
  },
  'POST /api/otp/verify': async (req, body) => {
    const phone = pk(body).key, p = pending.get(phone);
    if (!p || p.exp < Date.now()) return [400, { ok: false, error: 'Code expired. Please request a new one.' }];
    if (p.tries >= 5) { pending.delete(phone); return [429, { ok: false, error: 'Too many wrong attempts. Request a new code.' }]; }
    p.tries++;
    if (!safeEq(hashCode(String(body.code || body.otp || ''), p.salt), p.hash)) return [400, { ok: false, error: 'Wrong code, try again' }];
    return [200, await complete(phone, p)];
  },
  'POST /api/otp/link': async (req, body) => {
    const l = links.get(String(body.token || ''));
    if (!l || l.exp < Date.now()) return [400, { ok: false, error: 'This link has expired. Please request a new code.' }];
    const p = pending.get(l.phone);
    if (!p) return [400, { ok: false, error: 'This link was already used.' }];
    return [200, { ...await complete(l.phone, p), phone: l.phone }];
  },
  'GET /api/me': async (req) => {
    const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, ''));
    const u = phone && db.users[phone];
    if (u) promote(u, phone);
    return u ? [200, { ok: true, profile: pub(u) }] : [401, { ok: false, error: 'Not signed in' }];
  },
  'GET /api/live': async () => {
    try {
      const d = await liveMatches();
      // the list and the match page must show the same score: a match someone is watching has a fresher scorecard in the journal than the cached list
      if (d && Array.isArray(d.matches)) {
        d.matches = d.matches.map(m => {
          if (!m || !m.started || m.ended || !matchWatch.has(m.id)) return m;
          try { const v = matchJournal.view(m.id), sc = v && Array.isArray(v.score) ? v.score : null; if (sc && sc.length) return { ...m, score: sc.map(x => ({ inning: x.inning, r: x.r, w: x.w, o: x.o })) }; } catch (e) {}
          return m;
        });
        // drawRank / main: how big a draw the match is (Big Bash, ILT20, India... first). The YouTube streamer uses it to pick matches.
        d.matches = d.matches.map(m => m && typeof m === 'object' ? { ...m, drawRank: streamRank(m), main: streamMain(m) } : m);
      }
      return [200, d];
    }
    catch (e) { return [e.code || 502, { ok: false, error: e.message }]; }
  },
  'GET /health': async () => [200, { ok: true, idRegistryMode: ID_MODE, database: { configured: !!DATABASE_URL, connected: neonOk }, version: String(E.RENDER_GIT_COMMIT || '').slice(0, 7) || 'local', commit: E.RENDER_GIT_COMMIT || null, appSha256: crypto.createHash('sha256').update(fs.readFileSync(new URL('./app-index.html', import.meta.url))).digest('hex') }]
};

// ---- Match scorecard / player profile proxy (key stays on the server) ----
const cricCache = new Map();
// ---- Open-data fill: when the live provider does not send officials, player of the match or the eleven for a FINISHED match, take them from Cricsheet (open data, ODC-By) and say so. Never guessed: only a single exact match of both teams and the date is used. ----
const csDay = d => String(d.dateTimeGMT || d.date || '').slice(0, 10);
const recentOf = d => (d && d.matchEnded && (d.teams || []).length >= 2) ? recent.find(d.teams[0], d.teams[1], csDay(d)) : null;
const histRow = d => {
  if (!d || !d.matchEnded) return null; const t = d.teams || [];
  const rr = recentOf(d); if (rr) return recent.facts(rr);
  return history.status().ready ? history.matchFacts(t[0], t[1], csDay(d)) : null;
};
function enrichInfo(d) {
  const r = histRow(d); if (!r) return d; const o = r.of || {}, out = { ...d }; let used = false;
  if (!out.umpires && o.u) { out.umpires = o.u; used = true; }
  if (!out.thirdUmpire && o.tv) { out.thirdUmpire = o.tv.join(', '); used = true; }
  if (!out.referee && o.rf) { out.referee = o.rf.join(', '); used = true; }
  if (!out.tossWinner && r.toss && r.toss.w) { out.tossWinner = (d.teams || []).find(t => sameTeamName(t, r.toss.w)) || r.toss.w; if (r.toss.d) out.tossChoice = r.toss.d; used = true; }
  if (!out.playerOfTheMatch && r.pom && r.pom.length) { out.playerOfTheMatch = r.pom; used = true; }
  if (used) out.factSrc = 'Cricsheet (open data, ODC-By)';
  return out;
}
const nameKey = n => { const p = String(n || '').replace(/[().]/g, ' ').trim().split(/\s+/).filter(Boolean); return p.length ? p[0][0].toLowerCase() + '|' + p[p.length - 1].toLowerCase() : ''; };
function enrichSquad(sq, info) {
  const r = histRow(info); if (!r || !r.xi || !Array.isArray(sq)) return sq;
  return sq.map(t => {
    const key = Object.keys(r.xi).find(k => sameTeamName(k, t.teamName)); if (!key || !Array.isArray(t.players)) return t;
    const xi = r.xi[key].map(nameKey), hit = new Array(t.players.length).fill(false), used = new Set();
    t.players.forEach((p, i) => { const k = nameKey(p.name), c = xi.filter(x => x === k).length; if (k && c === 1 && !used.has(k) && t.players.filter(q => nameKey(q.name) === k).length === 1) { hit[i] = true; used.add(k); } });
    if (hit.filter(Boolean).length < Math.max(9, Math.ceil(xi.length * 0.8))) return t;   // not reliable enough: show the squad only
    return { ...t, players: t.players.map((p, i) => hit[i] ? { ...p, playing: true } : p), xiSrc: 'Cricsheet (open data, ODC-By)' };
  });
}
// ---- Live tracker: while people are looking at a running match, the server checks its scorecard every TRACK_SECONDS and keeps what the figures prove (see observer.mjs). Everyone sees the same saved record, not only the people who had the page open. ----
db.track = db.track || {};
const viewed = new Map();   // match id -> { t: last viewed, next: do not check before }
const TRACK_SECONDS = Math.max(+E.TRACK_MIN_SECONDS || 15, +E.TRACK_SECONDS || 15), TRACK_MAX = Math.max(1, +E.TRACK_MAX_MATCHES || 6), TRACK_DAILY = Math.max(0, E.TRACK_DAILY_CALLS == null || E.TRACK_DAILY_CALLS === '' ? 1000000 : +E.TRACK_DAILY_CALLS);
const trackStat = { per: {}, last: 0, day: '', calls: 0, paused: 0, note: 'waiting for a viewer on a live match' };
async function cricFresh(ep, id, maxAge) {   // same cache the match page uses; returns [result, realProviderCall]
  const k = ep + id, h = cricCache.get(k); if (h && Date.now() - h.t < maxAge) return [h.d, false];
  const r = await fetch(`${CRIC_BASE}/${ep}?apikey=${encodeURIComponent(CRIC_KEY)}&id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(10000) }), j = await r.json();
  if (j.status !== 'success') return [{ ok: false, error: j.reason || 'Cricket API error' }, true];
  let data = j.data; if (ep === 'match_scorecard') { try { data = await enrichScorecard(data, id); } catch {} }
  matchJournal.record(id,ep,data,{source:'CricketData tracker check'});const d = { ok: true, data }; cricCache.set(k, { t: Date.now(), d }); return [d, true];
}
const bbbFlag = id => { const m = live.data && Array.isArray(live.data.matches) && live.data.matches.find(x => x.id === id); return m && typeof m.bbb === 'boolean' ? m.bbb : null; };
const bbbWhy = id => bbbFlag(id) === false ? 'CricketData lists this match with ball-by-ball switched off (bbbEnabled=false), so the provider sends no deliveries for it. ' : '';
let trackBusy = false; const trackDone = new Set();
async function trackTick() {
  if (trackBusy || !CRIC_KEY) return; trackBusy = true;
  try {
    const now = Date.now(), day = istDate(); if (trackStat.day !== day) { trackStat.day = day; trackStat.calls = 0; }
    if (now < trackStat.paused) { trackStat.note = 'paused: provider limit reached'; return; }
    const ids = [...viewed].filter(([, v]) => now - v.t < 10 * 60e3 && now >= v.next).sort((a, b) => b[1].t - a[1].t).slice(0, TRACK_MAX).map(x => x[0]);
    // Live matches are followed even when nobody has the page open, so the record already exists when someone arrives.
    const AUTO = E.TRACK_AUTO_MATCHES == null || E.TRACK_AUTO_MATCHES === '' ? 6 : +E.TRACK_AUTO_MATCHES;
    if (AUTO > 0) { try { await liveMatches(); } catch { /* provider refused: keep what we have */ } }
    if (AUTO > 0 && live.data && Array.isArray(live.data.matches)) for (const m of live.data.matches.filter(m => m.started && !m.ended && !trackDone.has(m.id) && !ids.includes(m.id)).slice(0, AUTO)) { const w = viewed.get(m.id); if (!w || now >= w.next) ids.push(m.id); }
    for (const id of ids) {
      if (/^sm/i.test(id)) continue;   // Sportmonks matches have their own ball by ball
      let v = viewed.get(id); if (!v) { v = { t: 0, next: 0 }; viewed.set(id, v); }
      if (trackStat.calls >= TRACK_DAILY) { trackStat.note = `daily check budget used (${TRACK_DAILY}); set TRACK_DAILY_CALLS for more`; break; }
      let res, real; try { [res, real] = await cricFresh('match_scorecard', id, TRACK_SECONDS * 1000 - 3000); } catch { continue; }
      if (real) trackStat.calls++; trackStat.last = now;
      if (!res.ok) { if (/hit|limit|quota|exceed/i.test(res.error || '')) trackStat.paused = now + 30 * 60e3; trackStat.note = 'provider: ' + res.error; trackStat.per[id] = 'provider: ' + res.error; if (/not found/i.test(res.error || '')) { v.next = now + 15 * 60e3; trackDone.add(id); } continue; }
      const d = res.data, snap = snapshotOf(d);
      if (!snap) { v.next = now + 5 * 60e3; continue; }
      const T = db.track[id] || (db.track[id] = { first: now, t: now, rows: [], notes: [], prev: null });
      let df = diffSnapshots(T.prev, snap);
      // a score that goes backwards is often one stale provider reply: keep the higher score until the lower one is seen twice in a row
      if (df.correction) { const sig = snap.r + '/' + snap.w + '@' + snap.balls; if (T.backSig !== sig) { T.backSig = sig; T.t = now; continue; } }
      T.backSig = null;
      if (df.rows.length) { T.rows.push(...df.rows.map(r => ({ ...r, at: now }))); if (T.rows.length > 3000) T.rows.splice(0, T.rows.length - 3000); }
      if (df.note) { T.notes.push({ at: now, inning: snap.idx + 1, text: df.note.text, ...(df.note.bowl && df.note.bowl.length ? { bowl: df.note.bowl } : {}) }); if (T.notes.length > 300) T.notes.splice(0, T.notes.length - 300); }
      T.prev = snap; T.t = now;
      if (d && d.matchEnded) { viewed.delete(id); trackDone.add(id); }
      for (const k of Object.keys(db.track).sort((a, b) => db.track[b].t - db.track[a].t).slice(10)) delete db.track[k];   // keep the last 10 matches
      if (df.rows.length || df.note) saveDb();
      trackStat.note = 'tracking ' + ids.length + ' match(es)'; trackStat.per[id] = 'tracking this match, last check ok';
    }
  } catch (e) { trackStat.note = 'error: ' + String(e.message).slice(0, 120); }
  finally { trackBusy = false; }
}
if (E.TRACKER !== '0') setInterval(trackTick, TRACK_SECONDS * 1000);
const trackerBbb = id => { const T = db.track[id]; return T && (T.rows.length || T.notes.length) ? { ok: true, data: { bbb: T.rows, notes: T.notes.slice(-80), source: 'Scoring Heroes live tracker', tracked: true } } : null; };
async function enrichScorecard(sc, id) {
  if (!sc || !Array.isArray(sc.scorecard) || !sc.scorecard.length) return sc;
  const info = Array.isArray(sc.teams) && sc.teams.length >= 2 ? sc : await infoOf(id).catch(() => null), teams = (info && info.teams) || []; if (teams.length < 2) return sc;
  // the provider sometimes names an innings "Team A,Team B" or in lower case: give each innings its real batting team (never guessed when two teams fit)
  const res = sc.scorecard.map(inn => { const parts = String(inn.inning || '').replace(/\s+Inning.*$/i, '').split(','); const m = teams.filter(t => parts.some(p => sameTeamName(p, t))); return m.length === 1 ? m[0] : null; });
  const pend = res.map((t, i) => t ? -1 : i).filter(i => i >= 0), free = teams.filter(t => !res.includes(t));
  if (pend.length === 1 && free.length === 1) res[pend[0]] = free[0];
  const rr = recentOf(info), cs = rr ? { fow: buildFow(rr.raw), par: buildPartnerships(rr.raw), tot: inningsTotals(rr.raw) } : null, seen = {}, seenCs = {};
  let credit = false;
  const out = sc.scorecard.map((inn, i) => {
    const t = res[i], o = { ...inn }; if (!t) return o;
    seen[t] = (seen[t] || 0) + 1; o.inning = t + ' Inning ' + seen[t];
    if (cs) {
      const idx = cs.tot.map((x, j) => ({ x, j })).filter(z => !z.x.super_over && sameTeamName(z.x.team, t)).map(z => z.j)[(seenCs[t] = (seenCs[t] || 0) + 1) - 1];
      const pr = inn.totals && inn.totals.R != null ? +inn.totals.R : null;
      if (idx != null && (pr == null || pr === cs.tot[idx].r)) {   // only when the totals agree with the provider
        if (!o.fow && cs.fow[idx].fow.length) { o.fow = cs.fow[idx].fow; credit = true; }
        if (!o.partnerships && cs.par[idx].partnerships.length) { o.partnerships = cs.par[idx].partnerships; credit = true; }
      }
    }
    return o;
  });
  return { ...sc, scorecard: out, ...(credit ? { factSrc: RECENT_SOURCE } : {}) };
}
async function infoOf(id) {
  const h = cricCache.get('match_info' + id); if (h && h.d && h.d.data) return h.d.data;
  const r = await fetch(`${CRIC_BASE}/match_info?apikey=${encodeURIComponent(CRIC_KEY)}&id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(4000) }), j = await r.json();
  return j.status === 'success' ? j.data : null;
}
// Scoreboard display adapter: only accepts provider-supplied odds or independently computed probabilities.
// Missing data remains unavailable; never invent a market price or a win percentage.
// Universal rule for every sport: provider odds > valid win probability > blank.
// Namespaced keys prevent two sports with the same fixture ID from colliding.
// Match data captured from player-supplied screenshots: every JSON in imports/match-data is served automatically, so adding a file and pushing is enough.
// ---- player photo agent: as soon as a match is opened (or the server starts watching it) every squad player's photo is fetched
//      ahead of time, so close-up cards already have the picture when that player comes on. Only licensed photos (see player-photo.mjs);
//      players whose provider record already carries an image are skipped. Kept on disk + db so a restart does not start over.
const ppDisk = n => path.join(NEWS_IMG_DIR, 'pf-' + crypto.createHash('sha1').update(faceKey(n)).digest('hex').slice(0, 16) + '.bin');
async function ppGet(name) {
  const k = String(name || '').toLowerCase(), fk = faceKey(name); let rec = ykPhotos.get(k);
  if (rec && Date.now() - rec.t < (rec.ok ? 30 * 864e5 : rec.transient ? 36e5 : 3 * 864e5)) return rec;   // a network failure is retried after an hour, a real "no photo" after 3 days
  const meta = (db.ppAgent || {})[fk];
  if (meta && meta.ok) { try { rec = { t: Date.now(), ok: true, mime: meta.mime, bytes: fs.readFileSync(ppDisk(name)) }; ykPhotos.set(k, rec); return rec; } catch {} }
  if (meta && !meta.ok && Date.now() - meta.at < (meta.transient || !('reason' in meta) ? 36e5 : 3 * 864e5)) { rec = { t: Date.now(), ok: false, transient: meta.transient }; ykPhotos.set(k, rec); return rec; }
  while (ykPhotoBusy >= 2) await new Promise(z => setTimeout(z, 250));
  ykPhotoBusy++; try { const r = await findPlayerPhoto(name); rec = { t: Date.now(), ...r }; } catch { rec = { t: Date.now(), ok: false }; } finally { ykPhotoBusy--; }
  ykPhotos.set(k, rec); if (ykPhotos.size > 3000) ykPhotos.clear();
  db.ppAgent ||= {}; db.ppAgent[fk] = rec.ok ? { ok: true, mime: rec.mime, credit: rec.credit, license: rec.license, artist: rec.artist || '', licenseUrl: rec.licenseUrl || '', file: rec.file || '', page: rec.page, at: Date.now() } : { ok: false, at: Date.now(), reason: String(rec.reason || '').slice(0, 80), ...(rec.transient ? { transient: true } : {}) };
  if (rec.ok) { try { fs.mkdirSync(NEWS_IMG_DIR, { recursive: true }); fs.writeFileSync(ppDisk(name), rec.bytes); } catch {} }
  saveDb(); return rec;
}
const ppWarmAt = new Map(), ppJobs = new Map();
function ppSquadNames(data) {   // every squad player (name + whether the provider already has an image for him)
  const out = new Map(), bad = /icon512|placeholder|default|no[-_]?image|\/avatars?\/|silhouette|\.svg(\?|$)/i;   // generic avatar/silhouette images are not photos
  const walk = (v, inPlayers) => { if (Array.isArray(v)) { for (const x of v) walk(x, inPlayers); return; } if (!v || typeof v !== 'object') return;
    if (inPlayers && typeof v.name === 'string' && v.name.trim()) { const img = String(v.playerImg || v.img || v.image || ''); const n = v.name.trim(); if (!out.has(n)) out.set(n, !!img && !bad.test(img)); }
    for (const [kk, x] of Object.entries(v)) if (x && typeof x === 'object') walk(x, inPlayers || /players|squad|playing/i.test(kk)); };
  walk(data, false); return out;
}
async function ppWarm(id) {
  id = String(id || ''); if (!/^(sm)?[0-9a-z-]{1,40}$/i.test(id)) return { ok: false, error: 'Bad match id' };
  if (ppJobs.has(id)) return ppJobs.get(id).status;
  const last = ppWarmAt.get(id); if (last && Date.now() - last.t < (last.status.players ? 6 * 36e5 : 5 * 6e4)) return last.status;   // an empty squad (provider not ready yet) is retried after 5 minutes
  let names = new Map();
  try { const r = await routes['GET /api/cric']({ headers: {}, socket: {}, url: '/api/cric' }, { ep: 'match_squad', id }, 'photo-agent'); names = ppSquadNames(Array.isArray(r) ? r[1] : r); } catch {}
  const todo = [...names].filter(([n, has]) => !has && !(db.faces && db.faces[faceKey(n)]) && !(db.avatars && db.avatars[faceKey(n)])).map(([n]) => n);
  const status = { ok: true, players: names.size, fromProvider: [...names.values()].filter(Boolean).length, fetching: todo.length, found: 0, done: 0 };
  ppJobs.set(id, { status });
  (async () => { for (const n of todo) { try { const r = await ppGet(n); if (r.ok) status.found++; } catch {} status.done++; } ppJobs.delete(id); ppWarmAt.set(id, { t: Date.now(), status }); })();
  return status;
}
routes['GET /api/player-pics/warm'] = async (req, body, ip) => {
  if (limited('ppwarm:' + ip, 120, 36e5)) return [429, { ok: false }];
  return [200, await ppWarm(body.id)];
};
routes['GET /api/match-data'] = async () => {
  const dir = path.join(process.cwd(), 'imports', 'match-data'); const out = {};
  try { for (const f of fs.readdirSync(dir)) if (/^\d+\.json$/.test(f)) { const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); out[d.meta && d.meta.match_id || f.replace('.json', '')] = d; } }
  catch { return [200, { ok: true, matches: {} }]; }
  return [200, { ok: true, matches: out }];
};
// The player's own match list (captured from screenshots the player supplied), served from imports/match-data.
routes['GET /api/player-matches'] = async (req, body) => {
  const id = String(body.id || '').trim();
  if (!/^\d+$/.test(id)) return [404, { ok: false, error: 'Not found' }];
  try { const d = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'imports', 'match-data', `player-${id}-matches.json`), 'utf8')); return [200, { ok: true, count: d.count, matches: d.matches }]; }
  catch { return [404, { ok: false, error: 'No match list for this player' }]; }
};
// Public, read-only legacy profile bridge. Captures are partial and never alter career totals.
routes['GET /api/legacy-player-profile'] = async (req, body) => {
  const id = String(body.id || '').trim();
  if (!['216859', '5295710'].includes(id)) return [404, { ok: false, error: 'Profile not found' }];
  const filename = id === '216859' ? 'cricheroes-thaman-216859.json' : 'cricheroes-hemanth-5295710.json';
  let capture;
  try { capture = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'imports', 'staging', filename), 'utf8')); }
  catch { return [503, { ok: false, error: 'Profile capture not available' }]; }
  const player = capture.player || {};
  // Keep each player's source records isolated; never merge another identity's matches.
  const linkedExternalProfile = null;
  const matchRecords = capture.records || [];
  const matches = [...new Map(matchRecords.flatMap(r => r.linked_records || [])
    .filter(r => r.kind === 'scorecard' && /^\d+$/.test(String(r.source_id || '')))
    .map(r => [String(r.source_id), { id: String(r.source_id), title: r.label, sourceUrl: r.url }])).values()];
  // Group captured scorecard references for browsing only; a linked match does not prove participation.
  const matchGroups = { tournaments: [], series: [], individualMatches: [], t20: [], otherFormats: [] };
  const tournamentMap = new Map();
  for (const match of matches) {
    const label = String(match.title || '');
    const firstLine = label.split(/\r?\n/)[0].trim();
    const isIndividual = /individual match/i.test(firstLine);
    const isSeries = /\bseries\b/i.test(firstLine);
    const isT20 = /\b20\s*(?:ov\.?|overs?)\b/i.test(label);
    const item = { ...match, competition: firstLine || null, participationVerified: false };
    if (isIndividual) matchGroups.individualMatches.push(item);
    else if (isSeries) matchGroups.series.push(item);
    else {
      const competition = firstLine || 'Unclassified tournament';
      if (!tournamentMap.has(competition)) tournamentMap.set(competition, []);
      tournamentMap.get(competition).push(item);
    }
    (isT20 ? matchGroups.t20 : matchGroups.otherFormats).push(item);
  }
  matchGroups.tournaments = [...tournamentMap].map(([name, entries]) => ({
    name, matches: entries, count: entries.length, participationVerified: false
  }));
  return [200, { ok: true, player: { name: player.name, sourceId: id, sport: 'cricket',
    source: 'CricHeroes', sourceUrl: player.source_url || 'https://cricheroes.com/player-profile/' + id,
    completeness: capture.completeness, identityVerified: capture.identity_verified === true },
    tabs: ['Profile', 'Matches', 'Stats', 'Awards', 'Teams'],
    playerLevel: 'local',
    statsLayout: {
      type: 'local-tournament',
      sections: ['Info', 'Batting', 'Bowling'],
      columns: ['Tournament', 'Series', 'Individual Matches', 'T20', 'Other Formats'],
      battingRows: ['Matches', 'Innings', 'Runs', 'Balls', 'Highest', 'Average', 'Strike Rate', 'Not Out', 'Fours', 'Sixes', '50s', '100s'],
      bowlingRows: ['Matches', 'Innings', 'Balls', 'Runs', 'Wickets', 'Best (inn)', 'Best (match)', 'Average', 'Economy', 'Strike Rate', '5W', '10W'],
      tournamentBreakdown: true,
      seriesBreakdown: true,
      individualMatchScorecards: true,
      overallCareerTotals: true,
      deduplicateCareerMatchesBy: ['source', 'matchId', 'playerId'],
      professionalCompetitions: 'Only show IPL, Ranji or other professional competitions when actual participation records exist',
      recordGroups: ['Tournaments', 'Series', 'Individual Matches', 'T20', 'Other Formats', 'Overall Career'],
      sourceSeparation: 'Outside records are never merged into verified Scoring Heroes totals',
      missingValue: null
    },
    matches, matchGroups, linkedExternalProfile, careerStats: null, note: 'Captured match links are browsing references only; player participation and totals are not independently verified' }];
};
// Market-implied win chance. Odds come from The Odds API (ODDS_API_KEY). Server returns percentages plus an optional informational display (provider odds > probability > blank).
const ODDS_KEY = E.ODDS_API_KEY || '', ODDS_BASE = E.ODDS_API_BASE || 'https://api.the-odds-api.com';
let oddsC = { t: 0, ev: [], left: null, err: '' };
async function refreshOdds() {
  if (!ODDS_KEY) return oddsC;
  const ttl = oddsC.left != null && oddsC.left < 25 ? 3600e3 : 5 * 60e3;
  if (Date.now() - oddsC.t < ttl) return oddsC;
  oddsC.t = Date.now();
  try {
    const sj = await (await fetch(`${ODDS_BASE}/v4/sports/?apiKey=${encodeURIComponent(ODDS_KEY)}`, { signal: AbortSignal.timeout(10000) })).json();
    const keys = (Array.isArray(sj) ? sj : []).filter(x => x && /^cricket/.test(x.key) && x.active).map(x => x.key).slice(0, 6), ev = [];
    for (const k of keys) {
      const r = await fetch(`${ODDS_BASE}/v4/sports/${k}/odds/?regions=uk,eu&markets=h2h&oddsFormat=decimal&apiKey=${encodeURIComponent(ODDS_KEY)}`, { signal: AbortSignal.timeout(10000) });
      const left = Number(r.headers.get('x-requests-remaining')); if (Number.isFinite(left)) oddsC.left = left;
      const j = await r.json(); if (Array.isArray(j)) ev.push(...j);
    }
    oddsC.ev = ev; oddsC.err = '';
  } catch (e) { oddsC.err = e.message; }
  return oddsC;
}
function impliedProbs(e) {   // average of every bookmaker's margin-free 2-way probability
  const acc = {}, px = {}, pn = {}; let n = 0;
  for (const b of e.bookmakers || []) {
    const h = (b.markets || []).find(m => m.key === 'h2h'); if (!h) continue;
    const o = (h.outcomes || []).filter(x => x && Number(x.price) > 1 && x.name !== 'Draw'); if (o.length !== 2) continue;
    const inv = o.map(x => 1 / Number(x.price)), tot = inv[0] + inv[1];
    o.forEach((x, i) => { acc[x.name] = (acc[x.name] || 0) + inv[i] / tot * 100; px[x.name] = (px[x.name] || 0) + Number(x.price); pn[x.name] = (pn[x.name] || 0) + 1; }); n++;
  }
  if (!n) return null;
  const out = {}, od = {}; for (const k of Object.keys(acc)) { out[k] = Math.round(acc[k] / n * 10) / 10; od[k] = Math.round(px[k] / pn[k] * 100) / 100; } return { probs: out, odds: od, books: n };
}
routes['GET /api/win-odds'] = async (req, body) => {
  const id = String(body.id || '').slice(0, 64);
  if (!ODDS_KEY) return [200, { ok: true, available: false, reason: 'no-key' }];
  const d = live.data || (await cdLive().catch(() => null)), m = d && (d.matches || []).find(x => String(x.id) === id);
  if (!m) return [200, { ok: true, available: false, reason: 'unknown-match' }];
  await refreshOdds();
  const key = pairKey(m), e = oddsC.ev.find(x => [normT(x.home_team), normT(x.away_team)].sort().join('|') === key && Math.abs(dayOf(x.commence_time) - dayOf(m.time || m.date)) <= 864e5);
  const ip = e && impliedProbs(e); if (!ip) return [200, { ok: true, available: false, reason: 'no-market' }];
  const probs = {}; for (const t of m.teams || []) { const hit = Object.keys(ip.probs).find(n => normT(n) === normT(t.name)); if (hit) { probs[t.name] = ip.probs[hit]; if (t.short) probs[t.short] = ip.probs[hit]; } }
  if (Object.keys(probs).length < 2) return [200, { ok: true, available: false, reason: 'team-names' }];
  // Display slot rule: provider odds first, else probability, else blank (see odds-probability.mjs).
  const t2 = (m.teams || []).slice(0, 2), hit = t => Object.keys(ip.probs).find(n => normT(n) === normT(t.name));
  const hn = t2[0] && hit(t2[0]), an = t2[1] && hit(t2[1]);
  const display = hn && an ? oddsOrWinningProbability({ odds: E.SHOW_PROVIDER_ODDS === '0' ? null : { home: ip.odds[hn], away: ip.odds[an] }, probabilities: { home: ip.probs[hn], away: ip.probs[an], source: 'market' } }) : null;
  return [200, { ok: true, available: true, probs, books: ip.books, display: display && display.mode !== 'unavailable' ? display : null }];
};
routes['GET /api/scoreboard-market'] = async (req, body) => {
  const id = String(body.id || '').trim();
  const sport = String(body.sport || 'cricket').trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,64}$/i.test(id) || !/^[a-z][a-z0-9_-]{0,39}$/.test(sport))
    return [400, { ok: false, error: 'Bad sport or match ID' }];
  const store = db.shared?.scoreboardMarket;
  const entry = store?.[sport + ':' + id] || store?.[sport]?.[id] ||
    (sport === 'cricket' ? store?.[id] : null);
  if (!entry) return [200, { ok: true, sport, id, display: null }];
  const display = oddsOrWinningProbability({ odds: entry.odds, probabilities: entry.probabilities });
  return [200, { ok: true, sport, id, display: display?.mode === 'unavailable' ? null : display }];
};
routes['POST /api/vl-commentary'] = async (req, body, ip) => {   // TV-style commentary line for the virtual broadcast, written from the ball's facts (cached per match + ball + language)
  if (limited('vlc:' + ip, 1500, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  return (await import('./broadcast-commentary.mjs')).line(body || {});
};
routes['GET /api/yorker/score'] = async (req, body) => (await import('./yorker-score.mjs')).yorker('score', body.id);
routes['GET /api/yorker/commentary'] = async (req, body) => (await import('./yorker-score.mjs')).yorker('commentary', body.id);
// Data providers often keep "Innings Break" as the status after the chase has started. Once the next innings has balls, show the live position instead.
function liveStatusFix(m, scoreArg) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return m;
  if (!/innings break/i.test(String(m.status || '')) || m.matchEnded || m.ended) return m;
  const sc = scoreArg || m.score || [], last = sc[sc.length - 1], balls = x => { const [a, b] = String(x ?? '').split('.'); return (+a || 0) * 6 + (+b || 0); };
  if (sc.length < 2 || !last || !(balls(last.o) > 0)) return m;
  const team = String(last.inning || '').replace(/\s+inning.*$/i, '').trim(), type = String(m.matchType || m.type || '').toLowerCase();
  const ov = /odi/.test(type) ? 50 : /t20/.test(type) ? 20 : 0;
  if (ov && sc.length === 2) { const need = (+sc[0].r || 0) + 1 - (+last.r || 0), left = ov * 6 - balls(last.o); if (need > 0 && left > 0) { m.status = `${team} need ${need} runs in ${left} balls`; return m; } }
  m.status = team ? team + ' batting' : 'Live';
  return m;
}
routes['GET /api/cric'] = async (req, body, ip) => {
  const ep = String(body.ep || ''), id = String(body.id || '');
  if (!['match_scorecard', 'players_info', 'match_info', 'match_squad', 'match_bbb'].includes(ep) || !/^(sm)?[0-9a-z-]{1,40}$/i.test(id)) return [400, { ok: false, error: 'Bad request' }];
  if (YKP.isYk(id)) {   // Cricket Score API match: only what the test key really gives; everything else answers honestly with nothing
    const k = ep + id, hit = cricCache.get(k);
    if (hit && Date.now() - hit.t < 15e3) return [200, hit.d];
    const done = YKP.isFinished(id), fk = id + '|' + ep;
    if (done && ep !== 'players_info' && (db.ykFinal || {})[fk]) {   // finished match already saved on our own server: no call to the data provider at all
      if (!matchJournal.view(id)) await restoreArchivedJournal(id);
      const v = matchJournal.view(id), saved = !v ? null : ep === 'match_scorecard' ? v.sc : ep === 'match_info' ? v.mi : ep === 'match_squad' ? v.squads : (v.balls || []).length ? { bbb: v.balls.map(({ _key, ...b }) => b), source: 'Saved by Scoring Heroes' } : null;
      if (saved) { const d = { ok: true, data: saved }; cricCache.set(k, { t: Date.now(), d }); return [200, d]; }
    }
    try {
      const data = ep === 'match_scorecard' ? await YKP.scorecard(id) : ep === 'match_info' ? await YKP.matchInfo(id) : ep === 'match_squad' ? await YKP.squad(id) : ep === 'players_info' ? await YKP.playerInfo(id) : ep === 'match_bbb' ? { bbb: await YKP.bbb(id), source: 'Cricket Score API' } : null;
      if (data == null) return [404, { ok: false, error: 'Not available' }];
      matchJournal.record(id, ep, data, { source: 'Cricket Score API' });
      if (done && (Array.isArray(data) ? data.length : ep === 'match_bbb' ? data.bbb.length : true)) { (db.ykFinal = db.ykFinal || {})[fk] = 1; saveDb(); }   // final copy kept for good
      const d = { ok: true, data }; cricCache.set(k, { t: Date.now(), d }); return [200, d];
    } catch (e) { matchJournal.record(id, ep, null, { error: e.message }); return [e.message === 'NOT_CONFIGURED' ? 503 : 502, { ok: false, error: String(e.message || 'Cricket Score API unavailable') }]; }
  }
  if(ep!=='players_info'&&!matchJournal.view(id))await restoreArchivedJournal(id);
  if (SM && /^sm?\d+$/i.test(id)) {
    const k0 = 'sm' + ep + id, h0 = cricCache.get(k0);
    if (h0 && Date.now() - h0.t < (ep === 'players_info' ? 864e5 : 15e3)) return [200, h0.d];
    if (limited('cric:' + ip, 900, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
      const num = id.replace(/^sm/i, '');
    try {
      const data = ep === 'match_scorecard' ? await SM.scorecard(num) : ep === 'match_info' ? await SM.matchInfo(num) : ep === 'match_squad' ? await SM.squad(num) : ep === 'match_bbb' ? await SM.bbb(num) : await SM.player(num);
      matchJournal.record(id,ep,data,{source:'Sportmonks'});const d = { ok: true, data }; cricCache.set(k0, { t: Date.now(), d }); if (cricCache.size > 500) cricCache.clear(); return [200, d];
    } catch (e) { return [502, { ok: false, error: String(e.message || 'Sportmonks error').slice(0, 160) }]; }
  }
  if (SM && CRIC_KEY && ep === 'match_bbb' && smBy.has(id)) {   // Sportmonks has this match too: use its deliveries when it has any
    const b = await smBalls(smBy.get(id));
    if (b.length) { const d = { ok: true, data: { bbb: b, source: 'Sportmonks' } }; matchJournal.record(id, ep, d.data, { source: 'Sportmonks' }); return [200, d]; }
  }
  if (!CRIC_KEY) return [503, { ok: false, error: 'CRIC_API_KEY is not set on the server' }];
  const k = ep + id, hit = cricCache.get(k), ttl = ep === 'players_info' ? 864e5 : 15e3;
  if (['match_scorecard', 'match_info', 'match_bbb'].includes(ep)) { const v = viewed.get(id); viewed.set(id, { t: Date.now(), next: v ? v.next : 0 }); }
  if (hit && Date.now() - hit.t < ttl) return [200, hit.d];
  if (limited('cric:' + ip, 900, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  if (ep === 'match_bbb') {   // a finished match: Cricsheet has the full ball by ball
    try { const rr = recentOf(await infoOf(id)); if (rr) { const bbb = buildBbb(rr.raw); if (bbb.length) { const d = { ok: true, data: { bbb, source: RECENT_SOURCE } };matchJournal.record(id,ep,d.data,{source:RECENT_SOURCE}); cricCache.set(k, { t: Date.now(), d }); return [200, d]; } } } catch {}
  }
  try {
    const r = await fetch(`${CRIC_BASE}/${ep}?apikey=${encodeURIComponent(CRIC_KEY)}&id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(10000) });
    const j = await r.json();
    if(j.status!=='success'){const fb=ep==='match_bbb'?trackerBbb(id):null;if(fb){fb.data.providerNote=bbbWhy(id)+'Provider reply: '+(j.reason||'no ball-by-ball')+' · SH tracker: '+(trackStat.per[id]||'this match is not being tracked yet')+', saved '+(db.track[id]?db.track[id].rows.length:0)+' balls, '+(db.track[id]?db.track[id].notes.length:0)+' notes';matchJournal.record(id,ep,fb.data,{source:'SH snapshot tracker'});return [200,fb]}matchJournal.record(id,ep,null,{error:j.reason||'Cricket API error'});return [502,{ok:false,error:(ep==='match_bbb'?bbbWhy(id):'')+(j.reason||'Cricket API error')+(ep==='match_bbb'?` · SH tracker: ${trackStat.per[id]||'this match is not being tracked yet'}${db.track[id]?`, saved ${db.track[id].rows.length} balls and ${db.track[id].notes.length} notes`:', nothing saved for this match yet'}`:'')}]}
    let data = j.data;
    if (ep === 'match_bbb' && !(Array.isArray(data) ? data.length : (data && Array.isArray(data.bbb) ? data.bbb.length : 0))) { const fb = trackerBbb(id); if(fb){fb.data.providerNote=bbbWhy(id)+'Provider reply: success, but 0 ball rows';matchJournal.record(id,ep,fb.data,{source:'SH snapshot tracker'});return [200,fb]} data = Array.isArray(data) ? data : { ...(data && typeof data === 'object' ? data : {}), bbb: [], providerNote: 'Provider reply: success, but 0 ball rows for this match · SH tracker: ' + (trackStat.per[id]||'this match is not being tracked yet') }; }
    try { if (ep === 'match_info') data = enrichInfo(data); else if (ep === 'match_squad') data = enrichSquad(data, await infoOf(id)); else if (ep === 'match_scorecard') data = await enrichScorecard(data, id); } catch {}
    matchJournal.record(id,ep,data,{source:'CricketData'});const d = { ok: true, data }; cricCache.set(k, { t: Date.now(), d }); if (cricCache.size > 500) cricCache.clear();
    return [200, d];
  } catch {matchJournal.record(id,ep,null,{error:'Cricket API unreachable'}); return [502, { ok: false, error: 'Cricket API unreachable' }]; }
};

{ const cric0 = routes['GET /api/cric']; routes['GET /api/cric'] = async (...a) => { const r = await cric0(...a); try { const d = r && r[1] && r[1].data; if (d && !Array.isArray(d)) liveStatusFix(d); } catch {} return r; }; }

const moPending = new Map();  // ref -> {code,phone,exp,verified,used}
// DAILY REELS (YouTube Shorts)
// 1) /api/reels/day?date=YYYY-MM-DD writes the day's reel file from the app's own match data (finished matches: a news reel for each of the
//    3 biggest results, plus a "3 results" round-up). The Daily reels workflow fetches it every morning, renders and checks the videos and
//    puts them on the public reels-output branch.
// 2) The uploader below posts those videos to the channel as Shorts: up to 4 a day, at least 2 hours apart, 8 AM to 10 PM IST, oldest first.
const REEL_COL = { india: ['#1f5fe0', '#0b2a6b'], australia: ['#f2c200', '#0f5132'], england: ['#1d3f8f', '#c8102e'], pakistan: ['#0b8a3e', '#063d1d'], 'south africa': ['#0a7a3c', '#e8a500'], 'new zealand': ['#111111', '#555555'], 'sri lanka': ['#0b2f7a', '#e8a500'], bangladesh: ['#0b6e3c', '#c8102e'], afghanistan: ['#1d4fd6', '#c8102e'], 'west indies': ['#7a1131', '#e8a500'], 'perth scorchers': ['#f26a1b', '#7a2a00'], 'sydney sixers': ['#e6197e', '#5a0730'], 'sydney thunder': ['#7ac143', '#1d3d0d'], 'melbourne stars': ['#1aa64b', '#0b3d1b'], 'melbourne renegades': ['#d71920', '#4a0507'], 'brisbane heat': ['#00a5b5', '#003a40'], 'adelaide strikers': ['#0072bc', '#002a4a'], 'hobart hurricanes': ['#6a2c91', '#2a0f3d'] };
const reelCol = n => { const k = String(n || '').toLowerCase().replace(/\s+women.*$/, '').trim(); if (REEL_COL[k]) return REEL_COL[k]; let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 360; return [`hsl(${h},70%,45%)`.replace(/hsl\((\d+),(\d+)%,(\d+)%\)/, (_, H) => { const f = (n2, k2 = (n2 + H / 30) % 12) => Math.round(255 * (.45 - .315 * Math.max(-1, Math.min(k2 - 3, 9 - k2, 1)))).toString(16).padStart(2, '0'); return '#' + f(0) + f(8) + f(4); }), '#0b1630']; };
function reelBig(m) { const t = (m.teams || []).map(x => String(x.name || '').toLowerCase()); let s = 0; if (t.some(x => /^india/.test(x))) s += 50; if (t.some(x => /^(australia|england|pakistan|south africa|new zealand|sri lanka)/.test(x))) s += 20; if (/big bash|ipl|premier league|world cup|ashes|sa20|psl/i.test(m.series || '')) s += 25; if (/^t20/i.test(m.type || '')) s += 5; if (m.women) s -= 5; return s; }
async function reelsDay(date) {
  let d = null; try { d = await liveMatches(); } catch {}
  const day = new Date(date + 'T12:00:00Z'), lab = day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const since = day.getTime() - 40 * 36e5, done = ((d && d.matches) || []).filter(m => m.ended && /won|tied|drawn|no result|abandon/i.test(m.status || '') && (!m.dateTimeGMT || Date.parse(m.dateTimeGMT + 'Z') > since))
    .sort((a, b) => reelBig(b) - reelBig(a)).slice(0, 3);
  const say = t => String(t).replace(/\bT20I?s?\b/g, m2 => m2.replace('T20', 'T twenty')).replace(/\bODIs?\b/g, m2 => m2.replace('ODI', 'O D I'));
  const score = (m, i) => { const r = (m.score || [])[i]; return r ? `${r.r}/${r.w} (${r.o} ov)` : ''; };
  const starOf = async (m, i) => {   // best-known player of that side from the match squad (same ranking as the thumbnails)
    let sq = thumbStarCache.get(m.id); if (!sq) { try { sq = await YKP.squad(m.id); } catch { sq = null; } if (sq) thumbStarCache.set(m.id, sq); }
    const tn = m.teams[i].name, team = (sq || []).find(s2 => tnorm(s2.teamName) === tnorm(tn)) || (sq || [])[i]; if (!team) return '';
    const rank = p => { const k = STAR_NAMES.indexOf(String(p.name || '').toLowerCase().trim()); return k >= 0 ? k : /captain/i.test(p.role || '') && !/vice/i.test(p.role || '') ? 500 : 9999; };
    const c = (team.players || []).filter(p => p.name && rank(p) < 9999).sort((x, y) => rank(x) - rank(y))[0]; return c ? c.name : '';
  };
  const reels = [];
  for (const [k, m] of done.entries()) {
    const T = m.teams || [], res = String(m.status || '').replace(/\s+/g, ' ').trim(), fmt = String(m.type || '').toUpperCase();
    const inn = i => { const nm = tnorm(T[i].name), r = (m.score || []).filter(x => tnorm(String(x.inning || '').replace(/ Inning \d+$/, '')) === nm); const z = r[r.length - 1] || (m.score || [])[i]; return z ? { runs: z.r, wkts: z.w, overs: z.o } : {}; };
    const teams = await Promise.all([0, 1].map(async i => { const c = reelCol(T[i].name), lf = logoFor(T[i].name); return { name: T[i].name, short: (T[i].short || T[i].name.slice(0, 3)).toUpperCase().slice(0, 4), c1: c[0], c2: c[1], logo: lf ? path.basename(lf) : '', star: await starOf(m, i).catch(() => ''), ...inn(i) }; }));
    const winner = [0, 1].find(i => new RegExp('^' + T[i].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+(won|beat)', 'i').test(res)) ?? -1, lg = leagueFor(m);
    const lines = [{ text: `${T[0].name} against ${T[1].name}${fmt ? ', ' + fmt : ''}. Here is how it finished.` }];
    teams.forEach((t, i) => { if (t.runs != null) lines.push({ text: `${t.name}, ${t.runs} for ${t.wkts}${t.overs ? ' in ' + t.overs + ' overs' : ''}.`, ...(lines.length === 1 ? { beat: 'score' } : {}) }); });
    lines.push({ text: res + '.', beat: 'win' }, { text: 'Every ball, live on Scoring Heroes.' });
    const tg = x => '#' + String(x).replace(/[^A-Za-z0-9]/g, ''), tags = ['#Shorts', '#cricket', ...(lg && /bbl/.test(lg) ? ['#BBL', '#BigBash'] : lg && /ipl/.test(lg) ? ['#IPL'] : []), tg(T[0].name), tg(T[1].name), ...teams.map(t => t.star).filter(Boolean).map(tg), '#viral'];
    reels.push({ id: `${String(k + 1).padStart(2, '0')}-result-${String(m.id).replace(/[^a-z0-9]/gi, '').slice(-10)}`, type: 'result', lang: 'en', voice: 'en',
      league_url: lg ? '' : (wikiKeyFor(m) ? '/api/logo/wiki?k=' + wikiKeyFor(m) : T.every(t => /^(india|australia|england|pakistan|south africa|new zealand|sri lanka|bangladesh|afghanistan|west indies|zimbabwe|ireland)\b/i.test(t.name)) ? '/api/logo/wiki?k=icc' : ''),
      kicker: `${lg && /bbl/.test(lg) ? 'BIG BASH' : lg && /ipl/.test(lg) ? 'IPL' : 'CRICKET'}  |  ${fmt || 'MATCH'} RESULT`, teams, winner, result: res, series: m.series || '', venue: String(m.venue || '').split(',')[0], league: lg ? path.basename(lg) : '',
      sources: ['Scoring Heroes live match data'], lines: lines.map(l => ({ ...l, say: say(l.text) })),
      youtube: { title: `${T[0].name} vs ${T[1].name}: ${res}`.slice(0, 70) + ' ' + tags.slice(0, 3).join(' '), description: `${res}. ${m.series || ''}${m.venue ? ' · ' + m.venue : ''}\nFull scorecard and ball-by-ball on the Scoring Heroes app.\n${tags.join(' ')}` } });
  }
  if (done.length >= 3) {
    const it = done.map(m => ({ tag: String(m.type || 'Cricket').toUpperCase(), icon: 'cricket', headline: `${m.teams[0].name} vs ${m.teams[1].name}`.slice(0, 48), sub: String(m.status || '').slice(0, 90) })).reverse();
    reels.push({ id: '04-results-roundup', type: 'top3', lang: 'en', voice: 'en', title: '3 BIG RESULTS', subtitle: lab, items: it,
      lines: [{ text: 'Three big cricket results you need to know.' }, ...it.map((x, k) => ({ text: `Number ${3 - k}. ${x.headline}. ${x.sub}.`, beat: 'item' + k }))].map(l => ({ ...l, say: say(l.text) })),
      sources: ['Scoring Heroes live match data'], youtube: { title: `3 big cricket results | ${lab} #Shorts #cricket #viral`, description: it.map((x, k) => `${3 - k}) ${x.headline}: ${x.sub}`).join('\n') + '\nLive scores on the Scoring Heroes app.\n#Shorts #cricket #CricketNews #viral' } });
  }
  // one Scoring Heroes app reel every day (reels/app_pool.json, a different app feature each day, in turn)
  try { const pool = JSON.parse(fs.readFileSync(path.join(HERE_DIR(), 'reels/app_pool.json'), 'utf8')).reels || []; if (pool.length) { const n = Math.floor(Date.parse(date + 'T00:00:00Z') / 864e5); const r = pool[((n % pool.length) + pool.length) % pool.length]; reels.push({ ...r, id: r.id + '-' + date.replace(/-/g, '') }); } } catch {}
  return { date, date_label: lab, handle: '@shsportsclub.', reels };
}
routes['GET /api/logo/wiki'] = async (req, body) => { const v = await wikiLogo(String(body.k || '')); if (!v) return [404, { ok: false }]; return [200, { ok: true, png: v }]; };
routes['GET /api/reels/day'] = async (req, body) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  return [200, await reelsDay(date)];
};
// uploader
const REEL_REPO = 'shsportsaclub-dot/mename-shs-backend';
async function ghJson(p) { const r = await fetch('https://api.github.com/repos/' + REEL_REPO + '/contents/' + p + '?ref=reels-output', { headers: { 'user-agent': 'ScoringHeroes', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('GitHub ' + r.status); return r.json(); }
async function reelUploadTick() {
  const R = db.ytReels ||= { done: {}, log: [] }, now = Date.now(), ist = new Date(now + 5.5 * 36e5), today = ist.toISOString().slice(0, 10), h = ist.getUTCHours();
  if (db.ytPaused || h < 8 || h >= 22) return; R.day !== today && (R.day = today, R.n = 0);
  if ((R.n || 0) >= 4 || now - (R.last || 0) < 2 * 36e5) return;
  const t = await YTL.accessToken(); if (!t) return;
  const dirs = (await ghJson('')).filter(x => x.type === 'dir' && /^20\d\d-\d\d-\d\d$/.test(x.name)).map(x => x.name).sort();
  for (const dname of dirs) {
    let man; try { const f = await ghJson(dname + '/manifest.json'); man = JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')); } catch { continue; }
    for (const rl of man.reels || []) {
      const key = dname + '/' + rl.id; if (R.done[key]) continue;
      let txt = ''; try { const f = await ghJson(dname + '/' + rl.id + '.txt'); txt = Buffer.from(f.content, 'base64').toString('utf8'); } catch {}
      const title = ((txt.match(/TITLE:\s*\n(.+)/) || [])[1] || rl.id).trim().slice(0, 100), desc = ((txt.match(/DESCRIPTION:\s*\n([\s\S]+)/) || [])[1] || '').trim().slice(0, 4900);
      const vr = await fetch(`https://raw.githubusercontent.com/${REEL_REPO}/reels-output/${dname}/${rl.file}`, { signal: AbortSignal.timeout(120000) }); if (!vr.ok) { R.done[key] = { err: 'video ' + vr.status, at: now }; saveDb(); continue; }
      const vid = Buffer.from(await vr.arrayBuffer());
      const meta = { snippet: { title, description: desc, categoryId: '17', tags: (desc.match(/#\w+/g) || []).map(x => x.slice(1)).slice(0, 15) }, status: { privacyStatus: 'public', selfDeclaredMadeForKids: false } };
      const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'video/mp4', 'x-upload-content-length': String(vid.length) }, body: JSON.stringify(meta) });
      const loc = init.headers.get('location'); if (!init.ok || !loc) { R.log.unshift({ key, at: now, err: 'start ' + init.status + ' ' + (await init.text()).slice(0, 200) }); R.log = R.log.slice(0, 30); R.last = now; saveDb(); return; }
      const up = await fetch(loc, { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: vid }), j = await up.json().catch(() => ({}));
      if (!up.ok || !j.id) { R.log.unshift({ key, at: now, err: 'upload ' + up.status + ' ' + JSON.stringify(j).slice(0, 200) }); R.log = R.log.slice(0, 30); R.last = now; saveDb(); return; }
      R.done[key] = { id: j.id, at: now, privacy: j.status && j.status.privacyStatus }; R.n = (R.n || 0) + 1; R.last = now; R.log.unshift({ key, at: now, id: j.id, privacy: j.status && j.status.privacyStatus }); R.log = R.log.slice(0, 30); saveDb();
      console.log('Reel posted', key, 'https://youtube.com/shorts/' + j.id); return;   // one per tick
    }
  }
}
setTimeout(() => { const run = () => reelUploadTick().catch(e => { (db.ytReels ||= { done: {}, log: [] }).log.unshift({ at: Date.now(), err: String(e.message || e).slice(0, 200) }); db.ytReels.log = db.ytReels.log.slice(0, 30); }); run(); setInterval(run, 20 * 60e3); }, 3 * 60e3);
routes['GET /api/yt/reels'] = async () => { const R = db.ytReels || { done: {}, log: [] }; return [200, { ok: true, postedToday: R.day === new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10) ? R.n || 0 : 0, total: Object.values(R.done).filter(x => x.id).length, log: R.log.slice(0, 12) }]; };
const pick = (b, ...k) => { for (const x of k) if (b[x] != null && b[x] !== '') return String(b[x]); return ''; };
async function moInbound(req, body) {
  if (WEBHOOK_SECRET && body.key !== WEBHOOK_SECRET) return [403, { ok: false, error: 'Forbidden' }];
  const from = digits(pick(body, 'from', 'From', 'sender', 'mobile', 'msisdn', 'cli', 'number', 'mobiles'));
  const text = pick(body, 'text', 'Body', 'message', 'content', 'body', 'smstext', 'sms', 'keyword');
  const m = /(\d{6})/.exec(text);
  if (!from || !m) return [200, { ok: false }];
  for (const r of moPending.values()) {
    if (!r.verified && r.exp > Date.now() && r.code === m[1] && r.phone === from) { r.verified = true; return [200, { ok: true }]; }
  }
  return [200, { ok: false }];
}
routes['POST /api/mo/start'] = async (req, body, ip) => {
  if (!MO_NUMBER && !WA_NUMBER) return [404, { ok: false, error: 'SMS-to-number login is not enabled' }];
  const phone = digits(body.phone);
  if (!validPhone(phone)) return [400, { ok: false, error: 'Enter a valid 10-digit mobile number' }];
  if (limited('mo:' + phone, 10, 36e5) || limited('moip:' + ip, 40, 36e5)) return [429, { ok: false, error: 'Too many attempts. Try again later.' }];
  const code = String(crypto.randomInt(100000, 1000000)), ref = crypto.randomBytes(12).toString('hex');
  moPending.set(ref, { code, phone, exp: Date.now() + 10 * 60e3, verified: false, used: false });
  const text = MO_KEYWORD + ' ' + code;
  return [200, { ok: true, ref, to: MO_NUMBER, text, wa: WA_NUMBER ? 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text) : '' }];
};
routes['POST /api/mo/status'] = async (req, body) => {
  const r = moPending.get(String(body.ref || ''));
  if (!r || r.exp < Date.now() || r.used) return [200, { ok: false, expired: true }];
  if (!r.verified) return [200, { ok: true, verified: false }];
  r.used = true;
  return [200, { ok: true, verified: true, phone: r.phone, token: sign(r.phone) }];
};

// ---- WhatsApp login: user taps a button, WhatsApp opens with the code typed in, they press send.
// Meta WhatsApp Cloud API calls this webhook; we read the sender number + code and mark the login verified.
routes['GET /api/wa/webhook'] = async (req, body) => {
  if (body['hub.mode'] === 'subscribe' && WA_VERIFY_TOKEN && body['hub.verify_token'] === WA_VERIFY_TOKEN) return [200, String(body['hub.challenge'] || '')];
  return [403, { ok: false }];
};
routes['POST /api/wa/webhook'] = async (req, body) => {
  try {
    for (const en of body.entry || []) for (const ch of en.changes || []) for (const m of (ch.value && ch.value.messages) || []) {
      const from = digits(m.from), t = (m.text && m.text.body) || '', c = /(\d{6})/.exec(t);
      if (!from || !c) continue;
      for (const r of moPending.values()) if (!r.verified && r.exp > Date.now() && r.code === c[1] && r.phone === from) r.verified = true;
    }
  } catch {}
  return [200, { ok: true }];   // always 200 so Meta does not retry
};

// ---- Live stream links: anyone can read, admins and scorers can set ----
// Paid viewing (R20/R21): a stream key can be tied to a UPI charge. The link is withheld by the server from anyone without a confirmed payment, so it cannot be read from the network response.
const streamBase = k => String(k).replace(/_s\d$/, '');
const gatesFor = base => { const g = db.streamGate || {}, out = []; if (g[base]) out.push(g[base]); const mid = String(base).slice(1), tid = ((((db.shared.matches || {})[mid] || {}).data || {}).m || {}).tid; if (tid && g['T:' + tid]) out.push(g['T:' + tid]); return out; };
const gateOk = (s, g) => { const c = (db.shared.pay || {})[g]; if (!c) return true; if (!s) return false; return s.u.role === 'admin' || c.owner === s.phone || (c.subs || []).some(x => x.by === s.phone && payLive(c, x)); };
const streamEntitled = (s, base) => gatesFor(base).every(g => gateOk(s, g));
const streamLockedBy = (s, base) => gatesFor(base).find(g => !gateOk(s, g));
routes['GET /api/external-watch'] = async req => {
  const session=grUser(req);let configured=[];
  try { configured=JSON.parse(E.BROADCAST_FEEDS_JSON||'[]'); } catch { return [503,{ok:false,error:'Broadcast configuration invalid'}]; }
  if(!Array.isArray(configured))return [503,{ok:false,error:'Broadcast configuration invalid'}];
  return [200,{ok:true,items:externalCatalogue({streams:db.streams||{},configured,
    territory:String(req.headers['cf-ipcountry']||req.headers['x-vercel-ip-country']||'').toUpperCase(),entitled:key=>streamEntitled(session,key)})}];
};
// ---- Watch live guide: official broadcasters, official YouTube lives, screened free-TV playlists, own streams, demo feed ----
const WG = createWatchGuide({ env: E });
routes['POST /api/watch-options'] = async (req, body) => {
  const s = grUser(req), match = body && typeof body.match === 'object' ? body.match : null;
  if (!match) return [400, { ok: false, error: 'match missing' }];
  const key = String(match.key || ''), own = [];
  if (/^[mw][\w-]{1,80}$/.test(key)) {
    const base = key, ent = streamEntitled(s, base);
    if (ent) for (const [k, v] of Object.entries(db.streams || {})) if (streamBase(k) === base && /^https:\/\//.test(String(v).split('#')[0])) own.push({ name: 'Match stream' + (k === base ? '' : ' ' + k.slice(-1)), kind: 'own', type: /\.m3u8($|[?#])/i.test(v) ? 'hls' : 'link', url: String(v).split('#')[0] });
    if (key.startsWith('w')) { try { const w = YTP.watch(key.slice(1), String(body.lang || 'en').slice(0, 4)); if (w && w.video) own.push({ name: 'Scoring Heroes channel', kind: 'own', type: 'youtube', video: w.video, embed: 'https://www.youtube-nocookie.com/embed/' + w.video, url: 'https://www.youtube.com/watch?v=' + w.video }); } catch {} }
  }
  const country = String(body.country || req.headers['cf-ipcountry'] || 'IN').toUpperCase().slice(0, 2);
  return [200, await WG.options(match, { country, overrides: db.watchGuide || {}, own })];
};
routes['POST /api/watch-guide'] = async (req, body) => {   // admins add or remove an official place to watch, for one match or a series name
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only admins can change where-to-watch' }];
  const scope = body.scope === 'series' ? 'series' : 'match', id = String(body.id || '').slice(0, 120), name = String(body.name || '').trim().slice(0, 60), url = String(body.url || '').trim();
  if (!id) return [400, { ok: false, error: 'Match key or series name missing' }];
  if (url && (!/^https:\/\//i.test(url) || url.length > 400)) return [400, { ok: false, error: 'The link must start with https://' }];
  db.watchGuide = db.watchGuide || {}; const g = db.watchGuide[scope] = db.watchGuide[scope] || {};
  if (body.remove) g[id] = (g[id] || []).filter(x => x.name !== name); else if (name) g[id] = [...(g[id] || []).filter(x => x.name !== name), { name, kind: url ? 'app' : 'tv', url: url || undefined, checked: new Date().toISOString().slice(0, 7) }].slice(-8);
  if (g[id] && !g[id].length) delete g[id];
  saveDb(); return [200, { ok: true, watchGuide: db.watchGuide }];
};
routes['GET /api/watch-guide/status'] = async () => [200, { ok: true, youtube: { checkedAt: WG.state.ytAt, channels: WG.state.ytChannels, lives: WG.state.lives }, iptv: { checkedAt: WG.state.iptvAt, entries: WG.state.entries, accepted: WG.state.iptv.ok.length, rejected: WG.state.iptv.rejected.length, error: WG.state.iptvErr } }];
routes['GET /api/streams'] = async (req) => {
  const s = grUser(req), out = {}, locked = [];
  const lockedBy = {};
  for (const [k, v] of Object.entries(db.streams || {})) { const b = streamBase(k); if (streamEntitled(s, b)) out[k] = v; else if (!locked.includes(b)) { locked.push(b); lockedBy[b] = streamLockedBy(s, b); } }
  return [200, { ok: true, streams: out, gates: db.streamGate || {}, locked, lockedBy }];
};
routes['POST /api/streams/gate'] = async (req, body) => {
  const s = grUser(req); if (!s || !['admin', 'scorer'].includes(s.u.role)) return [403, { ok: false, error: 'Only admins and scorers can make a stream paid' }];
  const key = String(body.key || ''); if (!(/^[mw][\w-]{1,80}$/.test(key) || /^T:[\w-]{3,40}$/.test(key)) || /_s\d$/.test(key)) return [400, { ok: false, error: 'Bad match key' }];
  if (key.startsWith('T:')) { const tr = (db.shared.tours || {})[key.slice(2)]; if (!tr) return [404, { ok: false, error: 'Share the tournament first (it must be synced)' }]; if (tr.owner !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Only the tournament owner can sell its pass' }]; }
  db.streamGate = db.streamGate || {};
  if (!body.charge) { delete db.streamGate[key]; saveDb(); return [200, { ok: true }]; }
  const c = (db.shared.pay || {})[String(body.charge)]; if (!c) return [404, { ok: false, error: 'Charge not found' }];
  if (c.owner !== s.phone) return [403, { ok: false, error: 'Use a charge you created' }];
  db.streamGate[key] = c.id; saveDb(); return [200, { ok: true }];
};
routes['POST /api/streams'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u || !['admin', 'scorer'].includes(u.role)) return [403, { ok: false, error: 'Only admins and scorers can set stream links' }];
  const key = String(body.key || ''), url = String(body.url || '').trim();
  if (!/^[mw][\w-]{1,80}$/.test(key)) return [400, { ok: false, error: 'Bad match key' }];
  if (url && (!/^https:\/\//i.test(url) || url.length > 500)) return [400, { ok: false, error: 'The link must start with https://' }];
  if (url && glNeeded({ u }, key) && !glUnlocked(key, phone, 'own')) return [402, { ok: false, error: glUnlocked(key, phone, 'ours') ? 'You paid to stream on the Scoring Heroes channel. The admin puts the watch link on this match.' : 'Pay the Go Live fee first. The admin confirms your UPI payment, then you can go live.', golive: true }];
  db.streams = db.streams || {};
  if (url) db.streams[key] = url; else delete db.streams[key];
  saveDb();
  return [200, { ok: true, streams: db.streams }];
};
// ---- Permanent Player and Match IDs ----
routes['GET /api/ids/me'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in again' }];
  const id = await userPid(s.phone, s.u), r = id && await IDS.lookup(id);
  return [200, { ok: true, player_id: id, verification_status: r ? r.verification_status : 'pending' }];
};
routes['POST /api/ids/batch'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in again' }];
  if (limited('ids:' + s.phone, 60, 6e4)) return [429, { ok: false, error: 'Too many ID requests. Try again in a minute.' }];
  const out = { players: {}, matches: {} }, errs = [];
  for (const p of (Array.isArray(body.players) ? body.players : []).slice(0, 100)) {
    try { const r = await IDS.allocPlayer({ ref: p.ref, name: p.name, phone: p.phone, email: p.email, sport: p.sport }); out.players[String(p.ref)] = { id: r.public_player_id, status: r.verification_status }; } catch (e) { errs.push('player ' + String(p.ref).slice(0, 20) + ': ' + e.message); }
  }
  for (const m of (Array.isArray(body.matches) ? body.matches : []).slice(0, 100)) {
    try { const r = await IDS.allocMatch(m); out.matches[String(m.ref)] = { id: r.public_match_id, status: r.match_status }; } catch (e) { errs.push('match ' + String(m.ref).slice(0, 20) + ': ' + e.message); }
  }
  return [200, { ok: true, ...out, errors: errs }];
};
routes['POST /api/ids/external'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can link external IDs' }];
  try { return [200, { ok: true, map: await IDS.mapExternal(body) }]; } catch (e) { return [400, { ok: false, error: e.message }]; }
};
routes['GET /api/ids/lookup'] = async (req) => {
  const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '').toUpperCase().trim(), r = await IDS.lookup(id);
  if (!r) return [404, { ok: false, error: 'ID not found' }];
  return [200, { ok: true, type: r.type, id, status: r.verification_status || r.match_status, name: r.player_name || '', sport: r.sport_id || '', created_at: r.created_at }];
};
// Public, read-only data for a live-stream player intro, found by the permanent player ID (SH-P-YYYYMM-NNNNNN).
// Stats come only from a linked external capture (IDS external map, or data/intro-links.json set by the owner); nothing is invented.
routes['GET /api/intro/player'] = async (req) => {
  const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '').toUpperCase().trim(), r = await IDS.lookup(id);
  if (!r || r.type !== 'player') return [404, { ok: false, error: 'Player ID not found' }];
  let ext = ((r.external || []).find(x => x.source_provider === 'cricheroes') || {}).external_source_id || '';
  try { const L = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'intro-links.json'), 'utf8')); if (!ext && L[id]) ext = String(L[id]); } catch {}
  const out = { ok: true, id, name: r.player_name || '', stats: [] };
  const fn = ext === '5295710' ? 'cricheroes-hemanth-5295710.json' : ext === '216859' ? 'cricheroes-thaman-216859.json' : '';
  if (fn) { try { const c = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'imports', 'staging', fn), 'utf8')), b = ((c.records || []).find(x => x.kind === 'career-batting-overall') || {}).values;
    if (b) out.stats = [['MATCHES', String(b.matches)], ['RUNS', String(b.runs)], ['AVERAGE', String(b.average)], ['HIGH SCORE', String(b.highest)]]; out.source = 'CricHeroes profile (player supplied)'; } catch {} }
  return [200, out];
};
routes['POST /api/mo/inbound'] = moInbound;
routes['GET /api/mo/inbound'] = moInbound;
setInterval(() => { const n = Date.now(); for (const [k, v] of moPending) if (v.exp < n) moPending.delete(k); }, 6e4).unref();


// ---- 30-year history store (matches + player career totals from Cricsheet-format data) ----
const HISTORY_URL = E.HISTORY_URL || 'https://cricsheet.org/downloads/all_json.zip';
const HISTORY_YEARS = Math.min(60, Math.max(1, parseInt(E.HISTORY_YEARS, 10) || 8));
const history = createHistory({ dir: E.HISTORY_DIR || './history-data', log: m => console.log(m) });
const recent = createRecent({ dir: path.join(E.HISTORY_DIR || './history-data', 'recent'), log: m => console.log(m) });
if (E.RECENT_OPEN_DATA !== '0') { setTimeout(() => recent.refresh(), 25e3); setInterval(() => recent.refresh(), 3 * 3600e3); }
let curatedMatchContexts={};try{curatedMatchContexts=JSON.parse(fs.readFileSync(new URL('./data/match-context.json',import.meta.url),'utf8'))}catch{}
// Enrich known scorecard player IDs in the background. No name search or guessed portraits.
const journalPlayerProfiles=new Map(),journalProfilePending=new Set();
const profileName=n=>String(n||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function hydrateJournalProfiles(j){const candidates=(j.sc?.scorecard||[]).flatMap(inn=>[...(inn.batting||[]).map(b=>b.batsman),...(inn.bowling||[]).map(b=>b.bowler)]).filter(p=>p?.id&&p?.name);let slots=Math.max(0,3-journalProfilePending.size);for(const p of candidates){if(!slots)break;const hit=journalPlayerProfiles.get(p.id);if(journalProfilePending.has(p.id)||hit&&Date.now()-hit.at<(hit.data?864e5:300000))continue;slots--;journalProfilePending.add(p.id);routes['GET /api/cric']({}, {ep:'players_info',id:p.id},'journal-player-metadata').then(([,result])=>{journalPlayerProfiles.set(p.id,{at:Date.now(),seedName:p.name,data:result.ok?result.data:null});if(journalPlayerProfiles.size>600)journalPlayerProfiles.delete(journalPlayerProfiles.keys().next().value)}).catch(()=>{}).finally(()=>journalProfilePending.delete(p.id))}}
function journalProfile(p){const hit=p.id?journalPlayerProfiles.get(p.id):[...journalPlayerProfiles.values()].find(x=>profileName(x.seedName)===profileName(p.name)||p.aliases?.some(n=>profileName(n)===profileName(x.seedName)));const d=hit?.data;if(!d)return p;return {...p,role:d.role||p.role,playerImg:d.playerImg||p.playerImg,bowlingStyle:d.bowlingStyle||p.bowlingStyle,battingStyle:d.battingStyle||p.battingStyle,profileSource:'CricketData player profile'}}
function matchContext(id,j){const curated=curatedMatchContexts[id]||{},squads=(j?.squads?.length?j.squads:curated.squads)||[],type=String(j?.type||'').toLowerCase(),before=String(j?.mi?.date||j?.sc?.date||'').slice(0,10),teams=(j?.mi?.teams||j?.sc?.teams||squads.map(t=>t.teamName)).slice(0,2);
 const enriched=squads.map(t=>({...t,players:(t.players||[]).map(p=>({...journalProfile(p),recent:recent.playerForm(p.name,t.teamName,type,before)}))}));return {...curated,squads:enriched,recentTeams:teams.map(team=>({team,matches:recent.teamRecent(team,type,before)})),formCoverage:'Up to last 10 completed matches in the available Cricsheet archive; exact name/team/format matches only.'}}
/* Community polls (opinion only, no money): one vote per signed-in user or guest device per poll. */
function pollVoter(req, body) {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, ''));
  if (phone && db.users[phone]) return 'u:' + phone;
  const g = String(body.guest || ''); return /^[\w-]{12,60}$/.test(g) ? 'g:' + g : '';
}
async function pollResolve(id) {   // fill db.pollRes[id] once the provider says the match is over and its figures prove an answer
  const M = (db.polls || {})[id]; if (!M || !live.data || !Array.isArray(live.data.matches)) return;
  const m = live.data.matches.find(x => x.id === id); if (!m || !m.ended) return;
  const R = (db.pollRes = db.pollRes || {})[id] || (db.pollRes[id] = {}), opts = {}; for (const [k, p] of Object.entries(M)) opts[k] = p.opts;
  let sc = null;
  if (!('century' in R) && M.century && CRIC_KEY && !limited('pollsc:' + id, 4, 36e5)) { try { const [r] = await cricFresh('match_scorecard', id, 600e3); if (r && r.ok && r.data && Array.isArray(r.data.scorecard)) sc = r.data.scorecard; } catch {} }
  const a = answersFrom(m, sc, opts); let ch = false;
  for (const [k, v] of Object.entries(a)) if (!(k in R) && M[k]) { R[k] = v; ch = true; }
  if (ch) { R.at = Date.now(); saveDb(); }
}
function pollView(match, voter) {
  const M = (db.polls || {})[match] || {}, out = {}, R = (db.pollRes || {})[match] || {};
  for (const [k, p] of Object.entries(M)) {
    const mine = voter ? p.votes[voter] || null : null, counts = {}; let total = 0;
    for (const o of p.opts) counts[o] = 0;
    for (const o of Object.values(p.votes)) if (o in counts) { counts[o]++; total++; }
    out[k] = { opts: p.opts, mine, total, counts: mine ? counts : null, ...(k in R ? { answer: R[k], points: mine && mine === R[k] ? POLL_POINTS : 0 } : {}) };   // results are shown only after you vote
  }
  return out;
}
routes['GET /api/polls'] = async (req, body) => {
  const id = String(body.match || ''); if (!/^[\w-]{1,60}$/.test(id)) return [400, { ok: false, error: 'Bad match id' }];
  try { await pollResolve(id); } catch {}
  return [200, { ok: true, polls: pollView(id, pollVoter(req, body)) }];
};
routes['GET /api/polls/leaderboard'] = async (req, body) => {
  for (const id of Object.keys(db.polls || {}).filter(i => !((db.pollRes || {})[i] || {}).at).slice(-3)) { try { await pollResolve(id); } catch {} }
  const b = pollBoard(db.polls, db.pollRes, db.users), v = pollVoter(req, body), me = v && b.all[v] ? b.all[v] : { pts: 0, ok: 0, n: 0 };
  return [200, { ok: true, top: b.top, me: { ...me, rank: v ? b.rank(v) : null }, points: POLL_POINTS, note: 'Only polls the final scorecard can prove are scored: winner, 200+ team total, century.' }];
};
routes['POST /api/polls/vote'] = async (req, body, ip) => {
  const id = String(body.match || ''), key = String(body.poll || ''), voter = pollVoter(req, body);
  if (!/^[\w-]{1,60}$/.test(id) || !/^[a-z0-9_]{1,30}$/.test(key)) return [400, { ok: false, error: 'Bad poll' }];
  if (!voter) return [400, { ok: false, error: 'Missing voter id' }];
  if (limited('pollvote:' + ip, 200, 36e5)) return [429, { ok: false, error: 'Too many votes from this network, try later' }];
  const opt = String(body.opt || '').trim().slice(0, 40); if (!opt) return [400, { ok: false, error: 'Pick an option' }];
  db.polls = db.polls || {};
  const M = db.polls[id] || (db.polls[id] = {});
  let p = M[key];
  if (!p) {   // the first vote fixes the option list (2-30 short options)
    const opts = [...new Set((Array.isArray(body.opts) ? body.opts : []).map(x => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
    if (opts.length < 2) return [400, { ok: false, error: 'A poll needs at least 2 options' }];
    if (Object.keys(db.polls).length > 400) delete db.polls[Object.keys(db.polls)[0]];
    p = M[key] = { opts, votes: {}, at: Date.now() };
  }
  if (!p.opts.includes(opt)) return [400, { ok: false, error: 'Not an option of this poll' }];
  if (p.votes[voter]) return [409, { ok: false, error: 'You already voted in this poll', polls: pollView(id, voter) }];
  p.votes[voter] = opt; saveDb();
  return [200, { ok: true, polls: pollView(id, voter) }];
};
routes['GET /api/match-journal']=async(req,body,ip)=>{const id=String(body.id||'');if(!/^(sm)?[0-9a-z-]{1,40}$/i.test(id))return [400,{ok:false,error:'Bad match id'}];if(limited('journal-read:'+ip,1800,36e5))return [429,{ok:false,error:'Too many journal reads'}];let j=matchJournal.view(id);if(!j){await restoreArchivedJournal(id);j=matchJournal.view(id)}if(!j)return [404,{ok:false,error:'Match history is not recorded yet. Match history starts recording automatically once the match is live.'}];hydrateJournalProfiles(j);try{if(j.mi)liveStatusFix(j.mi,j.score);if(j.sc)liveStatusFix(j.sc,j.score)}catch{}for(const inn of j.sc?.scorecard||[]){for(const b of inn.batting||[])b.batsman=journalProfile(b.batsman||{});for(const b of inn.bowling||[])b.bowler=journalProfile(b.bowler||{})}if(!j.ended){if(matchWatch.has(id)||matchWatch.size<40){const w=matchWatch.get(id)||{};w.until=Date.now()+30*60000;w.viewed=Date.now();matchWatch.set(id,w);if(!w.tryAt||Date.now()-w.tryAt>19000){w.tryAt=Date.now();pollMatchJournal(id)}}}return [200,{ok:true,journal:j,context:matchContext(id,j),storage:{...journalStorage,retention:'Latest 12 matches in memory; saved matches replay from archive. Up to 6000 delivery records and 6000 updates per match',durability:neonOk?'Database and server file':'Server file; free-host redeploy can clear history'}}]};

const histSince = () => new Date().getUTCFullYear() - HISTORY_YEARS;
const HK = 'history-v1:';
const saveHistoryDb = async () => { if (!neonOk) return; try { const b = history.exportBlobs(); if (!b) return; const gz = t => zlib.gzipSync(Buffer.from(t)).toString('base64'); for (const k of ['meta', 'matches', 'players']) await neon('insert into kv(k,v) values($1,$2) on conflict(k) do update set v=excluded.v', [HK + k, gz(b[k])]); console.log('history archive saved to the database'); } catch (e) { console.error('history db save failed', e.message); } };
const restoreHistoryDb = async () => { if (!neonOk || history.status().ready) return history.status().ready; try { const o = {}; for (const k of ['meta', 'matches', 'players']) { const r = await neon('select v from kv where k=$1', [HK + k]); if (!r.rows?.[0]) return false; o[k] = zlib.gunzipSync(Buffer.from(r.rows[0].v, 'base64')).toString('utf8'); } const ok = history.restoreBlobs(o); if (ok) console.log('history archive restored from the database'); return ok; } catch (e) { console.error('history db restore failed', e.message); return false; } };
const startHistory = () => history.importFrom({ url: HISTORY_URL, sinceYear: histSince() }).then(() => saveHistoryDb()).catch(e => console.error(e.message));
if (E.HISTORY_AUTOIMPORT !== '0') setTimeout(async () => { const ok = history.status().ready || await restoreHistoryDb(); if (!ok || ((history.status().meta || {}).ver || 0) < 3) startHistory(); }, 8000);   // ver 3 adds per-match bowler and batter lists (ver 2 added wicket phases); an older archive is rebuilt once, and keeps serving until then
routes['GET /api/history/status'] = async () => [200, { ok: true, ...history.status(), url: HISTORY_URL, years: HISTORY_YEARS }];
routes['GET /api/history/players'] = async (req, body, ip) => {
  if (limited('hp:' + ip, 600, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  return [200, { ok: true, players: history.searchPlayers(body.q, Math.min(50, +body.limit || 20)) }];
};
routes['GET /api/history/player'] = async (req, body) => {
  const p = history.player(body.id);
  return p ? [200, { ok: true, player: p }] : [404, { ok: false, error: 'Player not found in the history store' }];
};
routes['GET /api/history/matches'] = async (req, body, ip) => {
  if (limited('hm:' + ip, 600, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  return [200, { ok: true, ...history.searchMatches({ q: body.q, type: body.type, year: body.year, team: body.team, gender: body.gender, limit: +body.limit || 30, offset: +body.offset || 0 }) }];
};
routes['GET /api/history/match'] = async (req, body, ip) => {
  if (limited('hm:' + ip, 120, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  const m = history.matchFacts(String(body.a || '').slice(0, 80), String(body.b || '').slice(0, 80), String(body.date || ''));
  return m ? [200, { ok: true, match: m, source: 'Cricsheet (open data, ODC-By)' }] : [404, { ok: false, error: 'No single matching record in the history store' }];
};
routes['GET /api/history/h2h'] = async (req, body, ip) => {
  if (limited('hh:' + ip, 600, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  return [200, { ok: true, ...history.h2h(String(body.a || '').slice(0, 80), String(body.b || '').slice(0, 80), body.type ? String(body.type).slice(0, 8) : '', body.gender ? String(body.gender).slice(0, 8) : '') }];
};
routes['GET /api/history/venue'] = async (req, body, ip) => {
  if (limited('hv:' + ip, 600, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  return [200, { ok: true, ...history.venueStats(String(body.name || '').slice(0, 120), body.type ? String(body.type).slice(0, 8) : '') }];
};
routes['POST /api/history/import'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can import history' }];
  if (history.status().job.state === 'running') return [409, { ok: false, error: 'An import is already running', ...history.status() }];
  startHistory();
  return [202, { ok: true, started: true, years: HISTORY_YEARS }];
};

// ---- Daily paper agent: every few hours it saves the facts of finished world matches for the day (the provider drops old matches), the app writes the articles from these facts ----
db.papers = db.papers || {};
const istDate = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const PAPER_HOURS = Math.max(1, parseInt(E.PAPER_AGENT_HOURS, 10) || 3);
const agentStatus = { last: 0, ok: null, note: 'not run yet', added: 0 };
// ---- Own newsroom: the agent writes match reports and previews itself from the live match facts (no third-party headlines). With ANTHROPIC_API_KEY set, Claude re-words each report; the facts and numbers are checked so nothing invented gets through. ----
const NEWS_AI_KEY = E.ANTHROPIC_API_KEY || '', NEWS_AI_MODEL = E.NEWS_AI_MODEL || 'claude-haiku-5-5', NEWS_AI_BASE = (E.NEWS_AI_BASE || 'https://api.anthropic.com').replace(/\/$/, '');
const ovBalls = o => { const [a, b] = String(o).split('.'); return (+a || 0) * 6 + (+b || 0); };
const nm1 = (s, A, B) => { const x = String(s || '').toLowerCase().trim(); return x === String(A.name).toLowerCase() || x === String(A.short || '').toLowerCase() ? A : x === String(B.name).toLowerCase() || x === String(B.short || '').toLowerCase() ? B : null; };
function newsFacts(m) {
  const [A, B] = (m.teams || []).slice(0, 2); if (!A || !B || !A.name || !B.name) return null;
  const desc = String(m.name || '').split(',').slice(1).join(',').trim(), st = String(m.status || '').trim().replace(/\.$/, '');
  const used = new Set();   // the provider sometimes labels an innings oddly ("thailand", "Bhutan,Thailand"): match it to the real two teams
  const sc = (m.score || []).map(x => {
    const raw = String(x.inning || '').replace(/ Inning.*/i, '').trim();
    let t = nm1(raw, A, B);
    if (!t) t = raw.split(',').map(z => nm1(z, A, B)).find(z => z && !used.has(z.name)) || [A, B].find(z => !used.has(z.name));
    if (t) used.add(t.name);
    return { team: t ? t.name : raw, r: x.r, w: x.w, o: x.o };
  });
  return { A, B, desc, st, sc, venue: m.venue || '', type: String(m.type || '').toLowerCase(), date: String(m.time || m.date || '').slice(0, 10) };
}
function writeResult(m) {
  const f = newsFacts(m); if (!f) return null; const { A, B, desc, st, sc, venue, type } = f;
  const w = /^(.+?) won by (\d+) (runs?|wkts?|wickets?)\b/i.exec(st), win = w && nm1(w[1], A, B), lose = win && (win === A ? B : A);
  const unit = w ? (/^r/i.test(w[3]) ? 'run' : 'wicket') : '', mg = w ? `${w[2]} ${unit}${+w[2] === 1 ? '' : 's'}` : '';
  const P = [];
  P.push(win ? `${win.name} beat ${lose.name} by ${mg}${desc ? ' in the ' + desc : ''}${venue ? ' at ' + venue : ''}.` : `${A.name} and ${B.name} met${desc ? ' in the ' + desc : ''}${venue ? ' at ' + venue : ''}. ${st ? st + '.' : ''}`);
  if (sc[0]) P.push(`${sc[0].team} batted first and made ${sc[0].r}/${sc[0].w} in ${sc[0].o} overs.${sc[1] ? ` ${sc[1].team} replied with ${sc[1].r}/${sc[1].w} in ${sc[1].o} overs.` : ''}`);
  if (win && sc.length >= 2) {
    if (unit === 'run' && win.name.toLowerCase() === sc[0].team.toLowerCase()) P.push(`${win.name} set a target of ${sc[0].r + 1}, and ${lose.name} finished ${mg} short on ${sc[1].r}/${sc[1].w}.`);
    else if (unit === 'wicket' && win.name.toLowerCase() === sc[1].team.toLowerCase()) { const tot = type === 't20' || type === 't20i' ? 120 : type === 'odi' ? 300 : 0, left = tot ? tot - ovBalls(sc[1].o) : 0; P.push(`${win.name} chased down ${sc[0].r + 1} with ${mg} in hand${left > 0 ? ' and ' + left + ' balls to spare' : ''}.`); }
  }
  if (!win && st) P.push(st + '.');
  return { id: 'n-' + m.id + '-r', mid: m.id, kind: 'result', h: win ? `${win.name} beat ${lose.name} by ${mg}` : (st || m.name), sub: sc.map(x => `${x.team} ${x.r}/${x.w}`).join(' | '), body: P, card: { a: sc[0] ? sc[0].team : A.name, b: sc[1] ? sc[1].team : B.name, sa: sc[0] ? sc[0].r + '/' + sc[0].w : '', sb: sc[1] ? sc[1].r + '/' + sc[1].w : '', res: st, d: f.date }, ai: false, by: 'Scoring Heroes desk', t: Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(m.time || '') ? m.time : (m.time || '') + 'Z') || Date.now() };
}
function writePreview(m) {
  const f = newsFacts(m); if (!f) return null; const { A, B, desc, venue } = f, when = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(m.time || '') ? m.time : (m.time || '') + 'Z');
  const ist = when ? new Date(when).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '';
  return { id: 'n-' + m.id + '-p', mid: m.id, kind: 'preview', h: `${A.name} take on ${B.name}${desc ? ': ' + desc : ''}`, sub: ist ? ist + ' IST' + (venue ? ' | ' + venue : '') : venue, body: [`${A.name} play ${B.name}${desc ? ' in the ' + desc : ''}${venue ? ' at ' + venue : ''}.`, ist ? `The match is scheduled for ${ist} IST.` : ''].filter(Boolean), card: { a: A.name, b: B.name, sa: '', sb: '', res: ist ? ist + ' IST' : 'Upcoming', d: f.date }, ai: false, by: 'Scoring Heroes desk', t: when || Date.now() };
}
async function aiPolish(a) {
  if (!NEWS_AI_KEY) return null;
  const facts = { headline: a.h, summary: a.sub, paragraphs: a.body, card: a.card };
  try {
    const r = await fetch(NEWS_AI_BASE + '/v1/messages', { method: 'POST', signal: AbortSignal.timeout(25000), headers: { 'content-type': 'application/json', 'x-api-key': NEWS_AI_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: NEWS_AI_MODEL, max_tokens: 700, messages: [{ role: 'user', content: 'You are the sports desk of a cricket scoring app. Re-write this match item as a short news article: a headline and 2 to 4 short paragraphs (90 to 140 words in total). Use ONLY the facts below. Do not add player names, statistics, records, quotes, reasons or any number that is not in the facts. Reply with JSON only: {"h":"...","body":["...","..."]}\nFACTS:\n' + JSON.stringify(facts) }] }) });
    const j = await r.json(), txt = (j.content || []).map(c => c.text || '').join(''), o = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
    if (!o || typeof o.h !== 'string' || !Array.isArray(o.body) || !o.body.length || o.body.length > 5) return null;
    const allowed = new Set((JSON.stringify(facts).match(/\d+/g) || [])), out = o.h + ' ' + o.body.join(' ');
    if ((out.match(/\d+/g) || []).some(n => !allowed.has(n))) return null;   // an invented number: reject
    if (/["“”]/.test(o.body.join(' '))) return null;                 // no quotes
    return { h: o.h.slice(0, 160), body: o.body.map(x => String(x).slice(0, 700)) };
  } catch { return null; }
}
async function newsroomRun(live) {
  let made = 0, polished = 0; const now = Date.now();
  for (const m of live.matches || []) {
    const when = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(m.time || '') ? m.time : (m.time || '') + 'Z');
    if (!when) continue;
    const ended = m.ended, soon = !m.started && when > now - 36e5 && when < now + 24 * 36e5;
    if (!ended && !soon) continue;
    if (ended && now - when > 48 * 36e5) continue;
    const day = istDate(when), P = db.papers[day] = db.papers[day] || { world: [], sh: [] }; P.news = P.news || [];
    if (ended) { const pi = P.news.findIndex(x => x.id === 'n-' + m.id + '-p'); if (pi >= 0) P.news.splice(pi, 1); }
    const id = 'n-' + m.id + (ended ? '-r' : '-p'), old = P.news.find(x => x.id === id);
    const a = ended ? writeResult(m) : writePreview(m); if (!a) continue;
    if (old && old.sub === a.sub && old.card && old.card.res === a.card.res && (old.ai || !NEWS_AI_KEY || polished >= 6)) continue;
    if (polished < 6) { const p = await aiPolish(a); if (p) { a.h = p.h; a.body = p.body; a.ai = true; polished++; } }
    const i = P.news.findIndex(x => x.id === id); if (i < 0) { P.news.push(a); made++; } else P.news[i] = a;
  }
  return { made, polished };
}


// ---- Server status for the admin: which services are really switched on, and the last real error from the email/SMS provider ----
function svcStatus() {
  const emailKey = EMAIL_PROVIDER === 'resend' ? !!E.RESEND_API_KEY : EMAIL_PROVIDER === 'brevo' ? !!E.BREVO_API_KEY : EMAIL_PROVIDER === 'smtp' ? !!(E.SMTP_USER && E.SMTP_PASS) : false;
  const smsKey = SMS_PROVIDER === 'msg91' ? !!(E.MSG91_AUTHKEY && E.MSG91_TEMPLATE_ID) : SMS_PROVIDER === 'textbee' ? !!(E.TEXTBEE_API_KEY && E.TEXTBEE_DEVICE_ID) : false;
  const need = (p, ok, names) => p === 'console' ? 'Not switched on: set ' + names.join(' / ') : ok ? '' : 'Provider chosen but its key is missing';
  return {
    email: { provider: EMAIL_PROVIDER, ready: emailKey, from: EMAIL_PROVIDER === 'console' ? '' : EMAIL_FROM, problem: need(EMAIL_PROVIDER, emailKey, ['EMAIL_PROVIDER=brevo + BREVO_API_KEY + EMAIL_FROM (works on Render free)', 'EMAIL_PROVIDER=resend + RESEND_API_KEY (needs your own domain)', 'EMAIL_PROVIDER=smtp + SMTP_USER + SMTP_PASS (Render free blocks SMTP)']), last: svcLast.email },
    sms: { provider: SMS_PROVIDER, ready: smsKey, sent: db.smsSent || 0, cap: SMS_TOTAL_BUDGET || 0, problem: need(SMS_PROVIDER, smsKey, ['SMS_PROVIDER=textbee + TEXTBEE_API_KEY + TEXTBEE_DEVICE_ID', 'SMS_PROVIDER=msg91 + MSG91_AUTHKEY + MSG91_TEMPLATE_ID']), last: svcLast.sms },
    live: { ready: !!(CRIC_KEY || SM), provider: SM && CRIC_KEY ? 'cricketdata + sportmonks' : SM ? 'sportmonks' : 'cricketdata', problem: (CRIC_KEY || SM) ? '' : 'Set CRIC_API_KEY (CricketData) or SPORTMONKS_TOKEN (Sportmonks)' },
    ai: { ready: !!NEWS_AI_KEY, model: NEWS_AI_KEY ? NEWS_AI_MODEL : '', problem: NEWS_AI_KEY ? '' : 'Optional: set ANTHROPIC_API_KEY for AI-polished articles (articles are still written without it)' },
    history: { autoimport: E.HISTORY_AUTOIMPORT !== '0' },
    recent: { enabled: E.RECENT_OPEN_DATA !== '0', ...recent.status() },
    tracker: { enabled: E.TRACKER !== '0', seconds: TRACK_SECONDS, maxMatches: TRACK_MAX, callsToday: trackStat.calls, dailyBudget: TRACK_DAILY, saved: Object.keys(db.track).length, note: trackStat.note }
  };
}
// Home carousel: one fixture per provider-identified series; no guessed series IDs.
routes['GET /api/home-series'] = async () => {
  const feed = await liveMatches(), now = Date.now();
  const priority = m => { if(m.started&&!m.ended&&!/\b(?:won by|beat|defeated|match ended|result)\b/i.test(m.status||''))return [0,0]; const when=Date.parse(m.time||m.date||'')||Infinity; if(!m.ended&&when>=now)return [1,when]; if(m.ended)return [2,-when]; return [3,when]; };
  const compare=(a,b)=>{const x=priority(a),y=priority(b);return x[0]-y[0]||x[1]-y[1]};
  const groups=new Map();
  for(const m of feed.matches||[]){const parts=String(m.name||'').split(',').map(x=>x.trim()).filter(Boolean);const tail=parts.length>=3?parts.slice(-2).join(' ').toLowerCase().replace(/\b(?:1st|2nd|3rd|[0-9]+th)\s+(?:t20i?|odi|test|match)\b/g,'').replace(/\s+/g,' ').trim():'';const key=m.seriesId?'series:'+m.seriesId:tail?'name:'+tail:'match:'+m.id;const prev=groups.get(key);if(!prev||compare(m,prev)<0)groups.set(key,m)}
  return [200,{ok:true,matches:[...groups.values()].sort(compare),totalSeries:groups.size,updated:feed.updated,stale:!!feed.stale}];
};

// ---- Who is watching what: anonymous viewer pings (match id + random device id), counted over a sliding 3-minute window. Used only to rank matches on the home list.
const viewMap = new Map();
const viewPrune = () => { const cut = Date.now() - 3 * 60e3; for (const [id, m] of viewMap) { for (const [v, t] of m) if (t < cut) m.delete(v); if (!m.size) viewMap.delete(id); } };
routes['POST /api/view'] = async (req, body, ip) => {
  const id = String(body.id || '').slice(0, 80), vid = String(body.vid || '').replace(/[^\w-]/g, '').slice(0, 40);
  if (!id || !vid || /^local-/.test(id)) return [400, { ok: false, error: 'id and vid are required' }];
  if (limited('view:' + vid, 8, 60e3) || limited('viewip:' + ip, 60, 60e3)) return [429, { ok: false, error: 'Too many pings' }];
  if (viewMap.size > 5000 && !viewMap.has(id)) viewPrune();
  if (viewMap.size > 5000 && !viewMap.has(id)) return [200, { ok: true }];
  (viewMap.get(id) || viewMap.set(id, new Map()).get(id)).set(vid, Date.now());
  return [200, { ok: true }];
};
routes['GET /api/viewers'] = async () => {
  viewPrune(); const v = {}; for (const [id, m] of viewMap) v[id] = m.size;
  return [200, { ok: true, windowSeconds: 180, v }];
};
routes['GET /api/geo'] = async (req) => {   // viewer's country from the edge header (Render/Cloudflare), so the home list can put their country's matches first without a third-party lookup
  const iso = String(req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'] || '').toUpperCase();
  return [200, { ok: true, iso: /^[A-Z]{2}$/.test(iso) && iso !== 'XX' && iso !== 'T1' ? iso : '' }];
};
// Match desk: when the data provider sends no batters/bowler, an admin or scorer can enter them for everyone. The app uses them only while the provider scorecard has none, so provider data takes over automatically.
routes['GET /api/desk'] = async (req, body) => {
  const id = String(body.id || '').slice(0, 64); if (!/^[\w-]{1,64}$/.test(id)) return [400, { ok: false, error: 'Bad id' }];
  const d = (db.shared.desk || {})[id]; return [200, { ok: true, item: d && Date.now() - d.t < 12 * 3600e3 ? d : null }];
};
routes['PUT /api/desk'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone); if (!['admin', 'scorer'].includes(u.role)) return [403, { ok: false, error: 'Only an admin or scorer can set the batters and bowler' }];
  const id = String(body.id || '').slice(0, 64); if (!/^[\w-]{1,64}$/.test(id)) return [400, { ok: false, error: 'Bad id' }];
  const nm = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40), nn = v => { const x = Math.floor(+v); return Number.isFinite(x) && x >= 0 && x < 1000 ? x : 0; };
  const bat = b => b && nm(b.n) ? { n: nm(b.n), r: nn(b.r), b: nn(b.b) } : null, bw = b => b && nm(b.n) ? { n: nm(b.n), o: String(b.o || '0').replace(/[^\d.]/g, '').slice(0, 5) || '0', m: nn(b.m), r: nn(b.r), w: nn(b.w) } : null;
  const item = { id, t: Date.now(), by: String(u.nick || u.name || 'Desk').slice(0, 30), inn: nn(body.inn), w: nn(body.w), runs: nn(body.runs), s: bat(body.s), n: bat(body.n), bw: bw(body.bw) };
  if (!item.s && !item.n && !item.bw) return [400, { ok: false, error: 'Enter at least one batter or the bowler' }];
  (db.shared.desk = db.shared.desk || {})[id] = item; saveDb(); return [200, { ok: true, item }];
};
// Ground registry: GPS-registered grounds. No two grounds within 200 m of each other; an owner can claim, rename and read the match records of their ground.
const GR_NEAR = 200;
const grKm = (a, b, c, d) => { const R = 6371000, r = x => x * Math.PI / 180, dl = r(c - a), dg = r(d - b), h = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };   // metres
const grBag = () => (db.shared.grounds = db.shared.grounds || {});
const GR_PITCH = ['Turf', 'Black soil', 'Red soil', 'Matting', 'Cement', 'Astro turf', 'Synthetic', 'Dry mud', 'Mixed'];
const grPitches = body => { const a = Array.isArray(body.pitches) ? body.pitches : (body.pitch ? [body.pitch] : []); return [...new Set(a.map(String))].filter(x => GR_PITCH.includes(x)).slice(0, 4); };
const grPub = (g, d) => ({ id: g.id, name: g.name, city: g.city || '', pitch: g.pitch || '', pitches: g.pitches && g.pitches.length ? g.pitches : (g.pitch ? [g.pitch] : []), fac: g.fac || '', lat: g.lat, lng: g.lng, owned: !!g.owner, owner: g.ownerName || '', by: g.byName || '', matches: (g.recs || []).length, photos: (g.photos || []).length, rating: grAvg(g), reviews: (g.revs || []).length, dist: d == null ? undefined : Math.round(d) });
const grAvg = g => { const r = g.revs || []; return r.length ? Math.round(r.reduce((a, x) => a + x.stars, 0) / r.length * 10) / 10 : 0; };
const grNm = v => String(v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const grUser = req => { const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone]; if (u) promote(u, phone); return u ? { phone, u } : null; };
const grLL = b => { const lat = +b.lat, lng = +b.lng; return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : null; };
// Player face photos uploaded by an admin (never scraped). Shown on the 3D player's head and player card in the virtual match. One small JPEG per player name.
const faceKey = n => String(n || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
routes['POST /api/faces'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can add player photos' }];
  const k = faceKey(body.name); if (k.length < 2) return [400, { ok: false, error: 'Give the player name' }];
  const img = String(body.img || ''); if (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(img)) return [400, { ok: false, error: 'Send a JPEG photo' }];
  if (img.length > 90000) return [413, { ok: false, error: 'Photo is too large, try a smaller one' }];
  db.faces = db.faces || {}; if (!db.faces[k] && Object.keys(db.faces).length >= 600) return [409, { ok: false, error: 'Photo limit reached' }];
  db.faces[k] = { img, name: String(body.name).slice(0, 60), t: Date.now(), by: s.phone }; saveDb(); return [200, { ok: true, n: Object.keys(db.faces).length }];
};
routes['POST /api/faces/delete'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can remove player photos' }];
  if (db.faces) delete db.faces[faceKey(body.name)]; saveDb(); return [200, { ok: true }];
};
routes['GET /api/faces'] = async (req, body) => {
  const out = {}; String(body.names || '').split('|').slice(0, 60).forEach(n => { const k = faceKey(n), f = db.faces && db.faces[k]; if (f) out[k] = f.img; });
  return [200, { ok: true, faces: out }];
};
// AI-generated player avatars. The image comes from our own GPU worker (gpu-worker/, open-source models we run ourselves) or is uploaded by an admin. One image per player name, shown on cards, Profile avatar and the match screen.
const AV_MAX = 380000, avOk = i => /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(i) && i.length <= AV_MAX;
const avPut = (name, img, by) => { const k = faceKey(name); db.avatars = db.avatars || {}; if (!db.avatars[k] && Object.keys(db.avatars).length >= 300) return false; db.avatars[k] = { img, name: String(name).slice(0, 60), t: Date.now(), by }; saveDb(); return true; };
routes['POST /api/avatars/save'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can add avatars' }];
  if (faceKey(body.name).length < 2) return [400, { ok: false, error: 'Give the player name' }];
  const img = String(body.img || ''); if (!avOk(img)) return [400, { ok: false, error: 'Send a PNG, WebP or JPEG image under about 280 KB' }];
  return avPut(body.name, img, s.phone) ? [200, { ok: true }] : [409, { ok: false, error: 'Avatar limit reached' }];
};
routes['POST /api/avatars/generate'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can generate avatars' }];
  if (faceKey(body.name).length < 2) return [400, { ok: false, error: 'Give the player name' }];
  const url = process.env.AVATAR_GPU_URL; if (!url) return [503, { ok: false, error: 'The avatar GPU worker is not connected yet (set AVATAR_GPU_URL and AVATAR_GPU_KEY)' }];
  const photo = String(body.photo || ''); if (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(photo) || photo.length > 90000) return [400, { ok: false, error: 'Send the profile photo as a small JPEG' }];
  try {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 150000);
    const r = await fetch(url.replace(/\/$/, '') + '/generate', { method: 'POST', signal: ac.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (process.env.AVATAR_GPU_KEY || '') }, body: JSON.stringify({ photo, colour: String(body.colour || '').slice(0, 20), team: String(body.team || '').slice(0, 40), name: String(body.name).slice(0, 60) }) });
    clearTimeout(tm); const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.img || !avOk(String(j.img))) return [502, { ok: false, error: (j && j.error) || 'The GPU worker did not return an avatar' }];
    return avPut(body.name, j.img, s.phone) ? [200, { ok: true, img: j.img }] : [409, { ok: false, error: 'Avatar limit reached' }];
  } catch (e) { return [504, { ok: false, error: 'The GPU worker did not answer in time' }]; }
};
// Batch mode for a GPU that cannot be reached from outside (e.g. a free Lightning AI Studio): an admin queues players here, the Studio runs gpu-worker/batch.py, which reads the queue and pushes finished avatars back, both authenticated with the shared AVATAR_GPU_KEY.
// Graphics control API (Flowics-style operator control): external tools queue graphics per stream key, the overlay polls them.
const GFX = new Map();
const gfxOk = k => /^[A-Za-z0-9_-]{8,64}$/.test(String(k || ''));
const gfxStr = (v, n) => String(v == null ? '' : v).slice(0, n);
const gfxData = d => {
  const o = {}; if (!d || typeof d !== 'object') return o;
  for (const f of ['title', 'sub', 'sub2', 'n', 'num', 'word', 'label', 'team', 'vs', 'head']) if (d[f] != null) o[f] = gfxStr(d[f], 80);
  if (d.photo && /^https:\/\//.test(String(d.photo)) && String(d.photo).length < 500) o.photo = String(d.photo);
  if (Array.isArray(d.cols)) o.cols = d.cols.slice(0, 6).map(c => [gfxStr(c && c[0], 12), gfxStr(c && c[1], 16)]);
  if (Array.isArray(d.rows)) o.rows = d.rows.slice(0, 8).map(r => ({ n: gfxStr(r && r.n, 40), v: gfxStr(r && r.v, 16), sub: gfxStr(r && r.sub, 40) }));
  return o;
};
routes['POST /api/gfx/take'] = routes['GET /api/gfx/take'] = async (req, body) => {
  const k = String(body.k || ''), kind = String(body.kind || '');
  if (!gfxOk(k)) return [403, { ok: false, error: 'Bad key' }];
  if (!/^[a-z0-9_]{2,24}$/.test(kind)) return [400, { ok: false, error: 'Bad kind' }];
  let q = GFX.get(k); if (!q) { if (GFX.size > 500) GFX.delete(GFX.keys().next().value); q = { seq: 0, items: [], hits: [] }; GFX.set(k, q); }
  const now = Date.now(); q.hits = q.hits.filter(t => now - t < 10000); if (q.hits.length >= 20) return [429, { ok: false, error: 'Too fast' }]; q.hits.push(now);
  let data = body.data; if (typeof data === 'string') { try { data = JSON.parse(data); } catch { data = {}; } }
  if (!data || typeof data !== 'object') data = {}; for (const f of ['title', 'sub', 'sub2', 'n', 'num', 'word', 'label']) if (body[f] != null && data[f] == null) data[f] = body[f];
  q.items.push({ id: ++q.seq, kind, data: gfxData(data), style: /^\d{1,2}-\d{1,2}-\d-\d$/.test(String(body.style || '')) ? String(body.style) : '', t: now });
  q.items = q.items.filter(i => now - i.t < 120000).slice(-30);
  return [200, { ok: true, id: q.seq }];
};
routes['GET /api/gfx/poll'] = async (req, body) => {
  const k = String(body.k || ''); if (!gfxOk(k)) return [403, { ok: false }];
  const q = GFX.get(k) || { seq: 0, items: [] }, after = body.after === '' || body.after == null ? null : +body.after;
  return [200, { ok: true, seq: q.seq, items: after == null ? [] : q.items.filter(i => i.id > after) }];
};
// ---- My avatar (profile): the user takes a selfie or uploads a photo; we keep a recipe for his own 3D body (skin and hair from the photo, build from his
//      role) and queue the photo for the free GPU worker, which makes the stylised portrait. The photo itself is only kept until the GPU has used it.
const hexOk = h => /^#[0-9a-f]{6}$/i.test(String(h || ''));
const mixHex = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
routes['POST /api/my-avatar'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please log in first' }];
  const name = String(s.u.name || s.u.nick || '').trim(); if (faceKey(name).length < 2) return [400, { ok: false, error: 'Add your name in your profile first' }];
  { const cur = (db.player3d || {})[faceKey(name)]; if (cur && cur.locked && body.remake !== true) return [409, { ok: false, locked: true, error: 'Your avatar is locked. Tap "Make again" to build a new one.' }]; }   // made once, kept: no rebuild unless he asks
  const fk = faceKey(name), role = String(body.role || '').slice(0, 30), style = String(body.style || '').slice(0, 40), born = String(body.born || s.u.dob || '').slice(0, 20);
  const p = P3D.buildParams(name, { country: String(body.country || s.u.country || 'India').slice(0, 40), role, style, born });
  if (hexOk(body.skin)) { const sk = String(body.skin); if (lum(sk) < 0.16) { p.skin = 'young_african_male'; p.skinTint = '#ffffff'; p.african = 0.85; p.caucasian = 0.15; } else { p.skin = 'young_caucasian_male'; p.skinTint = mixHex(sk, '#ffffff', 0.25); } }   // skin from his own photo
  if (hexOk(body.hair)) p.hairTint = mixHex(String(body.hair), '#000000', 0.15);
  if (/^(short0[1-4]|buzz|afro01|cornrows|bob0[12]|braid01|long01|ponytail01|culturalibre_hair_0[125]|elvs_(double_mh_braid|french_braid_variation|reverse_french_braid_bun)|rehmanpolanski_hair_bun_brown|toigo_(blunt|curled_under|inverted)_bob(_with_bangs)?)$/.test(String(body.hairStyle || ''))) p.hair = String(body.hairStyle);   // hair style read from his photo (or chosen)
  if (body.woman === true || body.woman === 'true') { p.gender = 0; p.modifiers = {}; p.skin = p.skin.replace(/_male$/, '_female'); p.muscle = Math.min(p.muscle, 0.5); }
  p.guessed = false; p.own = true;
  db.player3d ||= {}; db.player3d[fk] = { params: p, name, at: Date.now(), locked: false, own: { woman: p.gender === 0, hairStyle: p.hair, number: String(body.number || '').replace(/\D/g, '').slice(0, 2), shirt: String(body.shirt || name).slice(0, 14), role } };
  const fc = String(body.face || '');   // aligned face crop (eyes found on the phone) -> painted onto the 3D head
  if (/^data:image\/jpeg;base64,/.test(fc) && fc.length <= 160000) { db.faceTex ||= {}; db.faceTex[fk] = { img: fc, t: Date.now(), ...(faceFitOf(body.faceFit) ? { fit: faceFitOf(body.faceFit) } : {}) }; }
  else if (body.removeFace && db.faceTex) delete db.faceTex[fk];
  let queued = false; const ph = String(body.photo || '');
  if (!fc && /^data:image\/jpeg;base64,/.test(ph) && ph.length <= 90000) { db.avatarQueue ||= {}; db.avatarQueue[fk] = { name: name.slice(0, 60), photo: ph, team: 'Scoring Heroes', colour: '#c8102e' }; if (db.avatars) delete db.avatars[fk]; queued = true; }
  saveDb(); return [200, { ok: true, name, queued, glb: '/api/player-3d?name=' + encodeURIComponent(name) }];
};
// Face agent: an admin's browser finds the face in a player's licensed photo (same crop as the selfie flow) and saves it once,
// so every viewer sees that player with his own face. A player's own selfie face is never replaced.
const faceFitOf = x => { const n = k => +(x && x[k]); return x && [n('cw'), n('jw'), n('ch')].every(Number.isFinite) && n('cw') > 0.2 && n('cw') < 0.7 && n('jw') > 0.15 && n('jw') < 0.6 && n('ch') > 0.75 && n('ch') < 1.2 ? { cw: n('cw'), jw: n('jw'), ch: n('ch') } : null; };   // face outline read on the phone (shface.js)
routes['POST /api/avatar-face'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  const name = String(body.name || '').trim().slice(0, 80), fk = faceKey(name), img = String(body.img || '');
  if (!name || !/^data:image\/jpeg;base64,/.test(img) || img.length > 160000) return [400, { ok: false, error: 'Bad face' }];
  const own = (db.player3d || {})[fk]; if (own && own.params && own.params.own && db.faceTex && db.faceTex[fk]) return [200, { ok: true, kept: 'own' }];
  if (db.faceTex && db.faceTex[fk] && db.faceTex[fk].locked) return [200, { ok: true, kept: 'locked' }];   // a face the admin checked in 3D and locked is never replaced (unlock first)
  db.faceTex ||= {}; db.faceTex[fk] = { img, ...(body.scan ? { scan: 1 } : {}), t: Date.now(), by: body.by === 'admin' ? 'admin' : 'agent', ...(faceFitOf(body.fit) ? { fit: faceFitOf(body.fit) } : {}) }; saveDb(); return [200, { ok: true }];
};
routes['GET /api/avatar-face/todo'] = async (req, body, ip) => {   // whole squad of a match: players with no saved face yet (own selfies and 3D portraits are left alone)
  const id = String(body.id || ''); if (!/^(sm)?[0-9a-z-]{1,40}$/i.test(id)) return [400, { ok: false }];
  if (limited('facetodo:' + ip, 60, 36e5)) return [429, { ok: false }];
  let names = new Map(); try { const r = await routes['GET /api/cric']({ headers: {}, socket: {}, url: '/api/cric' }, { ep: 'match_squad', id }, 'face-agent'); names = ppSquadNames(Array.isArray(r) ? r[1] : r); } catch {}
  const todo = [...names.keys()].filter(n => { const fk = faceKey(n); return !(db.faceTex && db.faceTex[fk]) && !(db.avatars && db.avatars[fk]) && !((db.player3d || {})[fk] && db.player3d[fk].params && db.player3d[fk].params.own); });
  return [200, { ok: true, players: names.size, todo }];
};
routes['GET /api/avatar-face/has'] = async (req, body) => {
  const names = String(body.names || '').split('|').map(x => x.trim()).filter(Boolean).slice(0, 40);
  return [200, { ok: true, has: names.filter(n => db.faceTex && db.faceTex[faceKey(n)]), locked: names.filter(n => db.faceTex && db.faceTex[faceKey(n)] && db.faceTex[faceKey(n)].locked) }];
};
// face check: the admin looks at the face on the 3D player; if it is right he locks it (kept for ever), if not he scans again
routes['POST /api/avatar-face/lock'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  const k = faceKey(String(body.name || '').trim().slice(0, 80)), f = db.faceTex && db.faceTex[k];
  if (!f) return [404, { ok: false, error: 'No face saved for this player yet' }];
  const id = playerKey(body.playerId), binding = Boolean(body.playerId);
  if (binding && !id) return [400, { ok:false, error:'A stable provider player ID is required' }];
  if (body.lock === false) {
    delete f.locked;
    for (const [id, ref] of Object.entries(db.faceByPlayerId || {})) if (ref.record === k) delete db.faceByPlayerId[id];
  } else {
    const old={locked:f.locked,lockedAt:f.lockedAt,lockedBy:f.lockedBy};
    f.locked = 1; f.lockedAt = Date.now(); f.lockedBy = s.phone;
    if (binding && !lockFace(db,id,k)) {
      for (const [field,value] of Object.entries(old)) if (value === undefined) delete f[field]; else f[field]=value;
      return [409, {ok:false,error:'This face already belongs to another player ID. Check the correct squad record.'}];
    }
  }
  saveDb(); return [200, { ok:true, locked:!!f.locked, playerId:binding&&lookupFace(db,id)?id:null }];

};
// Motion Studio: actions recorded on a phone (bowling, batting, fielding, any sport) turned into 3D motion in the admin's browser
const MOTIONS = createMotionLibrary({ db: () => db, save: () => saveDb(), neon: (...a) => neon(...a), neonOk: () => neonOk, dataFile: DATA_FILE });
routes['GET /api/motions'] = async (req, body) => [200, { ok: true, motions: MOTIONS.list({ sport: body.sport, kind: body.kind, game: body.game }) }];
routes['GET /api/motions/one'] = async (req, body) => { const m = await MOTIONS.getOne(String(body.id || '')); return m ? [200, { ok: true, motion: m }] : [404, { ok: false, error: 'No such action' }]; };
routes['POST /api/motions'] = async (req, body, ip) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  if (limited('motsave:' + s.phone, 120, 36e5)) return [429, { ok: false, error: 'Too many saves, slow down' }];
  const r = await MOTIONS.saveOne(body, s.phone); return r.error ? [400, { ok: false, error: r.error }] : [200, r];
};
routes['POST /api/motions/update'] = async (req, body) => {   // rename / change what an action is used for, without re-recording
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  const m = (db.motions || {})[String(body.id || '')]; if (!m) return [404, { ok: false, error: 'No such action' }];
  if (typeof body.game === 'boolean') m.game = body.game; if (body.player != null) m.player = String(body.player).replace(/[<>\u0000-\u001f]/g, '').slice(0, 60); if (body.name) m.name = String(body.name).replace(/[<>\u0000-\u001f]/g, '').slice(0, 60) || m.name;
  saveDb(); return [200, { ok: true, motion: m }];
};
routes['POST /api/motions/delete'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  return (await MOTIONS.remove(String(body.id || ''))) ? [200, { ok: true }] : [404, { ok: false, error: 'No such action' }];
};
// the finished avatar's portrait (arms crossed, in the kit) becomes his picture everywhere and locks the avatar
routes['POST /api/my-avatar/dp'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please log in first' }];
  const name = String(s.u.name || s.u.nick || '').trim(), fk = faceKey(name), rec = (db.player3d || {})[fk], img = String(body.img || '');
  if (!rec || !rec.params || !rec.params.own) return [400, { ok: false, error: 'Make your avatar first' }];
  if (!/^data:image\/jpeg;base64,/.test(img) || img.length > 160000) return [400, { ok: false, error: 'Bad picture' }];
  db.avatars ||= {}; db.avatars[fk] = { img, name: name.slice(0, 60), t: Date.now(), by: '3d' };
  rec.locked = true; rec.lockedAt = Date.now(); if (db.avatarQueue) delete db.avatarQueue[fk];
  saveDb(); return [200, { ok: true, locked: true }];
};
// SH AVATAR STUDIO: free local portraits for profile pictures (see avatar-studio.mjs)
routes['POST /api/studio/portrait'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please log in first' }];
  if (limited('studio:' + s.phone, 40, 36e5)) return [429, { ok: false, error: 'Too many pictures this hour, try again later' }];
  try { const { fromDataUrl, portrait, kit, KITS } = await import('./avatar-studio.mjs'); let img = await portrait(fromDataUrl(body.img), { style: body.style, light: body.light });
    const kc = KITS[body.kit]; if (kc || body.crest) img = await kit(img, { colour: kc ? '#' + kc.map(v => v.toString(16).padStart(2, '0')).join('') : '', left: path.join(HERE_DIR(), 'public/sh-icon.png') });   // jersey in the chosen colour, SH crest on the chest
    return [200, { ok: true, img }]; }
  catch (e) { return [400, { ok: false, error: String(e.message || 'Could not make the portrait') }]; }
};
routes['POST /api/studio/set-dp'] = async (req, body) => {   // the reviewed studio portrait becomes his profile picture everywhere (cards, profile, match screen)
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please log in first' }];
  const name = String(s.u.name || s.u.nick || '').trim(), fk = faceKey(name), img = String(body.img || '');
  if (fk.length < 2) return [400, { ok: false, error: 'Add your name in your profile first' }];
  if (!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > AV_MAX) return [400, { ok: false, error: 'Bad picture' }];
  db.avatars ||= {}; db.avatars[fk] = { img, name: name.slice(0, 60), t: Date.now(), by: 'studio' }; saveDb(); return [200, { ok: true }];
};
routes['POST /api/studio/sheet'] = async (req, body) => {   // admin: one 4x4 sheet -> 15 player portraits to assign
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  try { const { fromDataUrl, sheet } = await import('./avatar-studio.mjs'); return [200, { ok: true, tiles: await sheet(fromDataUrl(body.img, 12 * 1024 * 1024)) }]; }
  catch (e) { return [400, { ok: false, error: String(e.message || 'Could not cut the sheet') }]; }
};
// AUTO AVATARS: every player whose data feed has a real (licensed, credited) photo gets an Avatar Studio portrait made from it once,
// then locked: it is never remade (an admin photo or a studio DP still wins). Stored as small WebP files beside the database, not in it.
const AUTO_DIR = path.join(path.dirname(path.resolve(DATA_FILE)), 'auto-avatars');
const autoAvFile = fk => path.join(AUTO_DIR, fk.replace(/[^a-z0-9-]/g, '').slice(0, 80) + '.webp');
const autoAvQueue = new Map();
// a locked auto avatar counts only while its file is there (the free server's disk is wiped on a redeploy): then it is made again
// from the same photo, so the player keeps the same picture.
// Auto DPs use only photos whose licence allows reuse AND changes (CC BY, CC BY-SA, CC0, public domain, GODL-India; never NC or ND),
// with a named author (or no author needed: CC0 / public domain). The credit is kept and shown with the DP.
const AV_LIC_OK = c => { const l = String((c && c.license) || ''); if (!/^(CC BY(?:-SA)?(?: \d(?:\.\d)?)?|CC0(?: 1\.0)?|Public domain|PD|GODL-India)\b/i.test(l) || /\b(NC|ND)\b/i.test(l)) return false;
  return /^(CC0|Public domain|PD)/i.test(l) || !!String(c.artist || '').trim() && !/^unknown author$/i.test(String(c.artist).trim()); };
// A DP must show a face: the head area of the photo's crop must be mostly a person (skin at least 18%) and not mostly grass,
// so a wide ground or action shot is turned down and the player keeps the SH avatar until an admin adds a photo.
async function avFaceOk(bytes) {
  const sharp = (await import('sharp')).default;
  const { data, info } = await sharp(bytes).rotate().resize(128, 128, { fit: 'cover', position: sharp.strategy.attention }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let skin = 0, grass = 0, n = 0;
  for (let y = 8; y < 96; y++) for (let x = 24; x < 104; x++) { const i = (y * 128 + x) * info.channels, r = data[i], g = data[i + 1], b = data[i + 2];
    const cr = .5 * r - .4187 * g - .0813 * b + 128, cb = -.1687 * r - .3313 * g + .5 * b + 128; n++; if (cr > 136 && cr < 180 && cb > 80 && cb < 132 && r > 45 && r > b) skin++;
    if (g > r + 12 && g > b + 12) grass++; }
  return skin / n >= 0.18 && grass / n < 0.45;   // headshots score 0.45-0.6 skin; a ground shot is mostly grass
}
const autoAvHas = fk => !!(db.autoAv && db.autoAv[fk]) && fs.existsSync(autoAvFile(fk));
function autoAvNote(squads) {
  const real = new Set(YKP.photoCredits().map(([n]) => n));
  for (const t of squads || []) for (const p of t.players || []) {
    const fk = faceKey(p.name); if (fk.length < 2) continue;
    if ((db.faces && db.faces[fk]) || (db.avatars && db.avatars[fk]) || autoAvHas(fk) || autoAvQueue.has(fk)) continue;
    const sk = (db.autoAvSkip || {})[fk]; if (sk && Date.now() - sk.t < 30 * 864e5) continue;   // photo turned down lately (no face, or licence not clear)
    const ag = (db.ppAgent || {})[fk]; if (ag && !ag.ok && Date.now() - ag.at < 3 * 864e5 && !(p.playerImg && real.has(p.name))) continue;   // no free photo found lately
    // the feed's own credited photo when it has one, otherwise the photo agent's free licensed photo (Wikimedia Commons)
    if (autoAvQueue.size < 600) autoAvQueue.set(fk, { name: p.name, url: p.playerImg && real.has(p.name) ? p.playerImg : '', team: t.teamName || '' });
  }
}
let autoAvSwept = false;
async function autoAvSweep() {   // DPs made before these checks: drop any whose photo has no face or no clear reusable licence
  autoAvSwept = true; let dropped = 0;
  for (const [fk, v] of Object.entries(db.autoAv || {})) {
    let ok = !v.credit || AV_LIC_OK({ artist: String(v.credit.credit || '').split(',')[0].trim(), ...v.credit });
    if (ok && v.src === 'photo-agent') { const rec = await ppGet(v.name).catch(() => null); if (rec && rec.ok && rec.bytes) ok = await avFaceOk(rec.bytes).catch(() => true); }
    if (!ok) { delete db.autoAv[fk]; try { fs.unlinkSync(autoAvFile(fk)); } catch {} db.autoAvSkip ||= {}; db.autoAvSkip[fk] = { why: 'checked again: no face or licence not clear', t: Date.now() }; dropped++; }
  }
  if (dropped) saveDb();
}
async function autoAvTick() {
  if (!autoAvSwept) await autoAvSweep().catch(() => {});
  if (!autoAvQueue.size) {   // look at the squads of the current matches for new players
    let d = null; try { d = await YKP.liveMatches(); } catch {}
    for (const m of (Array.isArray(d) ? d : (d && d.matches) || []).slice(0, 12)) { let sq = thumbStarCache.get(m.id); if (!sq) { try { sq = await YKP.squad(m.id); } catch { sq = null; } if (sq) thumbStarCache.set(m.id, sq); } autoAvNote(sq); }
  }
  const { portrait, kit } = await import('./avatar-studio.mjs'), sharp = (await import('sharp')).default;
  for (const [fk, job] of [...autoAvQueue.entries()].slice(0, 10)) {
    autoAvQueue.delete(fk);
    try {
      let raw = null, credit = null;
      if (job.url) { const r = await fetch(job.url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'ScoringHeroes/1.1' } }); if (!r.ok) continue; raw = Buffer.from(await r.arrayBuffer()); }
      else { const rec = await ppGet(job.name); if (!rec || !rec.ok || !rec.bytes) continue; raw = rec.bytes; const ag = (db.ppAgent || {})[fk] || {}; credit = { credit: ag.credit || '', license: ag.license || '', artist: ag.artist || String(ag.credit || '').split(',')[0].trim(), licenseUrl: ag.licenseUrl || '', page: ag.file || ag.page || '' }; }
      if (!credit) { const c = new Map(YKP.photoCredits()).get(job.name); if (c) credit = { credit: c.credit || '', license: c.license || '', artist: String(c.credit || '').split(',')[0].trim(), licenseUrl: c.licenseUrl || '', page: c.page || '' }; }
      if (!raw || raw.length > 6e6) continue;
      const skip = why => { db.autoAvSkip ||= {}; db.autoAvSkip[fk] = { why, t: Date.now() }; saveDb(); };
      if (!credit || !AV_LIC_OK(credit)) { skip('licence or author not clear'); continue; }
      if (!(await avFaceOk(raw).catch(() => false))) { skip('no face in the photo'); continue; }
      let img = null;
      if (E.AVATAR_AI === 'gemini' && job.team) try {   // optional paid HD headshot (official team-photo look), our crests added after
        const { geminiHeadshot, headshotCrests } = await import('./avatar-studio.mjs'), c = reelCol(job.team);
        img = await headshotCrests(await geminiHeadshot(raw, { key: E.GOOGLE_API_KEY || E.GEMINI_API_KEY, model: E.GOOGLE_IMAGE_MODEL, base: E.GOOGLE_API_BASE || undefined, colour: 'team colour', hex: c[0], trim: c[1] }), { left: path.join(HERE_DIR(), 'public/sh-icon.png'), right: logoFor(job.team) || '' });
      } catch { img = null; }
      if (!img) { img = await portrait(raw, { style: 'real', light: 'stadium' });
      if (job.team) try { img = await kit(img, { colour: reelCol(job.team)[0], left: path.join(HERE_DIR(), 'public/sh-icon.png'), right: logoFor(job.team) || '' }); } catch {}   // team-colour jersey, SH crest + team logo on the chest
      }
      const small = await sharp(Buffer.from(img.split(',')[1], 'base64')).resize(256, 256).webp({ quality: 82 }).toBuffer();
      fs.mkdirSync(AUTO_DIR, { recursive: true }); fs.writeFileSync(autoAvFile(fk), small);
      db.autoAv ||= {}; db.autoAv[fk] = { name: job.name, t: (db.autoAv[fk] && db.autoAv[fk].t) || Date.now(), src: job.url || 'photo-agent', ...(credit ? { credit } : {}), locked: 1 }; saveDb();
    } catch {}
  }
}
setTimeout(() => { const run = () => autoAvTick().catch(() => {}); run(); setInterval(run, 2 * 60e3); }, Math.max(1000, +E.AUTO_AV_DELAY_MS || 90e3));
routes['GET /api/auto-avatars'] = async () => [200, { ok: true, made: Object.keys(db.autoAv || {}).length, waiting: autoAvQueue.size }];
// LOCKED DPs: which players have a locked profile picture (admin photo, Avatar Studio DP, or auto avatar), with its time.
// Every screen asks this once and then shows that one picture for the player: profile, squads, scorecards, score bars, 3D intros.
routes['GET /api/dp-index'] = async () => {
  const dp = {};
  for (const bag of [db.autoAv, db.avatars, db.faces]) for (const [k, v] of Object.entries(bag || {})) if (k.length >= 2 && (bag !== db.autoAv || autoAvHas(k))) dp[k] = Math.max(dp[k] || 0, Math.floor((+(v && v.t) || 1) / 1000));
  const cr = {};   // photo credit for DPs made from licensed photos: author, licence, licence link, source page
  for (const [k, v] of Object.entries(db.autoAv || {})) if (dp[k] && v.credit && v.credit.license) cr[k] = { a: String(v.credit.artist || String(v.credit.credit || '').split(',')[0]).slice(0, 60), l: String(v.credit.license).slice(0, 30), u: /^https:\/\//.test(v.credit.licenseUrl || '') ? v.credit.licenseUrl : '', s: /^https:\/\//.test(v.credit.page || '') ? v.credit.page : '' };
  return [200, { ok: true, n: Object.keys(dp).length, dp, cr }];
};
routes['GET /api/my-avatar'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false }];
  const name = String(s.u.name || s.u.nick || '').trim(), fk = faceKey(name), rec = (db.player3d || {})[fk];
  return [200, { ok: true, name, has3d: !!(rec && rec.params && rec.params.own), locked: !!(rec && rec.locked), dp: rec && rec.locked && db.avatars && db.avatars[fk] ? db.avatars[fk].img : null, face: !!(db.faceTex && db.faceTex[fk]), own: rec && rec.own || null, glb: '/api/player-3d?name=' + encodeURIComponent(name), img: (db.avatars && db.avatars[fk] && db.avatars[fk].img) || null, queued: !!(db.avatarQueue && db.avatarQueue[fk]), gpu: !!process.env.AVATAR_GPU_KEY }];
};
const avKey = req => { const k = process.env.AVATAR_GPU_KEY; return !!k && String(req.headers['x-avatar-key'] || '') === k; };
routes['POST /api/avatars/queue'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can queue avatars' }];
  db.avatarQueue = db.avatarQueue || {}; let n = 0;
  (Array.isArray(body.players) ? body.players : []).slice(0, 60).forEach(p => { const k = faceKey(p && p.name); const u = String((p && p.photo) || ''); if (k.length < 2 || !/^https:\/\/[^\s]{4,300}$/.test(u) && !/^data:image\/jpeg;base64,/.test(u)) return; if (db.avatars && db.avatars[k]) return; if (Object.keys(db.avatarQueue).length >= 200) return; db.avatarQueue[k] = { name: String(p.name).slice(0, 60), photo: u.length > 90000 ? '' : u, team: String(p.team || '').slice(0, 40), colour: String(p.colour || '').slice(0, 20) }; n++; });
  saveDb(); return [200, { ok: true, queued: n, total: Object.keys(db.avatarQueue).length }];
};
routes['GET /api/avatars/queue'] = async (req) => { if (!avKey(req)) return [403, { ok: false }]; return [200, { ok: true, players: Object.values(db.avatarQueue || {}) }]; };
routes['POST /api/avatars/push'] = async (req, body) => {
  if (!avKey(req)) return [403, { ok: false }];
  const img = String(body.img || ''); if (faceKey(body.name).length < 2 || !avOk(img)) return [400, { ok: false, error: 'Bad avatar' }];
  if (!avPut(body.name, img, 'gpu')) return [409, { ok: false }]; if (db.avatarQueue) { delete db.avatarQueue[faceKey(body.name)]; saveDb(); } return [200, { ok: true }];
};
routes['POST /api/avatars/delete'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can remove avatars' }];
  if (db.avatars) delete db.avatars[faceKey(body.name)]; saveDb(); return [200, { ok: true }];
};
routes['GET /api/avatars'] = async (req, body) => {
  const out = {}; String(body.names || '').split('|').slice(0, 40).forEach(n => { const k = faceKey(n), f = db.avatars && db.avatars[k]; if (f) out[k] = f.img; });
  return [200, { ok: true, avatars: out }];
};
routes['GET /api/grounds'] = async (req, body) => {
  const p = grLL(body), all = Object.values(grBag());
  if (!p) return [200, { ok: true, items: all.slice(-30).reverse().map(g => grPub(g)) }];
  const r = Math.min(Math.max(+body.r || 5000, 50), 50000);
  const items = all.map(g => [g, grKm(p.lat, p.lng, g.lat, g.lng)]).filter(x => x[1] <= r).sort((a, b) => a[1] - b[1]).slice(0, 30).map(x => grPub(x[0], x[1]));
  return [200, { ok: true, items, within: items.filter(x => x.dist <= GR_NEAR).length }];
};
routes['POST /api/grounds'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('gr:' + s.phone, 20, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const name = grNm(body.name), p = grLL(body); if (name.length < 3) return [400, { ok: false, error: 'Enter the ground name (3+ letters)' }]; if (!p) return [400, { ok: false, error: 'Location is needed: allow GPS and try again' }];
  const clash = Object.values(grBag()).map(g => [g, grKm(p.lat, p.lng, g.lat, g.lng)]).filter(x => x[1] <= GR_NEAR).sort((a, b) => a[1] - b[1])[0];
  if (clash) return [409, { ok: false, error: 'A ground is already registered within 200 m: ' + clash[0].name, existing: grPub(clash[0], clash[1]) }];
  const id = 'g' + crypto.randomBytes(5).toString('hex'), g = { id, name, lat: p.lat, lng: p.lng, by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), t: Date.now(), owner: body.owner ? s.phone : '', ownerName: body.owner ? String(s.u.nick || s.u.name || '').slice(0, 30) : '', recs: [], city: grNm(body.city).slice(0, 40), pitch: grPitches(body)[0] || '', pitches: grPitches(body), fac: grNm(body.fac).slice(0, 120) };
  grBag()[id] = g; saveDb(); return [200, { ok: true, item: grPub(g, 0) }];
};
routes['POST /api/grounds/claim'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  if (g.owner && g.owner !== s.phone && s.u.role !== 'admin') return [409, { ok: false, error: 'This ground already has an owner' }];
  g.owner = s.phone; g.ownerName = String(s.u.nick || s.u.name || '').slice(0, 30); saveDb(); return [200, { ok: true, item: grPub(g) }];
};
routes['PUT /api/grounds'] = async (req, body) => {   // owner (or admin) renames the ground
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  if (g.owner !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Only the ground owner can change this' }];
  const name = grNm(body.name || g.name); if (name.length < 3) return [400, { ok: false, error: 'Enter the ground name (3+ letters)' }];
  if (Object.values(grBag()).some(o => o.id !== g.id && o.name.toLowerCase() === name.toLowerCase() && grKm(o.lat, o.lng, g.lat, g.lng) <= GR_NEAR)) return [409, { ok: false, error: 'Another ground with this name is within 200 m' }];
  g.name = name; if ('city' in body) g.city = grNm(body.city).slice(0, 40); if ('pitch' in body || 'pitches' in body) { g.pitches = grPitches(body); g.pitch = g.pitches[0] || ''; } if ('fac' in body) g.fac = grNm(body.fac).slice(0, 120);
  saveDb(); return [200, { ok: true, item: grPub(g) }];
};
routes['POST /api/grounds/record'] = async (req, body) => {   // a scorer's match played at this ground; the owner reads these
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  const r = body.rec || {}, mid = String(r.mid || '').replace(/[^\w-]/g, '').slice(0, 40); if (!mid) return [400, { ok: false, error: 'Bad match' }];
  const rec = { mid, a: grNm(r.a), b: grNm(r.b), overs: Math.max(0, Math.min(100, Math.floor(+r.overs) || 0)), date: String(r.date || '').slice(0, 10), status: ['live', 'done', 'setup', 'break'].includes(r.status) ? r.status : 'live', result: grNm(r.result).slice(0, 120), score: grNm(r.score).slice(0, 60), by: s.phone, t: Date.now() };
  g.recs = g.recs || []; const i = g.recs.findIndex(x => x.mid === mid); if (i >= 0) { if (g.recs[i].by !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Not your match' }]; g.recs[i] = rec; } else { if (g.recs.length >= 2000) g.recs.shift(); g.recs.push(rec); }
  saveDb(); return [200, { ok: true }];
};
routes['GET /api/grounds/records'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  if (g.owner !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Only the ground owner can read the records' }];
  return [200, { ok: true, name: g.name, items: (g.recs || []).slice().reverse().map(x => ({ mid: x.mid, a: x.a, b: x.b, overs: x.overs, date: x.date, status: x.status, result: x.result, score: x.score })) }];
};

// Ground photos (at least 2 are encouraged before a ground shows as 'complete') and ratings / reviews. One review per account; the owner cannot rate their own ground.
const GR_PH_MAX = 8, GR_PH_BYTES = 260000;
routes['POST /api/grounds/photo'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('grph:' + s.phone, 30, 36e5)) return [429, { ok: false, error: 'Too many uploads, slow down' }];
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  const img = String(body.img || ''); if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(img)) return [400, { ok: false, error: 'Send a JPEG, PNG or WebP photo' }];
  if (img.length > GR_PH_BYTES) return [413, { ok: false, error: 'Photo is too large, try a smaller one' }];
  g.photos = g.photos || []; if (g.photos.length >= GR_PH_MAX) return [409, { ok: false, error: 'This ground already has ' + GR_PH_MAX + ' photos' }];
  const id = 'ph' + crypto.randomBytes(4).toString('hex'); g.photos.push({ id, img, by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), t: Date.now() });
  saveDb(); return [200, { ok: true, id, photos: g.photos.length }];
};
routes['GET /api/grounds/detail'] = async (req, body) => {
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  const me = grUser(req);
  return [200, { ok: true, item: grPub(g), photos: (g.photos || []).map(x => ({ id: x.id, img: x.img, by: x.byName || '', mine: !!(me && me.phone === x.by) })), reviews: (g.revs || []).slice(-30).reverse().map(x => ({ stars: x.stars, text: x.text, by: x.byName, t: x.t, mine: !!(me && me.phone === x.by) })) }];
};
routes['POST /api/grounds/photo/delete'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  const i = (g.photos || []).findIndex(x => x.id === body.pid); if (i < 0) return [404, { ok: false, error: 'Photo not found' }];
  if (g.photos[i].by !== s.phone && g.owner !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Only the uploader, ground owner or admin can remove it' }];
  g.photos.splice(i, 1); saveDb(); return [200, { ok: true }];
};
routes['POST /api/grounds/review'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('grrv:' + s.phone, 20, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const g = grBag()[String(body.id || '')]; if (!g) return [404, { ok: false, error: 'Ground not found' }];
  if (g.owner === s.phone) return [403, { ok: false, error: 'You cannot rate your own ground' }];
  const stars = Math.round(+body.stars); if (!(stars >= 1 && stars <= 5)) return [400, { ok: false, error: 'Choose 1 to 5 stars' }];
  const text = String(body.text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
  g.revs = g.revs || []; const i = g.revs.findIndex(x => x.by === s.phone), r = { stars, text, by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), t: Date.now() };
  if (i >= 0) g.revs[i] = r; else g.revs.push(r);
  saveDb(); return [200, { ok: true, rating: grAvg(g), reviews: g.revs.length }];
};

// Tournament team approval: any signed-in team manager requests to join a published tournament; only the tournament owner (or admin) approves or rejects, with a reason on rejection.
const trBag = () => (db.shared.treq = db.shared.treq || {});
const trTour = id => { const x = (db.shared.tours || {})[String(id || '')]; return x || null; };
const trNm = (v, n) => String(v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
routes['GET /api/tours/info'] = async (req, body) => {
  const x = trTour(body.tid); if (!x) return [404, { ok: false, error: 'Tournament not found. Ask the organiser to share it first.' }];
  const t = (x.data && x.data.t) || x.data || {};
  return [200, { ok: true, tour: { id: String(body.tid), name: trNm(t.name || x.name, 80), organizer: x.ownerName || '', overs: t.overs || '', city: trNm(t.city || t.venue, 40), teams: Array.isArray(t.teams) ? t.teams.length : 0, fee: /^py[0-9a-f]{10}$/.test(String(t.feeCharge || '')) ? t.feeCharge : '' } }];
};
routes['POST /api/tours/join'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('trj:' + s.phone, 20, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const x = trTour(body.tid); if (!x) return [404, { ok: false, error: 'Tournament not found' }];
  const name = trNm(body.name, 30); if (name.length < 2) return [400, { ok: false, error: 'Enter the team name' }];
  const L = trBag()[String(body.tid)] = trBag()[String(body.tid)] || [];
  if (L.some(r => r.name.toLowerCase() === name.toLowerCase() && r.status !== 'rejected' && r.by !== s.phone)) return [409, { ok: false, error: 'A team with this name has already requested to join' }];
  const mine = L.find(r => r.by === s.phone && r.name.toLowerCase() === name.toLowerCase());
  if (mine && mine.status !== 'rejected') return [409, { ok: false, error: mine.status === 'approved' ? 'This team is already approved' : 'Your request is already waiting for approval' }];
  if (L.filter(r => r.status === 'pending').length >= 60) return [429, { ok: false, error: 'Too many pending requests for this tournament' }];
  const r = { id: 'tr' + crypto.randomBytes(4).toString('hex'), by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), name, short: trNm(body.short, 4).toUpperCase(), city: trNm(body.city, 40), note: trNm(body.note, 160), status: 'pending', reason: '', t: Date.now() };
  if (mine) Object.assign(mine, r, { id: mine.id }); else L.push(r);
  saveDb(); return [200, { ok: true, id: (mine || r).id }];
};
routes['GET /api/tours/requests'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const x = trTour(body.tid); if (!x) return [404, { ok: false, error: 'Tournament not found' }];
  const L = trBag()[String(body.tid)] || [], boss = x.owner === s.phone || s.u.role === 'admin';
  const pub = r => ({ id: r.id, name: r.name, short: r.short, city: r.city, note: r.note, by: r.byName, status: r.status, reason: r.reason, t: r.t });
  return [200, { ok: true, owner: boss, items: (boss ? L : L.filter(r => r.by === s.phone)).slice().reverse().map(pub) }];
};
routes['POST /api/tours/decide'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const x = trTour(body.tid); if (!x) return [404, { ok: false, error: 'Tournament not found' }];
  if (x.owner !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Only the tournament organiser can approve or reject teams' }];
  const r = (trBag()[String(body.tid)] || []).find(q => q.id === body.rid); if (!r) return [404, { ok: false, error: 'Request not found' }];
  const st = body.status === 'approved' ? 'approved' : body.status === 'rejected' ? 'rejected' : ''; if (!st) return [400, { ok: false, error: 'Choose approve or reject' }];
  const reason = trNm(body.reason, 160); if (st === 'rejected' && reason.length < 3) return [400, { ok: false, error: 'Give a short reason for rejecting' }];
  r.status = st; r.reason = st === 'rejected' ? reason : ''; r.decidedBy = s.phone; r.decidedAt = Date.now(); saveDb();
  return [200, { ok: true, item: { id: r.id, name: r.name, short: r.short, city: r.city, status: r.status } }];
};

// Boards and leagues: any signed-in user can found a board (association, league or club group). The founder and added admins approve or reject affiliation requests from tournaments and teams, and can revoke them later. Every decision keeps who decided and when.
const bdBag = () => (db.shared.boards = db.shared.boards || {});
const bdLevels = ['league', 'district', 'state', 'national', 'school', 'club'];
const bdIsAdmin = (b, s) => b.owner === s.phone || (b.admins || []).includes(s.phone) || s.u.role === 'admin';
const bdPub = b => ({ id: b.id, name: b.name, city: b.city, level: b.level, owner: b.ownerName, admins: (b.admins || []).length + 1, members: (b.members || []).filter(m => m.status === 'approved').length });
routes['GET /api/boards'] = async (req, body) => {
  const q = trNm(body.q, 40).toLowerCase();
  return [200, { ok: true, items: Object.values(bdBag()).filter(b => !q || (b.name + ' ' + b.city).toLowerCase().includes(q)).slice(-100).reverse().map(bdPub) }];
};
routes['GET /api/boards/detail'] = async (req, body) => {
  const b = bdBag()[String(body.id || '')]; if (!b) return [404, { ok: false, error: 'Board not found' }];
  const s = grUser(req), boss = !!(s && bdIsAdmin(b, s)), mem = m => ({ id: m.id, kind: m.kind, name: m.name, ref: m.ref, by: m.byName, status: m.status, reason: m.reason, note: m.note, t: m.t });
  const L = b.members || [];
  return [200, { ok: true, board: bdPub(b), admin: boss, owner: !!(s && b.owner === s.phone), members: L.filter(m => m.status === 'approved').map(mem), pending: boss ? L.filter(m => m.status === 'pending').map(mem) : [], mine: s ? L.filter(m => m.by === s.phone && m.status !== 'approved').map(mem) : [], adminNames: boss ? (b.admins || []).map(ph => ({ phone: ph.slice(0, 3) + '*****' + ph.slice(-2), ph, name: String(((db.users || {})[ph] || {}).nick || '') })) : [] }];
};
routes['POST /api/boards/create'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('bdc:' + s.phone, 10, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const name = trNm(body.name, 60); if (name.length < 3) return [400, { ok: false, error: 'Enter the board name' }];
  if (Object.values(bdBag()).filter(b => b.owner === s.phone).length >= 3) return [400, { ok: false, error: 'You can found up to 3 boards' }];
  if (Object.values(bdBag()).some(b => b.name.toLowerCase() === name.toLowerCase())) return [409, { ok: false, error: 'A board with this name already exists' }];
  const b = { id: 'bd' + crypto.randomBytes(4).toString('hex'), name, city: trNm(body.city, 40), level: bdLevels.includes(body.level) ? body.level : 'league', owner: s.phone, ownerName: String(s.u.nick || s.u.name || '').slice(0, 30), admins: [], members: [], t: Date.now() };
  bdBag()[b.id] = b; saveDb(); return [200, { ok: true, id: b.id }];
};
routes['POST /api/boards/admin'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const b = bdBag()[String(body.id || '')]; if (!b) return [404, { ok: false, error: 'Board not found' }];
  if (b.owner !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Only the founder can change board admins' }];
  const ph = String(body.phone || '').replace(/[^\d+]/g, '');
  if (body.remove) { b.admins = (b.admins || []).filter(x => x !== ph); saveDb(); return [200, { ok: true }]; }
  if (!(db.users || {})[ph]) return [404, { ok: false, error: 'No Scoring Heroes account with this number' }];
  if (ph === b.owner || (b.admins || []).includes(ph)) return [409, { ok: false, error: 'Already an admin' }];
  if ((b.admins || []).length >= 10) return [400, { ok: false, error: 'Up to 10 admins' }];
  b.admins = (b.admins || []).concat(ph); saveDb(); return [200, { ok: true }];
};
routes['POST /api/boards/affiliate'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('bda:' + s.phone, 20, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const b = bdBag()[String(body.id || '')]; if (!b) return [404, { ok: false, error: 'Board not found' }];
  const kind = body.kind === 'tour' ? 'tour' : 'team', name = trNm(body.name, 60); if (name.length < 2) return [400, { ok: false, error: 'Enter the ' + (kind === 'tour' ? 'tournament' : 'team') + ' name' }];
  const L = b.members = b.members || [], low = name.toLowerCase();
  const dup = L.find(m => m.kind === kind && m.name.toLowerCase() === low && m.status !== 'rejected' && m.status !== 'revoked');
  if (dup) return [409, { ok: false, error: dup.status === 'approved' ? 'Already affiliated' : 'A request for this name is already waiting' }];
  if (L.filter(m => m.status === 'pending').length >= 100) return [429, { ok: false, error: 'Too many pending requests' }];
  const m = { id: 'bm' + crypto.randomBytes(4).toString('hex'), kind, name, ref: trNm(body.ref, 40), note: trNm(body.note, 160), by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), status: 'pending', reason: '', t: Date.now() };
  L.push(m); saveDb(); return [200, { ok: true, id: m.id }];
};
routes['POST /api/boards/decide'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const b = bdBag()[String(body.id || '')]; if (!b) return [404, { ok: false, error: 'Board not found' }];
  if (!bdIsAdmin(b, s)) return [403, { ok: false, error: 'Only board admins can decide' }];
  const m = (b.members || []).find(x => x.id === body.rid); if (!m) return [404, { ok: false, error: 'Request not found' }];
  const st = ['approved', 'rejected', 'revoked'].includes(body.status) ? body.status : ''; if (!st) return [400, { ok: false, error: 'Choose approve, reject or revoke' }];
  if (st === 'approved' && m.status !== 'pending') return [400, { ok: false, error: 'Only waiting requests can be approved' }];
  if (st === 'revoked' && m.status !== 'approved') return [400, { ok: false, error: 'Only approved members can be revoked' }];
  const reason = trNm(body.reason, 160); if (st !== 'approved' && reason.length < 3) return [400, { ok: false, error: 'Give a short reason' }];
  m.status = st; m.reason = st === 'approved' ? '' : reason; m.decidedBy = s.phone; m.decidedAt = Date.now(); saveDb();
  return [200, { ok: true }];
};

// Number change, recovery and merge review. A signed-in user (with PIN) asks to use a new number. Nothing moves until an admin approves: approval adds the new number as an alias that signs in to the SAME account (all matches, tournaments and ownership stay put). If the new number already has its own account it is flagged as a merge: approval closes that second account (records are kept) and points its number at the first. Every decision is recorded.
const nrBag = () => (db.shared.numreq = db.shared.numreq || []);
const aliasBag = () => (db.shared.alias = db.shared.alias || {});
const nrPub = r => ({ id: r.id, kind: r.kind, newNumber: r.newKey.replace(/.(?=.{3}$)/g, '*'), nick: r.nick, reason: r.reason, status: r.status, why: r.why, t: r.t });
routes['POST /api/me/number-change'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('nrq:' + s.phone, 15, 864e5)) return [429, { ok: false, error: 'Too many requests today' }];
  if (s.u.ph && !safeEq(pinHash(body.pin || '', s.u.salt), s.u.ph)) return [200, { ok: false, error: 'Wrong PIN' }];
  const P = pk({ phone: body.phone, cc: body.cc }); if (P.isEmail || !validIntl(P)) return [400, { ok: false, error: BADNUM }];
  if (P.key === s.phone) return [400, { ok: false, error: 'This is already your number' }];
  if (aliasBag()[P.key]) return [409, { ok: false, error: 'This number is already linked to an account' }];
  const reason = trNm(body.reason, 160); if (reason.length < 3) return [400, { ok: false, error: 'Say why you are changing the number' }];
  if (nrBag().some(r => r.by === s.phone && r.status === 'pending')) return [409, { ok: false, error: 'You already have a request waiting' }];
  const r = { id: 'nr' + crypto.randomBytes(4).toString('hex'), by: s.phone, nick: String(s.u.nick || '').slice(0, 30), newKey: P.key, kind: db.users[P.key] ? 'merge' : 'change', reason, status: 'pending', t: Date.now() };
  nrBag().push(r); saveDb(); return [200, { ok: true, id: r.id, kind: r.kind }];
};
routes['GET /api/me/number-change'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  return [200, { ok: true, items: nrBag().filter(r => r.by === s.phone).slice(-10).reverse().map(nrPub) }];
};
routes['GET /api/admin/number-requests'] = async (req) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  return [200, { ok: true, items: nrBag().filter(r => r.status === 'pending').map(r => ({ ...nrPub(r), merge: r.kind === 'merge', otherNick: r.kind === 'merge' && db.users[r.newKey] ? String(db.users[r.newKey].nick || '') : '' })) }];
};
routes['POST /api/admin/number-decide'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Admins only' }];
  const r = nrBag().find(x => x.id === body.rid && x.status === 'pending'); if (!r) return [404, { ok: false, error: 'Request not found' }];
  const st = body.status === 'approved' ? 'approved' : body.status === 'rejected' ? 'rejected' : ''; if (!st) return [400, { ok: false, error: 'Choose approve or reject' }];
  const why = trNm(body.reason, 160); if (st === 'rejected' && why.length < 3) return [400, { ok: false, error: 'Give a short reason' }];
  if (st === 'approved') {
    const u = db.users[r.by]; if (!u) return [404, { ok: false, error: 'Account no longer exists' }];
    if (aliasBag()[r.newKey]) return [409, { ok: false, error: 'Number already linked' }];
    const o = db.users[r.newKey];
    if (o) { if (o.role === 'admin') return [400, { ok: false, error: 'An admin account cannot be merged' }]; o.closed = Date.now(); o.mergedInto = r.by; o.revokeBefore = Date.now(); }
    aliasBag()[r.newKey] = r.by; u.altNumbers = (u.altNumbers || []).concat(r.newKey).slice(-5);
  }
  r.status = st; r.why = st === 'rejected' ? why : ''; r.decidedBy = s.phone; r.decidedAt = Date.now(); saveDb();
  return [200, { ok: true }];
};

// Scorer lookup: a scorer or admin adds a player to a squad by phone number. The reply carries the minimum profile only (name, SH ID, kind, city), never the phone, email or age. Rate limited and every lookup is logged.
routes['POST /api/scorer/lookup'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (s.u.role !== 'admin' && s.u.role !== 'scorer') return [403, { ok: false, error: 'Only scorers and admins can look people up' }];
  if (limited('lk:' + s.phone, 30, 36e5)) return [429, { ok: false, error: 'Too many lookups this hour' }];
  const P = pk({ phone: body.phone, cc: body.cc }); if (!P.isEmail && !validIntl(P)) return [400, { ok: false, error: BADNUM }];
  const key = aliasBag()[P.key] || P.key, u = db.users[key];
  const log = db.shared.lookups = db.shared.lookups || []; log.push({ by: s.phone, t: Date.now(), hit: !!(u && !u.closed) }); if (log.length > 500) log.splice(0, log.length - 500); saveDb();
  if (!u || u.closed) return [200, { ok: true, found: false }];
  if (!u.shid) { let id; do { id = 'SH-' + crypto.randomBytes(5).toString('hex').slice(0, 8).toUpperCase(); } while (Object.values(db.users).some(x => x.shid === id)); u.shid = id; saveDb(); }
  return [200, { ok: true, found: true, profile: { shid: u.shid, name: String(u.nick || '').slice(0, 30), kind: u.kind || '', city: String((u.loc && (u.loc.city || u.loc)) || '').slice(0, 40) } }];
};

// Shared graphics package (R47): one versioned manifest and data contract that the web overlay, the Windows/Web Studio and the Broadcast Companion all read. Templates are listed with the rows they carry; clients render with their own engine from the JSON data (schema sh.graphic/1). Bump version on any template change; clients compare and offer the update.
const GFX_PKG = {
  schema: 'sh.graphic/1', version: '1.2.0', updated: '2026-10-31',
  changelog: [{ v: '1.2.0', note: 'Added news ticker and labelled advertisement.' }, { v: '1.1.0', note: 'Added bowler intro, team intro, live-score ticker and auction SOLD.' }, { v: '1.0.0', note: 'Batter intro, playing XI, fall of wickets, scorecard, points table, fixtures, leaders, QR, FOUR/SIX/WICKET/FIFTY/HUNDRED effects.' }],
  output: { width: 1920, height: 1080, background: 'transparent', safeMarginPct: 5 },
  positions: ['l', 'c', 'r'], sizes: ['s', 'm', 'l'],
  templates: [
    { id: 'intro', name: 'Batter intro', needs: ['match'] }, { id: 'bint', name: 'Bowler intro', needs: ['match'] },
    { id: 'tint', name: 'Team intro', needs: ['match'] }, { id: 'xi', name: 'Playing XI', needs: ['match'] },
    { id: 'fow', name: 'Fall of wickets', needs: ['match'] }, { id: 'card', name: 'Scorecard', needs: ['match'] },
    { id: 'points', name: 'Points table', needs: ['match', 'tournament'] }, { id: 'fix', name: 'Fixtures', needs: ['match', 'tournament'] },
    { id: 'lead', name: 'Leaders', needs: ['match'] }, { id: 'tick', name: 'Score ticker', needs: ['match'] },
    { id: 'sold', name: 'Auction SOLD', needs: ['auction'] }, { id: 'news', name: 'News ticker', needs: [] }, { id: 'ad', name: 'Advertisement (always labelled AD)', needs: [] }, { id: 'qr', name: 'QR link', needs: ['match'] }],
  effects: [{ id: 'four', text: 'FOUR', color: '#2f9e44' }, { id: 'six', text: 'SIX', color: '#e8590c' }, { id: 'wicket', text: 'WICKET', color: '#e03131' }, { id: 'fifty', text: 'FIFTY', color: '#1971c2' }, { id: 'hundred', text: 'HUNDRED', color: '#9c36b5' }],
  data: { description: 'Every graphic is delivered as {schema, version, template, matchId, title, rows:[{l,v}], at}. rows carry already formatted text; studios only lay it out.', example: { schema: 'sh.graphic/1', version: '1.2.0', template: 'fow', matchId: 'm1', title: 'Fall of wickets', rows: [{ l: '1. Player 1', v: '12-1 (2.3 ov)' }], at: 0 } }
};
routes['GET /api/graphics/package'] = async () => [200, { ok: true, package: GFX_PKG }];

// Guardian, parent, coach and teacher links to a player account. The guardian asks with the player's SH ID; the player account (or an admin) approves; either side can end the link later. A link carries no extra data access by itself: it records who is recognised as responsible. No phone numbers or emails are shown to the other side.
const glBag = () => (db.shared.glinks = db.shared.glinks || []);
const GL_REL = ['parent', 'guardian', 'coach', 'teacher'];
const glPub = (r, me) => ({ id: r.id, rel: r.rel, status: r.status, role: r.g === me ? 'guardian' : 'player', who: r.g === me ? r.childNick : r.gNick, shid: r.g === me ? r.shid : '', note: r.note, reason: r.reason, t: r.t });
routes['POST /api/links/request'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('gl:' + s.phone, 10, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const shid = String(body.shid || '').trim().toUpperCase(), rel = GL_REL.includes(body.rel) ? body.rel : '';
  if (!/^SH-[A-Z0-9]{8}$/.test(shid)) return [400, { ok: false, error: 'Enter the SH ID, like SH-AB12CD34' }];
  if (!rel) return [400, { ok: false, error: 'Choose parent, guardian, coach or teacher' }];
  const e = Object.entries(db.users).find(([, u]) => u.shid === shid && !u.closed);
  if (!e) return [404, { ok: false, error: 'No player with this SH ID' }];
  const [cph, cu] = e; if (cph === s.phone) return [400, { ok: false, error: 'This is your own SH ID' }];
  const L = glBag(), dup = L.find(r => r.g === s.phone && r.child === cph && r.rel === rel && (r.status === 'pending' || r.status === 'approved'));
  if (dup) return [409, { ok: false, error: dup.status === 'approved' ? 'Already linked' : 'Your request is already waiting' }];
  const r = { id: 'gl' + crypto.randomBytes(4).toString('hex'), g: s.phone, gNick: String(s.u.nick || '').slice(0, 30), child: cph, childNick: String(cu.nick || '').slice(0, 30), shid, rel, note: trNm(body.note, 120), status: 'pending', reason: '', t: Date.now() };
  L.push(r); saveDb(); return [200, { ok: true, id: r.id }];
};
routes['GET /api/links'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  return [200, { ok: true, items: glBag().filter(r => r.g === s.phone || r.child === s.phone).slice(-60).reverse().map(r => glPub(r, s.phone)) }];
};
routes['POST /api/links/decide'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const r = glBag().find(x => x.id === body.id); if (!r) return [404, { ok: false, error: 'Link not found' }];
  const isChild = r.child === s.phone, isG = r.g === s.phone, adm = s.u.role === 'admin';
  if (!isChild && !isG && !adm) return [403, { ok: false, error: 'Not your link' }];
  const st = ['approved', 'rejected', 'revoked'].includes(body.status) ? body.status : ''; if (!st) return [400, { ok: false, error: 'Choose approve, reject or end' }];
  if (st === 'approved' || st === 'rejected') { if (!isChild && !adm) return [403, { ok: false, error: 'Only the player account can approve or reject' }]; if (r.status !== 'pending') return [400, { ok: false, error: 'Already decided' }]; }
  if (st === 'revoked' && r.status !== 'approved' && r.status !== 'pending') return [400, { ok: false, error: 'Nothing to end' }];
  r.status = st; r.reason = trNm(body.reason, 120); r.decidedBy = s.phone; r.decidedAt = Date.now(); saveDb(); return [200, { ok: true }];
};

// Direct UPI collection (no gateway, no money passes through this app). The organiser creates a charge with their own UPI ID; the payer pays from any UPI app and submits the 12-digit UTR; the organiser checks it against their bank and confirms or rejects. A UTR can be used once across all charges. Amounts are whole paise. Nothing is auto-confirmed: only the organiser's confirmation counts as paid.
const pyBag = () => (db.shared.pay = db.shared.pay || {});
const VPA = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}$/;
const payExpiry = (c, x) => (c.days && x.status === 'confirmed' && x.decidedAt) ? x.decidedAt + c.days * 864e5 : 0;
const payLive = (c, x) => x.status === 'confirmed' && (!c.days || payExpiry(c, x) > Date.now());
const pyPub = (c, me) => ({ id: c.id, title: c.title, amount: c.amount, days: c.days || 0, payee: c.payeeName, upi: c.upi, ref: c.ref, kind: c.kind, open: c.open !== false, owner: !!(me && me === c.owner), mine: me ? (c.subs || []).filter(x => x.by === me).map(x => ({ id: x.id, utr: x.utr.replace(/.(?=.{4})/g, '*'), status: x.status, why: x.why, t: x.t, expires: payExpiry(c, x) })) : [], subs: me && me === c.owner ? (c.subs || []).map(x => ({ id: x.id, byName: x.byName, utr: x.utr, status: x.status, why: x.why, t: x.t, note: x.note })) : undefined, confirmed: (c.subs || []).filter(x => x.status === 'confirmed').length });
routes['POST /api/pay/charge'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('pyc:' + s.phone, 30, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const title = trNm(body.title, 80), upi = String(body.upi || '').trim(), amount = Math.round(+body.amount);
  if (title.length < 3) return [400, { ok: false, error: 'Give the charge a title' }];
  if (!VPA.test(upi)) return [400, { ok: false, error: 'Enter a valid UPI ID, like name@bank' }];
  if (!(amount >= 100 && amount <= 5e7)) return [400, { ok: false, error: 'Amount must be between 1 and 500000 rupees' }];
  const c = { id: 'py' + crypto.randomBytes(5).toString('hex'), owner: s.phone, title, upi, amount, payeeName: trNm(body.payee || s.u.nick || s.u.name, 40), kind: trNm(body.kind, 20) || 'other', days: (body.kind === 'pass' && +body.days >= 1 && +body.days <= 366) ? Math.floor(+body.days) : 0, ref: trNm(body.ref, 40), open: true, subs: [], t: Date.now() };
  pyBag()[c.id] = c; saveDb(); return [200, { ok: true, id: c.id }];
};
routes['GET /api/pay/charge'] = async (req, body) => {
  const c = pyBag()[String(body.id || '')]; if (!c) return [404, { ok: false, error: 'Charge not found' }];
  const s = grUser(req); return [200, { ok: true, charge: pyPub(c, s && s.phone) }];
};
routes['GET /api/pay/mine'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  return [200, { ok: true, items: Object.values(pyBag()).filter(c => c.owner === s.phone).slice(-50).reverse().map(c => pyPub(c, s.phone)) }];
};
routes['POST /api/pay/submit'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('pys:' + s.phone, 20, 36e5)) return [429, { ok: false, error: 'Too many tries, slow down' }];
  const c = pyBag()[String(body.id || '')]; if (!c) return [404, { ok: false, error: 'Charge not found' }];
  if (c.open === false) return [400, { ok: false, error: 'This charge is closed' }];
  const utr = String(body.utr || '').replace(/\s/g, '');
  if (!/^\d{12}$/.test(utr)) return [400, { ok: false, error: 'The UTR is 12 digits. Find it in your UPI app under the payment details' }];
  if (Object.values(pyBag()).some(x => (x.subs || []).some(y => y.utr === utr && y.status !== 'rejected'))) return [409, { ok: false, error: 'This UTR was already submitted' }];
  if ((c.subs || []).some(x => x.by === s.phone && (x.status === 'submitted' || payLive(c, x)))) return [409, { ok: false, error: 'You already paid or are waiting for confirmation' }];
  const x = { id: 'ps' + crypto.randomBytes(4).toString('hex'), by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), utr, note: trNm(body.note, 80), status: 'submitted', why: '', t: Date.now() };
  c.subs = (c.subs || []).concat(x); saveDb(); pushTo(c.owner, { title: 'Payment to confirm', body: (x.byName || 'Someone') + ' paid for ' + c.title, url: '/?pay=' + c.id }).catch(() => {}); return [200, { ok: true, id: x.id }];
};
routes['POST /api/pay/decide'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const c = pyBag()[String(body.id || '')]; if (!c) return [404, { ok: false, error: 'Charge not found' }];
  if (c.owner !== s.phone && !(c.kind === 'golive' && s.u.role === 'admin')) return [403, { ok: false, error: 'Only the person collecting this payment can decide' }];
  const x = (c.subs || []).find(y => y.id === body.sid); if (!x) return [404, { ok: false, error: 'Payment not found' }];
  const st = body.status === 'confirmed' ? 'confirmed' : body.status === 'rejected' ? 'rejected' : ''; if (!st) return [400, { ok: false, error: 'Choose confirm or reject' }];
  if (x.status !== 'submitted') return [400, { ok: false, error: 'Already decided' }];
  const why = trNm(body.reason, 120); if (st === 'rejected' && why.length < 3) return [400, { ok: false, error: 'Say why you are rejecting it' }];
  x.status = st; x.why = st === 'rejected' ? why : ''; x.decidedAt = Date.now(); saveDb(); pushTo(x.by, { title: st === 'confirmed' ? 'Payment confirmed' : 'Payment rejected', body: c.title + (st === 'rejected' ? ': ' + why : ''), url: '/?pay=' + c.id }).catch(() => {}); return [200, { ok: true }];
};
routes['POST /api/pay/close'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const c = pyBag()[String(body.id || '')]; if (!c) return [404, { ok: false, error: 'Charge not found' }];
  if (c.owner !== s.phone) return [403, { ok: false, error: 'Only the person collecting this payment can do this' }];
  c.open = body.open === true; saveDb(); return [200, { ok: true }];
};

// Go Live fee: before an organiser streams a match, they pay the app owner a fee by UPI. The super admin sets both prices (nothing is hard-coded):
// "ours" = the stream runs on the Scoring Heroes YouTube channel, "own" = the organiser streams on their own channel (usually a little more).
// It reuses the UPI charge flow above: the payer pays the owner's UPI ID, submits the 12-digit UTR, and an admin checks the bank and confirms. Go Live unlocks only after that.
// Off by default. Admins never pay. The Watch live links and viewer passes are separate and are not touched by this fee.
const GL_OPT = ['ours', 'own'];
const glCfg = () => (db.goLive = db.goLive || { on: false, ours: 0, own: 0, upi: '', payee: '', note: '', owner: '' });
const glCharges = () => Object.values(pyBag()).filter(c => c.kind === 'golive');
const glMine = (key, phone) => glCharges().filter(c => c.ref === key && c.by === phone);
const glSubOf = (c, phone) => (c.subs || []).filter(x => x.by === phone).slice(-1)[0] || null;
const glUnlocked = (key, phone, opt) => glMine(key, phone).some(c => (!opt || c.opt === opt) && (c.subs || []).some(x => x.by === phone && x.status === 'confirmed'));
const glNeeded = (s, key) => { const g = glCfg(); return !!(g.on && /^m[\w-]{1,80}$/.test(key) && !(s && s.u.role === 'admin')); };
const glPubCfg = (g, adm) => ({ on: !!g.on, ours: g.ours || 0, own: g.own || 0, payee: g.payee || '', note: g.note || '', ...(adm ? { upi: g.upi || '' } : {}) });
routes['GET /api/golive/fee'] = async (req) => { const s = grUser(req); return [200, { ok: true, fee: glPubCfg(glCfg(), s && s.u.role === 'admin') }]; };
routes['POST /api/golive/fee'] = async (req, body) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only the super admin can set the Go Live fee' }];
  const g = glCfg(), rp = v => Math.round(parseFloat(String(v == null ? '' : v).replace(/,/g, '')) * 100);
  const ours = rp(body.ours), own = rp(body.own), upi = String(body.upi == null ? g.upi : body.upi).trim(), on = body.on === true;
  if (on) {
    if (!(ours >= 100 && ours <= 5e7) || !(own >= 100 && own <= 5e7)) return [400, { ok: false, error: 'Set both prices, between 1 and 500000 rupees' }];
    if (!VPA.test(upi)) return [400, { ok: false, error: 'Enter the UPI ID that receives the fee, like name@bank' }];
  }
  if (ours >= 100) g.ours = ours; if (own >= 100) g.own = own; if (VPA.test(upi)) g.upi = upi;
  g.payee = trNm(body.payee || g.payee || s.u.nick || s.u.name, 40); g.note = trNm(body.note == null ? g.note : body.note, 160);
  g.on = on; g.owner = s.phone; g.by = s.phone; g.t = Date.now(); saveDb(); return [200, { ok: true, fee: glPubCfg(g, true) }];
};
routes['GET /api/golive/status'] = async (req) => {
  const s = grUser(req), key = String(new URL(req.url, 'http://x').searchParams.get('key') || ''), g = glCfg();
  if (!/^[mw][\w-]{1,80}$/.test(key)) return [400, { ok: false, error: 'Bad match key' }];
  const need = glNeeded(s, key), out = { ok: true, fee: glPubCfg(g), need, unlocked: !need, opt: '', charge: '', status: '' };
  if (!need || !s) return [200, out];
  const L = glMine(key, s.phone), done = L.find(c => (c.subs || []).some(x => x.by === s.phone && x.status === 'confirmed')), last = done || L.slice(-1)[0];
  if (last) { const x = glSubOf(last, s.phone); Object.assign(out, { opt: last.opt, charge: last.id, amount: last.amount, status: done ? 'confirmed' : x ? x.status : 'unpaid', why: x && x.status === 'rejected' ? x.why : '' }); }
  if (done) { out.unlocked = true; out.ingest = done.ingest || ''; out.watch = done.watch || ''; }
  return [200, out];
};
routes['POST /api/golive/start'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (!['admin', 'scorer', 'streamer'].includes(s.u.role)) return [403, { ok: false, error: 'Only organisers and scorers can go live' }];
  const key = String(body.key || ''), opt = GL_OPT.includes(body.opt) ? body.opt : '', g = glCfg();
  if (!/^m[\w-]{1,80}$/.test(key)) return [400, { ok: false, error: 'Bad match key' }];
  if (!opt) return [400, { ok: false, error: 'Choose where you will stream' }];
  if (!glNeeded(s, key)) return [200, { ok: true, free: true }];
  if (!VPA.test(g.upi || '') || !(g[opt] >= 100)) return [503, { ok: false, error: 'The Go Live fee is not set up yet. Ask the admin.' }];
  if (limited('glc:' + s.phone, 20, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  if (glUnlocked(key, s.phone)) return [409, { ok: false, error: 'Go Live is already paid for this match' }];
  // reuse an open charge for the same match and option; a different option gets its own charge at its own price
  let c = glMine(key, s.phone).find(x => x.opt === opt && x.open !== false && x.amount === g[opt] && !(x.subs || []).some(y => y.status === 'submitted'));
  if (!c) {
    const busy = glMine(key, s.phone).find(x => (x.subs || []).some(y => y.by === s.phone && y.status === 'submitted'));
    if (busy) return [409, { ok: false, error: 'Your earlier payment is still waiting for the admin', charge: busy.id }];
    const mid = key.slice(1), m = (((db.shared.matches || {})[mid] || {}).data || {}).m || {}, nm = trNm(m.title || [m.t1 && m.t1.name, m.t2 && m.t2.name].filter(Boolean).join(' v ') || body.title || 'match ' + mid.slice(-6), 40);
    c = { id: 'py' + crypto.randomBytes(5).toString('hex'), owner: g.owner || '', title: trNm('Go Live fee: ' + (opt === 'ours' ? 'Scoring Heroes channel' : 'your own channel') + ' · ' + nm, 80), upi: g.upi, amount: g[opt], payeeName: g.payee || 'Scoring Heroes', kind: 'golive', ref: key, opt, by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), days: 0, open: true, subs: [], t: Date.now() };
    pyBag()[c.id] = c; saveDb();
  }
  return [200, { ok: true, charge: c.id, amount: c.amount, opt }];
};
routes['GET /api/golive/payments'] = async (req) => {
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only admins can see Go Live payments' }];
  const items = glCharges().sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 200).map(c => ({ id: c.id, title: c.title, key: c.ref, opt: c.opt, amount: c.amount, by: c.byName || '', t: c.t || 0, watch: c.watch || '', ingest: c.ingest ? 'set' : '', subs: (c.subs || []).map(x => ({ id: x.id, byName: x.byName, utr: x.utr, status: x.status, why: x.why || '', t: x.t })) }));
  const conf = items.filter(c => c.subs.some(x => x.status === 'confirmed'));
  return [200, { ok: true, fee: glPubCfg(glCfg(), true), items, totals: { confirmed: conf.length, rupees: conf.reduce((a, c) => a + c.amount, 0) / 100, waiting: items.filter(c => c.subs.some(x => x.status === 'submitted')).length } }];
};
routes['POST /api/golive/attach'] = async (req, body) => {   // admin: for a paid "Scoring Heroes channel" stream, give the organiser the stream key and put the watch link on the match
  const s = grUser(req); if (!s || s.u.role !== 'admin') return [403, { ok: false, error: 'Only admins can do this' }];
  const c = pyBag()[String(body.id || '')]; if (!c || c.kind !== 'golive') return [404, { ok: false, error: 'Go Live payment not found' }];
  const watch = String(body.watch || '').trim(), ingest = String(body.ingest || '').trim().slice(0, 200);
  if (watch && (!/^https:\/\//i.test(watch) || watch.length > 500)) return [400, { ok: false, error: 'The link must start with https://' }];
  if (!(c.subs || []).some(x => x.status === 'confirmed')) return [400, { ok: false, error: 'Confirm the payment first' }];
  if (body.watch != null) { c.watch = watch; db.streams = db.streams || {}; if (watch) db.streams[c.ref] = watch; else if (db.streams[c.ref] === c.watch) delete db.streams[c.ref]; }
  if (body.ingest != null) c.ingest = ingest;
  saveDb(); return [200, { ok: true }];
};

// Web Push (R26): browser notifications with a deep link. VAPID keys come from env or are generated once and kept in the database.
const vapid = () => { if (E.VAPID_PUBLIC && E.VAPID_PRIVATE) return { pub: E.VAPID_PUBLIC, priv: E.VAPID_PRIVATE }; const sh = db.shared; if (!sh.vapid) { sh.vapid = genVapid(); saveDb(); } return sh.vapid; };
const pushOk = ep => { try { const u = new URL(ep); return (u.protocol === 'https:' || (u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(u.hostname))) && ep.length < 600; } catch { return false; } };
async function pushTo(phone, msg) {
  const u = db.users[phone]; if (!u || !(u.push || []).length) return 0; let n = 0; const keep = [];
  for (const sub of u.push) { try { const r = await sendPush(sub, JSON.stringify({ title: String(msg.title || '').slice(0, 80), body: String(msg.body || '').slice(0, 160), url: String(msg.url || '/').slice(0, 200) }), vapid()); if (r.gone) continue; if (r.status < 300) n++; } catch { /* keep the subscription on a network error */ } keep.push(sub); }
  if (keep.length !== u.push.length) { u.push = keep; saveDb(); } return n;
}
routes['GET /api/me/matches'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const bag = db.shared.matches || {}, mp = db.matchPart || {};
  const items = Object.keys(mp).filter(id => bag[id] && mp[id].includes(s.phone)).map(id => { const it = bag[id], m = (it.data && it.data.m) || {}, t = (it.data && it.data.teams) || {}; return { id, status: m.status || '', date: m.date || '', a: String((t[m.a] || {}).name || ''), b: String((t[m.b] || {}).name || ''), result: String(m.result || '').slice(0, 120), updated: it.updated }; }).sort((x, y) => y.updated - x.updated).slice(0, 50);
  return [200, { ok: true, items }];
};
routes['GET /api/push/key'] = async () => [200, { ok: true, key: vapid().pub }];
routes['POST /api/push/subscribe'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const b = body.sub || {}, ep = String(b.endpoint || ''), k = b.keys || {};
  if (!pushOk(ep) || !/^[\w-]{80,100}$/.test(String(k.p256dh || '')) || !/^[\w-]{20,30}$/.test(String(k.auth || ''))) return [400, { ok: false, error: 'This browser sent an invalid notification subscription' }];
  if (limited('pushs:' + s.phone, 30, 36e5)) return [429, { ok: false, error: 'Too many tries, slow down' }];
  const list = (s.u.push || []).filter(x => x.endpoint !== ep); list.push({ endpoint: ep, keys: { p256dh: k.p256dh, auth: k.auth }, t: Date.now() });
  s.u.push = list.slice(-5); saveDb(); return [200, { ok: true, devices: s.u.push.length }];
};
routes['POST /api/push/unsubscribe'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const ep = String(body.endpoint || ''); s.u.push = (s.u.push || []).filter(x => x.endpoint !== ep); saveDb(); return [200, { ok: true }];
};
routes['POST /api/push/follow'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('pushf:' + s.phone, 120, 36e5)) return [429, { ok: false, error: 'Too many tries, slow down' }];
  const ids = a => [...new Set((Array.isArray(a) ? a : []).map(String).filter(x => /^[\w-]{1,40}$/.test(x)))].slice(0, 100);
  s.u.follows = { teams: ids(body.teams), matches: ids(body.matches), tours: ids(body.tours) }; saveDb(); return [200, { ok: true, teams: s.u.follows.teams.length, matches: s.u.follows.matches.length, tours: s.u.follows.tours.length }];
};
// Match alerts: when a scorer's save changes a shared match, followers of either team (or the match) hear about the start, each wicket and the result.
const wktCount = m => (m && Array.isArray(m.innings) ? m.innings.reduce((n, i) => n + ((i && Array.isArray(i.ev)) ? i.ev.filter(e => e && e.w).length : 0), 0) : 0);
// Auction alerts: a registered player hears when the organiser sells them or leaves them unsold.
function auctionAlerts(id, old, nw) {
  if (!nw || !Array.isArray(nw.players)) return;
  const was = new Map(((old && old.players) || []).map(p => [p.id, p.st])), regs = (db.aucreg || {})[id] || {};
  for (const p of nw.players) {
    if (!p.regId || !['sold', 'unsold'].includes(p.st) || was.get(p.id) === p.st) continue;
    const r = regs[p.regId]; if (!r) continue; const team = ((nw.teams || []).find(t => t.id === p.team) || {}).name;
    pushTo(r.owner, p.st === 'sold' ? { title: 'You were sold!', body: (team ? 'To ' + String(team).slice(0, 40) : 'Sold') + (p.price != null ? ' for ' + p.price : '') + ' in ' + String(nw.name || 'the auction').slice(0, 50), url: '/?reg=' + id } : { title: 'Unsold this round', body: 'You were not picked in ' + String(nw.name || 'the auction').slice(0, 50) + '. The organiser may bring you back.', url: '/?reg=' + id }).catch(() => {});
  }
}
// Squad members with an account (matched by their mobile number or SH ID) see the match in their own Match Centre and are alerted when it starts.
function resolveParts(link) {
  const d10 = new Set(), shids = new Set(), regs = (db.shared && db.shared.rgPlayers) || {};
  const lst = (a, n) => (Array.isArray(a) ? a : []).slice(0, n).map(x => String(x || ''));
  for (const p of lst(link.phones, 60)) { const d = p.replace(/\D/g, ''); if (d.length >= 7 && d.length <= 15) d10.add(d.slice(-10)); }
  for (const r of lst(link.rids, 60)) { const x = regs[r]; if (x && x.ph) d10.add(String(x.ph).slice(-10)); }
  for (const h of lst(link.shids, 60)) if (/^SH-[0-9A-F]{8}$/.test(h)) shids.add(h);
  const out = [];
  for (const [ph, u] of Object.entries(db.users)) { if (u.closed) continue; const dg = ph.startsWith('e:') ? '' : ph.replace(/\D/g, ''); if ((dg && d10.has(dg.slice(-10))) || (u.shid && shids.has(u.shid))) out.push(ph); }
  return out;
}
const lastWkt = new Map();
function matchAlerts(id, old, nw, teams, owner, part) {
  if (!nw || typeof nw !== 'object') return;
  const nm = x => String((teams && teams[x] && (teams[x].name || teams[x].short)) || 'Team').slice(0, 40), title = nm(nw.a) + ' v ' + nm(nw.b);
  let ev = null;
  if (nw.status === 'done' && (!old || old.status !== 'done')) ev = { k: 'done', title: 'Result: ' + title, body: String(nw.result || 'Match finished').slice(0, 140) };
  else if (nw.status === 'live' && (!old || !['live', 'break'].includes(old.status)) && !(old && old.status === 'done')) ev = { k: 'start', title: 'Match started', body: title };
  else if (old && nw.status === 'live' && wktCount(nw) > wktCount(old)) { if (Date.now() - (lastWkt.get(id) || 0) < 20000) return; lastWkt.set(id, Date.now()); ev = { k: 'wkt', title: 'Wicket! ' + title, body: wktCount(nw) + ' wickets have fallen in this match' }; }
  if (!ev) return;
  const told = new Set();
  if (ev.k === 'start' || ev.k === 'done') for (const ph of (part || [])) { if (ph === owner) continue; told.add(ph); pushTo(ph, ev.k === 'start' ? { title: 'Your match has started', body: title, url: '/?match=' + id } : { title: ev.title, body: ev.body, url: '/?match=' + id }).catch(() => {}); }
  for (const [ph, u] of Object.entries(db.users)) {
    if (ph === owner || told.has(ph) || !(u.push || []).length || !u.follows) continue;
    if (!(u.follows.matches || []).includes(id) && !(nw.tid && (u.follows.tours || []).includes(nw.tid)) && !(u.follows.teams || []).some(t => t === nw.a || t === nw.b)) continue;
    pushTo(ph, { title: ev.title, body: ev.body, url: '/?match=' + id }).catch(() => {});
  }
}
routes['POST /api/push/test'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('pusht:' + s.phone, 5, 36e5)) return [429, { ok: false, error: 'Too many tests, try later' }];
  const n = await pushTo(s.phone, { title: 'Scoring Heroes', body: 'Notifications are on for this device.', url: '/' }); return [200, { ok: true, sent: n }];
};
// Sessions and account closure. Tokens carry their issue time; "sign out everywhere" invalidates every older token. Closing an account stops sign-in at once; matches, tournaments and other records stay (they are never deleted); signing in again within 30 days reopens it.
routes['POST /api/me/signout-all'] = async (req) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in again' }];
  s.u.revokeBefore = Date.now(); saveDb();
  return [200, { ok: true, token: sign(s.phone) }];
};
routes['POST /api/me/close'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in again' }];
  if (limited('close:' + s.phone, 5, 36e5)) return [429, { ok: false, error: 'Too many tries, wait a while' }];
  if (String(body.confirm || '') !== 'CLOSE') return [400, { ok: false, error: 'Type CLOSE to confirm' }];
  if (s.u.ph && !safeEq(pinHash(body.pin || '', s.u.salt), s.u.ph)) return [200, { ok: false, error: 'Wrong PIN' }];
  s.u.closed = Date.now(); saveDb();
  return [200, { ok: true, reopenDays: 30 }];
};

// Editorial articles: 8 types, one canonical article plus optional translations, drafts and published, every change to a published article is kept in a correction history.
const ED_TYPES = { result: 'Match report', preview: 'Match preview', player: 'Player spotlight', tournament: 'Tournament update', ground: 'Ground and venue', auction: 'Auction news', announce: 'Announcement', feature: 'Feature' };
const ED_LANGS = ['te', 'hi'];
const edBag = () => (db.shared.editorial = db.shared.editorial || {});
const edT = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const edBody = b => (Array.isArray(b) ? b : String(b || '').split(/\n+/)).map(x => edT(x, 1500)).filter(Boolean).slice(0, 12);
const edPub = (a, editor) => ({ id: a.id, type: a.type, typeName: ED_TYPES[a.type], h: a.h, sub: a.sub, body: a.body, tr: a.tr || {}, status: a.status, by: a.byName, t: a.t, updated: a.updated, history: (a.history || []).map(x => ({ t: x.t, note: x.note, by: x.byName, ...(editor ? { prev: x.prev } : {}) })) });
routes['GET /api/editorial'] = async (req, body) => {
  const s = grUser(req), ed = !!(s && ['admin', 'scorer'].includes(s.u.role));
  let L = Object.values(edBag());
  if (body.id) { const a = edBag()[String(body.id)]; if (!a || (a.status !== 'published' && !ed)) return [404, { ok: false, error: 'Article not found' }]; return [200, { ok: true, item: edPub(a, ed), types: ED_TYPES }]; }
  if (!(ed && body.all)) L = L.filter(a => a.status === 'published');
  return [200, { ok: true, types: ED_TYPES, editor: ed, items: L.sort((a, b) => b.updated - a.updated).slice(0, 60).map(a => edPub(a, false)) }];
};
routes['POST /api/editorial'] = async (req, body) => {
  const s = grUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (!['admin', 'scorer'].includes(s.u.role)) return [403, { ok: false, error: 'Only scorers and admins can write articles' }];
  if (limited('ed:' + s.phone, 60, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  if (!ED_TYPES[body.type]) return [400, { ok: false, error: 'Choose an article type' }];
  const h = edT(body.h, 160), sub = edT(body.sub, 300), bd = edBody(body.body);
  if (h.length < 5) return [400, { ok: false, error: 'Write a headline (5+ letters)' }]; if (!bd.length) return [400, { ok: false, error: 'Write the article text' }];
  const tr = {}; for (const l of ED_LANGS) { const t = body.tr && body.tr[l]; if (t && (t.h || t.body)) { const tb = edBody(t.body); if (edT(t.h, 160) && tb.length) tr[l] = { h: edT(t.h, 160), sub: edT(t.sub, 300), body: tb }; } }
  const status = body.publish ? 'published' : 'draft', now = Date.now();
  let a = body.id ? edBag()[String(body.id)] : null;
  if (body.id && !a) return [404, { ok: false, error: 'Article not found' }];
  if (a) {
    if (a.by !== s.phone && s.u.role !== 'admin') return [403, { ok: false, error: 'Only the author or an admin can change this article' }];
    const changed = a.h !== h || a.sub !== sub || JSON.stringify(a.body) !== JSON.stringify(bd) || JSON.stringify(a.tr || {}) !== JSON.stringify(tr);
    if (a.status === 'published' && changed) {
      const note = edT(body.note, 200); if (note.length < 3) return [400, { ok: false, error: 'This article is already published. Say what you corrected (3+ letters)' }];
      (a.history = a.history || []).push({ t: now, note, by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), prev: { h: a.h, sub: a.sub, body: a.body } });
    }
    Object.assign(a, { type: body.type, h, sub, body: bd, tr, status, updated: now }); if (status === 'published' && !a.t) a.t = now;
  } else {
    const id = 'ed' + crypto.randomBytes(5).toString('hex'); a = edBag()[id] = { id, type: body.type, h, sub, body: bd, tr, status, by: s.phone, byName: String(s.u.nick || s.u.name || '').slice(0, 30), t: status === 'published' ? now : 0, updated: now, history: [] };
  }
  saveDb(); return [200, { ok: true, item: edPub(a, true) }];
};
// ---------- Teams and players registry (like CricHeroes / CrickPro): unique team names, players found by name or mobile, no duplicate players, creator/admin rights, verification by a registered account with the same mobile ----------
const RG_ROLES = ['BAT', 'BOWL', 'AR', 'WK'], RG_BAT = ['Right-hand', 'Left-hand'], RG_BOWL = ['', 'Right-arm fast', 'Right-arm medium', 'Off spin', 'Left-arm fast', 'Left-arm spin', 'Leg spin'], RG_LEVELS = ['national', 'state', 'district', 'club', 'academy', 'corporate', 'school', 'college'], RG_MAX = 30;
const rgTeams = () => (db.shared.rgTeams = db.shared.rgTeams || {}), rgPlayers = () => (db.shared.rgPlayers = db.shared.rgPlayers || {});
const rgStr = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const rgKey = n => String(n || '').toLowerCase().replace(/[^a-z0-9ऀ-෿]/g, '');   // "Hyderabad  Hawks!" and "hyderabadhawks" are the same team
const rgDigits = v => String(v || '').replace(/\D/g, '');
const rgPhone = v => { const d = rgDigits(v); return d.length >= 7 && d.length <= 15 ? d.slice(-10) : ''; };   // compare on the last 10 digits
const rgMask = ph => ph ? '••••••' + ph.slice(-4) : '';
const rgLinked = p => !!p.acct || !!p.ph && Object.entries(db.users || {}).some(([k, u]) => rgPhone(u.e164 || k) === p.ph);   // verified = a registered account uses this mobile
const rgUser = req => { const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone]; if (u) promote(u, phone); return u ? { phone, u } : null; };
const rgCan = (t, s) => t.creator === s.phone || (t.admins || []).includes(s.phone) || s.u.role === 'admin';
const rgCode = p => 'SH' + String(p.id).slice(1, 9).toUpperCase();
const rgPubP = (p, extra) => ({ id: p.id, code: rgCode(p), name: p.name, role: p.role, bat: p.bat, bowl: p.bowl, jersey: p.jersey, verified: rgLinked(p), mobile: rgMask(p.ph), teams: Object.values(rgTeams()).filter(t => t.members.includes(p.id)).map(t => t.name).slice(0, 5), ...(extra || {}) });
const rgPubT = (t, full) => ({ id: t.id, name: t.name, short: t.short, city: t.city, level: t.level, country: t.country, state: t.state, color: t.color, preset: t.preset, logo: t.logo || null, captain: t.captain || '', n: t.members.length, ...(full ? { players: t.members.map(id => rgPlayers()[id]).filter(Boolean).map(p => rgPubP(p)) } : {}) });
const rgTeamFields = (t, b) => {
  if ('city' in b) t.city = rgStr(b.city, 40); if ('state' in b) t.state = rgStr(b.state, 40); if ('country' in b) t.country = rgStr(b.country, 40);
  if ('level' in b) t.level = RG_LEVELS.includes(b.level) ? b.level : 'club'; if ('short' in b) t.short = rgStr(b.short, 4).toUpperCase().replace(/[^A-Z0-9]/g, '') || t.short;
  if ('color' in b && /^#[0-9a-f]{6}$/i.test(b.color)) t.color = b.color; if ('preset' in b && Number.isInteger(+b.preset) && +b.preset >= 0 && +b.preset <= 5) t.preset = +b.preset;
  if ('logo' in b) t.logo = typeof b.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.logo) && b.logo.length <= 90000 ? b.logo : null;
};
routes['GET /api/reg/teams'] = async (req, body) => {
  const q = rgKey(body.q); const all = Object.values(rgTeams());
  const items = (q ? all.filter(t => rgKey(t.name).includes(q) || (t.short || '').toLowerCase() === String(body.q || '').toLowerCase()) : all.slice(-20).reverse()).slice(0, 20).map(t => rgPubT(t));
  return [200, { ok: true, items }];
};
routes['GET /api/reg/team'] = async (req, body) => { const t = rgTeams()[String(body.id || '')]; return t ? [200, { ok: true, team: rgPubT(t, true) }] : [404, { ok: false, error: 'Team not found' }]; };
routes['POST /api/reg/teams'] = async (req, body) => {
  const s = rgUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('rgt:' + s.phone, 30, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const name = rgStr(body.name, 30); if (name.length < 2) return [400, { ok: false, error: 'Enter the team name' }];
  const ex = Object.values(rgTeams()).find(t => rgKey(t.name) === rgKey(name));
  if (ex) return [409, { ok: false, error: 'A team named "' + ex.name + '" already exists. Team names are unique.', existing: rgPubT(ex), mine: rgCan(ex, s) }];
  const id = 't' + crypto.randomBytes(5).toString('hex'), t = { id, name, short: rgStr(body.short, 4).toUpperCase().replace(/[^A-Z0-9]/g, '') || name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'TM', city: '', state: '', country: '', level: 'club', color: '#2563eb', preset: 0, logo: null, creator: s.phone, admins: [], captain: '', members: [], t: Date.now() };
  rgTeamFields(t, body); rgTeams()[id] = t; saveDb(); return [200, { ok: true, team: rgPubT(t, true) }];
};
routes['PUT /api/reg/teams'] = async (req, body) => {   // only the creator, a team admin or an app admin can change team details or the logo
  const s = rgUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const t = rgTeams()[String(body.id || '')]; if (!t) return [404, { ok: false, error: 'Team not found' }];
  if (!rgCan(t, s)) return [403, { ok: false, error: 'Only the team creator or an admin can change this team' }];
  if ('name' in body) { const n = rgStr(body.name, 30); if (n.length < 2) return [400, { ok: false, error: 'Enter the team name' }]; if (Object.values(rgTeams()).some(o => o.id !== t.id && rgKey(o.name) === rgKey(n))) return [409, { ok: false, error: 'That team name is taken' }]; t.name = n; }
  rgTeamFields(t, body); saveDb(); return [200, { ok: true, team: rgPubT(t, true) }];
};
routes['GET /api/reg/players'] = async (req, body) => {   // search by name, or exact mobile number; mobile numbers are never returned (only masked)
  const raw = rgStr(body.q, 40), ph = /^[\d\s+()-]{7,}$/.test(raw) ? rgPhone(raw) : '', k = rgKey(raw), idq = /^(sh[0-9a-f]{8}|p[0-9a-f]{10})$/i.test(raw.replace(/[\s-]/g, '')) ? raw.replace(/[\s-]/g, '').toLowerCase() : ''; if (!ph && !idq && k.length < 2) return [200, { ok: true, items: [] }];
  const items = Object.values(rgPlayers()).filter(p => idq ? (rgCode(p).toLowerCase() === idq || p.id === idq) : ph ? p.ph === ph : rgKey(p.name).includes(k)).slice(0, 20).map(p => rgPubP(p));   // search by ID, mobile number or name
  return [200, { ok: true, items }];
};
routes['GET /api/reg/player'] = async (req, body) => {   // public profile card (opened by the player's QR code)
  const q = String(body.id || '').replace(/[\s-]/g, '').toLowerCase(), p = Object.values(rgPlayers()).find(x => x.id === q || rgCode(x).toLowerCase() === q);
  return p ? [200, { ok: true, player: rgPubP(p) }] : [404, { ok: false, error: 'Player not found' }];
};
routes['GET /api/reg/me'] = async (req) => {   // my own player ID card (created once, linked to my account)
  const s = rgUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const ph = rgPhone(s.u.e164 || s.phone);
  let p = Object.values(rgPlayers()).find(x => x.acct === s.phone || (ph && x.ph === ph));
  if (!p) { const id = 'p' + crypto.randomBytes(5).toString('hex'); p = { id, name: rgStr(s.u.nick || s.u.name || 'Player', 40), ph, acct: s.phone, role: 'BAT', bat: 'Right-hand', bowl: '', jersey: 0, by: s.phone, t: Date.now() }; rgPlayers()[id] = p; saveDb(); }
  else if (!p.acct) { p.acct = s.phone; saveDb(); }
  return [200, { ok: true, player: rgPubP(p) }];
};
routes['POST /api/reg/players'] = async (req, body) => {   // create a player (or return the existing one for the same mobile) and optionally add to a team
  const s = rgUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  if (limited('rgp:' + s.phone, 120, 36e5)) return [429, { ok: false, error: 'Too many requests, slow down' }];
  const name = rgStr(body.name, 40); if (name.length < 2) return [400, { ok: false, error: 'Enter the player name' }];
  const ph = rgPhone(body.phone); if (body.phone && !ph) return [400, { ok: false, error: 'Enter a valid mobile number' }];
  let t = null; if (body.team) { t = rgTeams()[String(body.team)]; if (!t) return [404, { ok: false, error: 'Team not found' }]; if (!rgCan(t, s)) return [403, { ok: false, error: 'Only the team creator or an admin can add players' }]; if (t.members.length >= RG_MAX) return [409, { ok: false, error: 'A team can have at most ' + RG_MAX + ' players' }]; }
  let p = ph ? Object.values(rgPlayers()).find(x => x.ph === ph) : null, existing = !!p;
  if (!p) { const id = 'p' + crypto.randomBytes(5).toString('hex'); p = { id, name, ph, role: RG_ROLES.includes(body.role) ? body.role : 'BAT', bat: RG_BAT.includes(body.bat) ? body.bat : 'Right-hand', bowl: RG_BOWL.includes(body.bowl) ? body.bowl : '', jersey: Math.max(0, Math.min(999, Math.floor(+body.jersey) || 0)), by: s.phone, t: Date.now() }; rgPlayers()[id] = p; }
  if (t && !t.members.includes(p.id)) t.members.push(p.id);
  saveDb(); return [200, { ok: true, existing, player: rgPubP(p), team: t ? rgPubT(t, true) : undefined }];
};
routes['POST /api/reg/members'] = async (req, body) => {   // add / remove a player in a team, or set the captain
  const s = rgUser(req); if (!s) return [401, { ok: false, error: 'Please sign in first' }];
  const t = rgTeams()[String(body.team || '')], p = rgPlayers()[String(body.player || '')]; if (!t || !p) return [404, { ok: false, error: 'Team or player not found' }];
  if (!rgCan(t, s)) return [403, { ok: false, error: 'Only the team creator or an admin can change the squad' }];
  const act = String(body.act || 'add');
  if (act === 'add') { if (!t.members.includes(p.id)) { if (t.members.length >= RG_MAX) return [409, { ok: false, error: 'A team can have at most ' + RG_MAX + ' players' }]; t.members.push(p.id); } }
  else if (act === 'remove') { t.members = t.members.filter(x => x !== p.id); if (t.captain === p.id) t.captain = ''; }   // the player and his history stay
  else if (act === 'captain') { if (!t.members.includes(p.id)) return [409, { ok: false, error: 'Add the player to the team first' }]; t.captain = p.id; }
  else return [400, { ok: false, error: 'Bad action' }];
  saveDb(); return [200, { ok: true, team: rgPubT(t, true) }];
};
routes['GET /api/find-match'] = async (req) => {   // what does the provider actually list? e.g. /api/find-match?q=india
  const q = String(new URL(req.url, 'http://x').searchParams.get('q') || '').toLowerCase().slice(0, 40);
  let d = null; try { d = await cdLive(); } catch (e) { return [200, { ok: false, error: e.message }]; }
  const hit = (d.matches || []).filter(m => !q || (m.name + ' ' + (m.seriesName || '')).toLowerCase().includes(q)).slice(0, 40).map(m => ({ name: m.name, type: m.type, series: m.seriesName, date: m.time || m.date, started: m.started, ended: m.ended }));
  return [200, { ok: true, total: (d.matches || []).length, found: hit.length, hit }];
};
routes['GET /api/status'] = async () => { const x = svcStatus(); return [200, { ok: true, emailReady: x.email.ready, smsReady: x.sms.ready, liveReady: x.live.ready }]; };
const fbCache = new Map();
async function fbCached(key, ttl, fn) {
  const h = fbCache.get(key); if (h && Date.now() - h.t < ttl) return h.d;
  const d = await fn(); fbCache.set(key, { t: Date.now(), d }); if (fbCache.size > 300) fbCache.clear(); return d;
}
// Other sports (basketball, volleyball, handball, hockey, rugby, football) from Highlightly. The free plan is ~100 requests a day, so lists are cached and a daily budget is enforced.
let APP_PAGE = null;
function appPage() {
  if (APP_PAGE) return APP_PAGE;
  const html = Buffer.from(fs.readFileSync(new URL('./app-index.html', import.meta.url), 'utf8').replace('__SH_BUILD__', String(E.RENDER_GIT_COMMIT || '').slice(0, 7) || 'local').replace('</body>', SERVED_BODY_TAIL + '</body>').replace('</head>', '<style id="sh-main-live-reference">' + fs.readFileSync(new URL('./public/main-live-reference.css', import.meta.url), 'utf8') + '</style><script>' + fs.readFileSync(new URL('./public/match-market-display.js', import.meta.url), 'utf8') + '</script></head>'));
  const page = splitAppScripts(html.toString('utf8'));
  return (APP_PAGE = { html: page, gz: zlib.gzipSync(page, { level: 9 }), br: zlib.brotliCompressSync(page, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } }), etag: '"' + crypto.createHash('sha1').update(page).digest('hex').slice(0, 24) + '"' });
}
// Phones: the app's two big inline scripts (about 4 MB) move into their own files named by content.
// The page itself shrinks to a few hundred KB, and the scripts are kept by the phone for a year (they change name when they change),
// so a phone opens the app without downloading and re-reading 4 MB of code every time. Same code, same order, nothing deferred.
const APP_JS = new Map();
function splitAppScripts(text) {
  const out = text.replace(/<script>([\s\S]*?)<\/script>/g, (all, code) => {
    if (code.length < 50000) return all;
    const body = Buffer.from(code, 'utf8'), name = crypto.createHash('sha1').update(body).digest('hex').slice(0, 20) + '.js';
    if (!APP_JS.has(name)) APP_JS.set(name, { body, gz: zlib.gzipSync(body, { level: 9 }), br: zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }) });
    return '<script src="/app-js/' + name + '"></script>';
  });
  return Buffer.from(out, 'utf8');
}
const hlCache = new Map(); let hlDay = { d: '', n: 0 }, tnDay = { d: '', n: 0 };
const HL_DAILY = +E.HIGHLIGHTLY_DAILY_BUDGET || 85, HL_TTL = (+E.HIGHLIGHTLY_CACHE_SECONDS || 600) * 1000;
routes['GET /api/sx/live'] = async (req, body, ip) => {
  const sport = String(body.sport || '');
  const espnOnly = ESPN_SPORTS.includes(sport) && !HL;   // no Highlightly key: free ESPN scoreboards for football and rugby
  if (espnOnly) {
    if (limited('sxl:' + ip, 120, 6e4)) return [429, { ok: false, error: 'Too many requests, wait a moment' }];
    const ek = 'espn' + sport, eh = hlCache.get(ek); if (eh && Date.now() - eh.t < 60e3) return [200, { ok: true, matches: eh.d, updated: new Date(eh.t).toISOString(), source: 'espn' }];
    try { const d = await ESPN.list(sport); hlCache.set(ek, { t: Date.now(), d }); return [200, { ok: true, matches: d, updated: new Date().toISOString(), source: 'espn' }]; }
    catch (e) { return eh ? [200, { ok: true, matches: eh.d, stale: true, updated: new Date(eh.t).toISOString(), source: 'espn' }] : [502, { ok: false, error: 'Live feed unavailable right now' }]; }
  }
  if (!(sport === 'tennis' ? TN : HL)) return [200, { ok: false, error: 'This sport feed is not connected yet' }];
  if (sport !== 'tennis' && !HL_SPORTS.includes(sport)) return [400, { ok: false, error: 'Unknown sport' }];
  if (limited('sxl:' + ip, 120, 6e4)) return [429, { ok: false, error: 'Too many requests, wait a moment' }];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : new Date().toISOString().slice(0, 10), k = sport + date, hit = hlCache.get(k);
  if (hit && Date.now() - hit.t < HL_TTL) return [200, { ok: true, matches: hit.d, updated: new Date(hit.t).toISOString(), date }];
  const today = new Date().toISOString().slice(0, 10); if (hlDay.d !== today) hlDay = { d: today, n: 0 }; if (tnDay.d !== today) tnDay = { d: today, n: 0 };
  const dd = sport === 'tennis' ? tnDay : hlDay;
  if (dd.n >= HL_DAILY) return hit ? [200, { ok: true, matches: hit.d, stale: true, note: 'Free plan daily limit reached; refreshes tomorrow', updated: new Date(hit.t).toISOString(), date }] : [200, { ok: false, error: 'Free plan daily limit reached; try again tomorrow' }];
  dd.n++;
  try { const d = sport === 'tennis' ? await TN.list() : await HL.list(sport, date); hlCache.set(k, { t: Date.now(), d }); if (hlCache.size > 60) hlCache.clear(); return [200, { ok: true, matches: d, updated: new Date().toISOString(), date }]; }
  catch (e) { return hit ? [200, { ok: true, matches: hit.d, stale: true, updated: new Date(hit.t).toISOString(), date }] : [502, { ok: false, error: String(e.message || 'Sport feed error').slice(0, 160) }]; }
};
routes['GET /api/admin/sx-probe'] = async (req, body) => {   // admin only: shows the real shape the provider sends, so the app can be matched to it (no key is printed)
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone); if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can see this' }];
  if (String(body.sport) === 'tennis') { if (!TN) return [200, { ok: false, error: 'Live Tennis key is not set' }]; try { return [200, { ok: true, sport: 'tennis', ...(await TN.raw()), usedToday: hlDay.n }]; } catch (e) { return [200, { ok: false, error: String(e.message || 'error').slice(0, 200) }]; } }
  if (String(body.sport) === 'cricket') {   // Highlightly Cricket API: shows the real list + one match detail so ball-by-ball/scorecard fields can be checked
    const key = E.HIGHLIGHTLY_KEY; if (!key) return [200, { ok: false, error: 'Highlightly key is not set' }];
    try {
      const get = async path => { const r = await fetch('https://cricket.highlightly.net' + path, { headers: { 'x-rapidapi-key': key }, signal: AbortSignal.timeout(12000) }); const t = await r.text(); return { status: r.status, text: t }; };
      const day = new Date().toISOString().slice(0, 10), L = await get('/matches?limit=8&date=' + day);
      let list = null; try { list = JSON.parse(L.text); } catch {}
      const arr = list && Array.isArray(list.data) ? list.data : [], pick = arr.find(m => m && m.state && /live|progress|innings/i.test(String(m.state.description || ''))) || arr[0];
      const D = pick && pick.id != null ? await get('/matches/' + pick.id) : null;
      return [200, { ok: L.status === 200, sport: 'cricket', listStatus: L.status, listCount: arr.length, listSample: L.text.slice(0, 900), pickedId: pick ? pick.id : null, detailStatus: D ? D.status : null, detail: D ? D.text.slice(0, 2400) : null }];
    } catch (e) { return [200, { ok: false, error: String(e.message || 'error').slice(0, 200) }]; }
  }
  if (!HL) return [200, { ok: false, error: 'Highlightly key is not set' }];
  if (body.kind && body.id) { try { hlDay.n++; const j = await HL.detail(String(body.sport), String(body.kind), String(body.id)); return [200, { ok: true, kind: body.kind, json: JSON.stringify(j).slice(0, 6000) }]; } catch (e) { return [200, { ok: false, error: String(e.message || 'error').slice(0, 200) }]; } }
  const sport = HL_SPORTS.includes(String(body.sport)) ? String(body.sport) : 'basketball';
  try { return [200, { ok: true, sport, ...(await HL.raw(sport, new Date().toISOString().slice(0, 10))), usedToday: hlDay.n }]; } catch (e) { return [200, { ok: false, error: String(e.message || 'error').slice(0, 200) }]; }
};
routes['GET /api/fb/live'] = async (req, body, ip) => {
  if (!FB) return [200, { ok: false, error: 'Football feed is not connected yet (admin: add the Sportmonks football token)' }];
  if (limited('fbl:' + ip, 120, 6e4)) return [429, { ok: false, error: 'Too many requests, wait a moment' }];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : new Date().toISOString().slice(0, 10);
  try { const matches = await fbCached('l' + date, 15e3, () => FB.list(date)); return [200, { ok: true, matches, updated: new Date().toISOString(), date }]; }
  catch (e) { const stale = fbCache.get('l' + date); if (stale) return [200, { ok: true, matches: stale.d, stale: true, updated: new Date(stale.t).toISOString(), date }]; return [502, { ok: false, error: String(e.message || 'Football feed error').slice(0, 160) }]; }
};
routes['GET /api/fb/match'] = async (req, body, ip) => {
  if (!FB) return [200, { ok: false, error: 'Football feed is not connected yet' }];
  if (limited('fbm:' + ip, 120, 6e4)) return [429, { ok: false, error: 'Too many requests, wait a moment' }];
  const id = String(body.id || '').replace(/^fb/, ''); if (!/^\d{1,12}$/.test(id)) return [400, { ok: false, error: 'Bad match id' }];
  try { const m = await fbCached('m' + id, 12e3, () => FB.match(id)); return [200, { ok: true, match: m }]; }
  catch (e) { const stale = fbCache.get('m' + id); if (stale) return [200, { ok: true, match: stale.d, stale: true }]; return [502, { ok: false, error: String(e.message || 'Football feed error').slice(0, 160) }]; }
};
// Home page extras: sponsor banners (Ads), channel links and a real YouTube latest-videos feed. Admin sets them in the app; everyone can read them.
const SH_YT_ID = 'UCEZj3e0XMZJmOQ7VteUM7Vg';   // SH Sports Club (handle @SHSPORTSCLUB. with trailing dot; @SHSPORTSCLUB without the dot is another channel), the app's own channel
const homeCfg = () => { const c = (db.shared.homeCfg = db.shared.homeCfg || { ads: [], links: {}, yt: '', pins: [] }); if (!c.yt && !c.ytTouched) c.yt = SH_YT_ID; return c; };
/* channel id from a pasted link: handles ?si= tracking, m./music., no https, trailing dots in handles, /channel/UC... */
const ytParse = raw => { let r = String(raw || '').trim(); const id = (/(UC[\w-]{22})/.exec(r) || [])[1]; if (id) return { id, handle: '' };
  r = r.replace(/[?#].*$/, '').replace(/^https?:\/\//i, '').replace(/^(www\.|m\.|music\.)/i, '').replace(/^youtube\.com\//i, '').replace(/\/+$/, '');
  return /^@[\w.-]{2,60}$/.test(r) ? { id: '', handle: r } : { id: '', handle: '' }; };
const okLink = v => /^https:\/\/[^\s]{3,300}$/i.test(String(v || '')) ? String(v) : '';
routes['GET /api/home-config'] = async () => { const c = homeCfg(); return [200, { ok: true, ads: c.ads, links: c.links, pins: c.pins, youtube: !!c.yt }]; };
routes['POST /api/admin/home-config'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone); if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can change the home page' }];
  const c = homeCfg(), act = String(body.act || '');
  if (act === 'addAd') {
    const img = String(body.img || ''), link = okLink(body.link); if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(img) || img.length > 350000) return [400, { ok: false, error: 'Add a banner image under 250 KB' }];
    if (c.ads.length >= 8) return [400, { ok: false, error: 'Up to 8 banners' }];
    c.ads.push({ id: crypto.randomUUID().slice(0, 8), img, link, title: String(body.title || '').slice(0, 60) });
  } else if (act === 'rmAd') c.ads = c.ads.filter(a => a.id !== String(body.id));
  else if (act === 'links') { const L = {}; for (const k of ['youtube', 'instagram', 'facebook', 'whatsapp', 'x', 'telegram']) { const v = okLink(body[k]); if (v) L[k] = v; } c.links = L; }
  else if (act === 'yt') {   // channel id (UC...), channel URL, or @handle URL
    const raw = String(body.yt || '').trim(); const pz = ytParse(raw); let id = pz.id;
    if (!id && pz.handle) { try { const r = await fetch('https://www.youtube.com/' + pz.handle, { signal: AbortSignal.timeout(10000), headers: { 'accept-language': 'en' } }), t = await r.text(); id = (/"channelId":"(UC[\w-]{22})"/.exec(t) || /channel_id=(UC[\w-]{22})/.exec(t) || [])[1] || ''; } catch { /* handled below */ }
      if (!id && pz.handle.toLowerCase() === '@shsportsclub.') id = SH_YT_ID; }
    if (raw && !id) return [400, { ok: false, error: 'Could not find that YouTube channel. Paste the channel link or the id that starts with UC' }];
    c.yt = id; c.ytTouched = 1; socCache.clear();
  } else if (act === 'addPin') { const link = okLink(body.link), title = String(body.title || '').trim().slice(0, 120); if (!link || !title) return [400, { ok: false, error: 'Add a title and an https link' }]; if (c.pins.length >= 10) return [400, { ok: false, error: 'Up to 10 pinned posts' }]; c.pins.unshift({ id: crypto.randomUUID().slice(0, 8), title, link, note: String(body.note || '').slice(0, 160) }); }
  else if (act === 'rmPin') c.pins = c.pins.filter(x => x.id !== String(body.id));
  else return [400, { ok: false, error: 'Unknown action' }];
  saveDb(); return [200, { ok: true, ads: c.ads, links: c.links, pins: c.pins, youtube: !!c.yt }];
};
const socCache = new Map();
routes['GET /api/social/feed'] = async (req, body, ip) => {
  const c = homeCfg(); if (!c.yt) return [200, { ok: true, items: [], youtube: false }];
  if (limited('soc:' + ip, 60, 6e4)) return [429, { ok: false, error: 'Too many requests, wait a moment' }];
  const hit = socCache.get(c.yt); if (hit && Date.now() - hit.t < 600000) return [200, { ok: true, items: hit.d, youtube: true }];
  try {
    const r = await fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + c.yt, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('YouTube feed ' + r.status);
    const x = await r.text(), items = [...x.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 8).map(m => { const e = m[1], g = re => (re.exec(e) || [])[1] || '', un = t => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"), id = g(/<yt:videoId>([\w-]{11})</);
      return { id, title: un(g(/<title>([\s\S]*?)<\/title>/)), link: 'https://www.youtube.com/watch?v=' + id, thumb: id ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : '', published: g(/<published>([^<]+)</) }; }).filter(i => i.id);
    socCache.set(c.yt, { t: Date.now(), d: items }); return [200, { ok: true, items, youtube: true }];
  } catch (e) { return hit ? [200, { ok: true, items: hit.d, stale: true, youtube: true }] : [502, { ok: false, error: String(e.message || 'Feed error').slice(0, 120) }]; }
};
routes['GET /api/admin/users-count'] = async (req) => {   // admin only: how many people have registered
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone);
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can see this' }];
  const all = Object.values(db.users), day = Date.now() - 864e5;
  viewPrune(); const watching = new Set(); for (const m of viewMap.values()) for (const v of m.keys()) watching.add(v);
  return [200, { ok: true, total: all.length, today: all.filter(x => (x.created || 0) > day).length, live: watching.size }];
};
routes['GET /api/admin/users'] = async (req) => {   // admin only: details of everyone registered so far (newest first)
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone);
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can see this' }];
  const list = Object.entries(db.users).map(([k, x]) => ({
    id: k, nick: String(x.nick || x.name || ''), kind: String(x.kind || ''), role: promote(x, k).role,
    phone: k.startsWith('e:') ? '' : String(x.e164 || x.phone || k), email: String(x.email || (k.startsWith('e:') ? k.slice(2) : '')),
    loc: x.loc || null, age: x.age == null ? '' : x.age, shid: x.shid || '', pid: x.shPid || '', created: x.created || 0, closed: !!x.closed
  })).sort((a, b) => (b.created || 0) - (a.created || 0));
  return [200, { ok: true, total: list.length, users: list }];
};
routes['GET /api/admin/scorers'] = async (req) => {   // who can score matches: admins see and manage the Scorer list from the app
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone);
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can see this' }];
  const list = Object.entries(db.users).filter(([k, x]) => ['admin', 'scorer'].includes(promote(x, k).role)).map(([k, x]) => ({ id: k.startsWith('e:') ? k.slice(2) : k, nick: x.nick || x.name || '', role: x.role, fixed: ADMINS.includes(k) || SCORERS.includes(k) }));
  return [200, { ok: true, scorers: list, invited: Object.entries(db.invites || {}).filter(([, v]) => v === 'scorer').map(([k]) => k.startsWith('e:') ? k.slice(2) : k) }];
};
routes['POST /api/admin/scorers'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone);
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can change scorers' }];
  const raw = String(body.id || '').trim(); if (!raw) return [400, { ok: false, error: 'Enter an email or mobile number' }];
  const P = pk({ phone: raw, cc: body.cc }), key = P.key;
  if (!validIntl(P)) return [400, { ok: false, error: BADNUM }];
  const want = body.role === 'viewer' ? 'viewer' : 'scorer', t = db.users[key];
  db.invites = db.invites || {};
  if (t) {
    if (t.role === 'admin' || ADMINS.includes(key)) return [400, { ok: false, error: 'That account is an Admin already' }];
    if (want === 'viewer' && SCORERS.includes(key)) return [400, { ok: false, error: 'This scorer is fixed in the server settings (SCORER_PHONES)' }];
    t.role = want; delete db.invites[key]; saveDb();
    return [200, { ok: true, applied: true }];
  }
  if (want === 'scorer') db.invites[key] = 'scorer'; else delete db.invites[key];
  saveDb();
  return [200, { ok: true, applied: false, note: 'This person has no account yet. They become a Scorer when they register with this ' + (P.isEmail ? 'email.' : 'number.') }];
};
routes['GET /api/admin/provider-key'] = async (req) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can see this' }];
  return [200, { ok: true, sportmonks: !!SM, source: SM_TOKEN ? 'server environment' : db.providerKeys.sportmonks ? 'saved in app' : 'none', cricketdata: !!CRIC_KEY, highlightly: !!HL, football: !!FB, footballSource: FB_TOKEN ? 'server environment' : db.providerKeys.football ? 'saved in app' : 'none' }];
};
routes['POST /api/admin/provider-key'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can change data provider keys' }];
  if (limited('pk:' + phone, 10, 36e5)) return [429, { ok: false, error: 'Too many attempts' }];
  if (body.highlightly !== undefined || body.clearHighlightly) {
    if (body.clearHighlightly === true) { delete db.providerKeys.highlightly; if (!HL_KEY) HL = null; saveDb(); return [200, { ok: true, highlightly: !!HL }]; }
    const hk = String(body.highlightly || '').trim();
    if (!/^[A-Za-z0-9_\-]{16,200}$/.test(hk)) return [400, { ok: false, error: 'That does not look like a Highlightly key (letters and numbers, 16+ characters)' }];
    if (HL_KEY) return [409, { ok: false, error: 'A Highlightly key is already set in the server environment, which takes priority' }];
    db.providerKeys.highlightly = hk; HL = createHighlightly({ key: hk, base: E.HIGHLIGHTLY_BASE || undefined }); saveDb();
    return [200, { ok: true, highlightly: true }];
  }
  if (body.football !== undefined || body.clearFootball) {
    if (body.clearFootball === true) { delete db.providerKeys.football; if (!FB_TOKEN) FB = null; saveDb(); return [200, { ok: true, football: !!FB }]; }
    const ft = String(body.football || '').trim();
    if (!/^[A-Za-z0-9_\-]{16,200}$/.test(ft)) return [400, { ok: false, error: 'That does not look like a Sportmonks football token (letters and numbers, 16+ characters)' }];
    if (FB_TOKEN) return [409, { ok: false, error: 'A football token is already set in the server environment, which takes priority' }];
    db.providerKeys.football = ft; FB = createFootball({ token: ft, base: E.FOOTBALL_BASE || undefined }); saveDb();
    return [200, { ok: true, football: true }];
  }
  if (body.clear === true || body.clear === 1) { delete db.providerKeys.sportmonks; if (!SM_TOKEN) SM = null; saveDb(); return [200, { ok: true, sportmonks: !!SM }]; }
  const t = String(body.sportmonks || '').trim();
  if (!/^[A-Za-z0-9_\-]{16,200}$/.test(t)) return [400, { ok: false, error: 'That does not look like a Sportmonks token (letters and numbers, 16+ characters)' }];
  if (SM_TOKEN) return [409, { ok: false, error: 'A token is already set in the server environment, which takes priority' }];
  db.providerKeys.sportmonks = t; SM = createSportmonks({ token: t, base: E.SPORTMONKS_BASE || undefined }); saveDb();
  return [200, { ok: true, sportmonks: true }];
};
routes['POST /api/admin/probe'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can see this' }];
  if (!SM) {   // CricketData: show exactly what the key is allowed to read (plan, hits, ball by ball) without printing the key
    if (!CRIC_KEY) return [200, { ok: false, error: 'Neither CRIC_API_KEY nor SPORTMONKS_TOKEN is set on the server' }];
    try {
      const L = (await liveMatches()).matches || [], m = L.find(x => x.id === body.id) || L.find(x => x.started && !x.ended) || L.find(x => x.started) || L[0];
      if (!m) return [200, { ok: false, error: 'CricketData returned no matches' }];
      const out = [`Provider: CricketData · match: ${m.name} (${m.id}) · started=${m.started} ended=${m.ended}`];
      for (const ep of ['match_bbb', 'match_scorecard']) {
        const j = await (await fetch(`${CRIC_BASE}/${ep}?apikey=${encodeURIComponent(CRIC_KEY)}&id=${encodeURIComponent(m.id)}`, { signal: AbortSignal.timeout(12000) })).json();
        const d = j.data, n = Array.isArray(d) ? d.length : d && Array.isArray(d.bbb) ? d.bbb.length : d && Array.isArray(d.scorecard) ? d.scorecard.length : 0;
        out.push('', `${ep}: status=${j.status}${j.reason ? ' · reason: ' + j.reason : ''}`, `hits today: ${j.info && j.info.hitsToday} of ${j.info && j.info.hitsLimit}`, `rows: ${n}${d && !Array.isArray(d) ? ' · fields: ' + Object.keys(d).slice(0, 12).join(', ') : ''}`);
        if (ep === 'match_bbb' && n) out.push('first row: ' + JSON.stringify((Array.isArray(d) ? d : d.bbb)[0]).slice(0, 400));
      }
      return [200, { ok: true, id: m.id, fixture: out.join('\n') }];
    } catch (e) { return [200, { ok: false, error: String(e.message).slice(0, 300) }]; }
  }
  const id = String(body.id || '').replace(/\D/g, '');
  try {
    let fid = id;
    if (!fid) { const L = await SM.liveMatches(); const m = L.find(x => x.started) || L[0]; if (!m) return [200, { ok: false, error: 'Sportmonks returned no fixtures' }]; fid = m.id.replace(/^sm/, ''); }
    return [200, { ok: true, id: fid, ...(await SM.probe(fid)) }];
  } catch (e) { return [200, { ok: false, error: String(e.message).slice(0, 300) }]; }
};
routes['POST /api/admin/status'] = async (req, body) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can see this' }];
  const out = { ok: true, status: svcStatus() };
  const to = String(body.testEmail || '').trim().toLowerCase();
  if (to) { if (!validEmail(to)) return [400, { ok: false, error: 'Enter a valid email address' }]; if (limited('te:' + phone, 5, 36e5)) return [429, { ok: false, error: 'Too many tests. Try later.' }];
    try { await sendMail(to, 'Scoring Heroes test email', 'This is a test email from your Scoring Heroes server. If you can read this, email codes will reach people.'); out.test = EMAIL_PROVIDER === 'console' ? { ok: false, error: 'EMAIL_PROVIDER is "console": nothing was sent. Set EMAIL_PROVIDER and its key in Render > Environment.' } : { ok: true }; }
    catch (e) { out.test = { ok: false, error: e.message }; }
    out.status = svcStatus(); }
  return [200, out];
};

// SH Media Studio: rebuild verified result assets for today and previous three IST dates.
// Historical paper rows are used only if a finished result and scorecard are available.
function mediaStudioBackfill() {
  const days = Array.from({length:4},(_,i)=>istDate(Date.now()-i*86400000));
  let created=0, skipped=0;
  for(const day of days){
    const P=db.papers[day];if(!P)continue;
    P.media ||= [];
    const known=new Set(P.media.map(x=>x.id));
    for(const row of P.world||[]){
      try {
        const match={...row,ended:true};
        const item=prepareMedia(match,{language:'en'});
        const gate=publishDecision(item,known,{autoEnabled:true});
        if(!gate.publish){skipped++;continue}
        P.media.push({id:item.id,mid:item.matchId,kind:'result-media',h:item.headline,sub:item.summary,
          body:item.paragraphs,posterSvg:item.posterSvg,epaper:item.epaper,social:item.social,
          reel:{status:'storyboard-only',frames:[
            {title:'MATCH RESULT',caption:item.headline,durationSeconds:3},
            {title:'SCORECARD',caption:item.summary,durationSeconds:5},
            {title:'FINAL',caption:row.status||'',durationSeconds:4}
          ],music:null,videoUrl:null,rights:'No licensed match footage supplied'},
          photo:item.photo,players:item.players,research:item.research,playerPerformance:item.playerPerformance,at:Date.now(),verified:true});
        known.add(item.id);created++;
      } catch(e){skipped++;console.error('media studio skip',String(row.id||''),e.message)}
    }
  }
  if(created)saveDb();
  return {created,skipped,days,stored:days.reduce((n,d)=>n+(db.papers[d]?.media||[]).length,0)};
}
async function paperAgentRun() {
  agentStatus.last = Date.now();
  try {
    const live = await liveMatches();
    const day = istDate(), P = db.papers[day] = db.papers[day] || { world: [], sh: [] };
    let added = 0;
    for (const m of live.matches || []) {
      if (!m.ended) continue;
      const when = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(m.time || '') ? m.time : (m.time || '') + 'Z');
      if (!when || istDate(when) !== day) continue;
      const row = { id: m.id, name: m.name, type: m.type, venue: m.venue, status: m.status, time: m.time, teams: (m.teams || []).slice(0, 2), score: (m.score || []).slice(0, 4) };
      const i = P.world.findIndex(x => x.id === m.id);
      if (i < 0) { P.world.push(row); added++; } else P.world[i] = row;
    }
    let nr = { made: 0, polished: 0 }; try { nr = await newsroomRun(live); } catch (e) { agentStatus.newsErr = e.message; }
    agentStatus.media = mediaStudioBackfill();
    agentStatus.news = nr; agentStatus.ai = NEWS_AI_KEY ? NEWS_AI_MODEL : 'rule-based (no ANTHROPIC_API_KEY)';
    for (const d of Object.keys(db.papers).sort().slice(0, -60)) delete db.papers[d];   // keep 60 days
    if (added || true) saveDb();
    Object.assign(agentStatus, { ok: true, note: 'saved ' + P.world.length + ' finished matches for ' + day, added });
  } catch (e) { Object.assign(agentStatus, { ok: false, note: e.message, added: 0 }); }
}
if (E.PAPER_AGENT !== '0') { setTimeout(paperAgentRun, 60e3); setInterval(paperAgentRun, PAPER_HOURS * 3600e3); }
// Read-only feed for existing app integration; past four days, newest first.
routes['GET /api/languages'] = async () => [200,{ok:true,...languageCatalog()}];
// Finished matches from the last four IST days: stored paper rows first, then the live feed (so posters never wait for the paper agent).
async function mediaRows() {
  const days = Array.from({length:4},(_,i)=>istDate(Date.now()-i*86400000)), rows = [], seen = new Set();
  for (const d of days) for (const r of (db.papers[d]?.world || [])) if (r && !seen.has(r.id)) { seen.add(r.id); rows.push({ row: r, date: d, stored: (db.papers[d]?.media || []).find(x => x.mid === r.id) }); }
  try {
    const live = await liveMatches();
    for (const m of live.matches || []) {
      if (!m.ended || seen.has(m.id)) continue;
      const when = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(m.time || '') ? m.time : (m.time || '') + 'Z');
      const d = when ? istDate(when) : ''; if (!days.includes(d)) continue;
      seen.add(m.id); rows.push({ row: { id: m.id, name: m.name, type: m.type, venue: m.venue, status: m.status, time: m.time, teams: (m.teams || []).slice(0, 2), score: (m.score || []).slice(0, 4) }, date: d, stored: null });
    }
  } catch {}
  return rows;
}
routes['GET /api/media-studio'] = async (req, body, ip) => {
  if(limited('media-read:'+ip,300,36e5))return [429,{ok:false,error:'Too many requests'}];
  // Default is English; client sends ?lang=te or ?lang=hi after user selection.
  const selection=resolveLanguage(body.lang||body.language||'en');
  const language=selection.articleLanguage;
  const lite=body.lite==='1', limit=Math.max(1,Math.min(100,Number(body.limit)||100));
  const rows=await mediaRows();
  const items=[];
  for (const {row,date,stored} of rows) {
    const localized=prepWithArt(row,{language,photo:stored?.photo||null});
    if(!localized.ok)continue;
    const it={id:localized.id,mid:row.id,kind:'result-media',date,language,at:stored?.at||Date.parse(row.time||'')||0,verified:true,h:localized.headline,sub:localized.summary,body:localized.paragraphs,
      epaper:localized.epaper,social:localized.social,players:localized.players,research:localized.research,playerPerformance:localized.playerPerformance,photo:localized.photo,scoreless:localized.scoreless,
      posterUrl:'/api/media-poster?mid='+encodeURIComponent(row.id)+'&lang='+language+(artOf(row.id)?'&v='+artOf(row.id).v:''),
      reel:{status:'storyboard-only',frames:[
        {title:language==='te'?'మ్యాచ్ ఫలితం':language==='hi'?'मैच परिणाम':'MATCH RESULT',caption:localized.headline,durationSeconds:3},
        ...(localized.summary?[{title:language==='te'?'స్కోర్ వివరాలు':language==='hi'?'स्कोरकार्ड':'SCORECARD',caption:localized.summary,durationSeconds:5}]:[]),
        {title:language==='te'?'తుది ఫలితం':language==='hi'?'अंतिम परिणाम':'FINAL RESULT',caption:row.status||'',durationSeconds:4}],music:null,videoUrl:null,rights:'No licensed match footage supplied'}};
    if(!lite)it.posterSvg=localized.posterSvg;
    items.push(it);
  }
  items.sort((a,b)=>b.at-a.at);
  const days=Array.from({length:4},(_,i)=>istDate(Date.now()-i*86400000)), out=items.slice(0,limit);
  return [200,{ok:true,language,requestedLanguage:selection.requested,languageSelection:selection,defaultLanguage:'en',languageCatalog:'/api/languages',days,items:out,
    reels:out.map(x=>({id:x.id,mid:x.mid,date:x.date,language:x.language,...x.reel})),
    voice:{status:'not-implemented',note:'No localized audio generated yet'},
    note:'Reels are storyboards, not rendered video. Photos and music require rights.'}];
};
// ---- SH Media Studio news pipeline: Google News RSS -> job (unique Job ID) -> AI illustration -> poster -> internal publication.
// One job per story (title-based ID), so a published story is never posted twice. NEWS_MEDIA_AUTO=0 stops automatic publishing.
const NEWS_IMG_DIR = path.join(path.dirname(DATA_FILE), 'news-img');
const newsImgFile = id => path.join(NEWS_IMG_DIR, String(id).replace(/[^a-z0-9-]/gi, '') + '.bin');
let newsPipeBusy = false;
const paidImages = () => (E.NEWS_IMAGE_PROVIDER || 'auto') !== 'pollinations' && (E.NEWS_IMAGE_PROVIDER || 'auto') !== 'none' && ((E.OPENAI_API_KEY && E.OPENAI_IMAGE_MODEL) || (E.GOOGLE_API_KEY || E.GEMINI_API_KEY) && E.GOOGLE_IMAGE_MODEL);
async function newsGenerate(job) {
  const day = istDate(), cap = Math.max(0, parseInt(E.NEWS_IMAGE_DAILY_MAX || '0', 10));   // optional daily spending guard for paid image APIs; 0 or unset = no limit
  const spend = db.newsSpend = db.newsSpend && db.newsSpend.day === day ? db.newsSpend : { day, n: 0 };
  if (cap > 0 && paidImages() && spend.n >= cap) return { ok: false, permanent: true, provider: 'cap', error: 'Daily paid-image cap reached (' + cap + ')' };
  if (!paidImages() && (E.NEWS_IMAGE_PROVIDER || 'auto') !== 'none') await new Promise(r => setTimeout(r, 5200));   // free Pollinations allows about 1 request per 5 s per IP
  const r = await generateImage({ prompt: job.image.prompt, seed: job.image.seed, provider: E.NEWS_IMAGE_PROVIDER || 'auto', hfToken: E.HF_TOKEN || '', openaiKey: E.OPENAI_API_KEY || '', openaiModel: E.OPENAI_IMAGE_MODEL || '', googleKey: E.GOOGLE_API_KEY || E.GEMINI_API_KEY || '', googleModel: E.GOOGLE_IMAGE_MODEL || '', googleBase: E.GOOGLE_API_BASE || '' });
  if (paidImages() && /^(openai|google)$/.test(r.provider || '')) { spend.n++; saveDb(); }
  if (r.ok) { try { fs.mkdirSync(NEWS_IMG_DIR, { recursive: true }); fs.writeFileSync(newsImgFile(job.jobId), r.bytes); job.image.mime = r.mime; } catch {} }
  return r;
}
const MEDIA_STORE = storageFromEnv(E);   // Supabase Storage or Cloudflare R2; null = local disk only
const extOf = m => m === 'image/jpeg' ? 'jpg' : m === 'image/webp' ? 'webp' : 'png';
async function newsImageBytes(job) {
  if (job.image?.status !== 'generated') return null;
  try { return { mime: job.image.mime || 'image/png', bytes: fs.readFileSync(newsImgFile(job.jobId)) }; } catch {}
  if (job.image.assetUrl) { try { const r = await fetch(job.image.assetUrl); if (r.ok) return { mime: job.image.mime || 'image/png', bytes: Buffer.from(await r.arrayBuffer()) }; } catch {} }
  return null;
}
// Before publishing: save the picture and the finished poster permanently, record the public URLs, run automatic QA.
async function newsFinalize(job) {
  const image = await newsImageBytes(job);
  if (job.image?.status === 'generated' && !image) return { passed: false, checks: [{ name: 'image-exists', ok: false, note: 'image bytes missing' }] };
  const svg = renderNewsPoster(job, image);
  if (MEDIA_STORE) {
    job.asset = null; delete job.image.assetUrl;
    if (image) { const u = await MEDIA_STORE.put(`news/${job.jobId}.${extOf(image.mime)}`, image.bytes, image.mime); if (u.ok) job.image.assetUrl = u.url; else job.image.storageError = u.error; }
    const p = await MEDIA_STORE.put(`news/${job.jobId}-poster.svg`, Buffer.from(svg), 'image/svg+xml');
    if (p.ok) job.asset = { url: p.url, provider: MEDIA_STORE.provider, key: p.key, at: Date.now() };
  }
  const qa = await qaJob({ job, image, svg, jobs: db.newsJobs, requireAsset: !!MEDIA_STORE });
  if (job.asset?.url) { /* assetUrl image check uses the poster URL below */ }
  job.qa = qa; return qa;
}
// ---- Match posters: one AI illustration per verified match, stored permanently, QA-checked; the poster keeps exact text from the match record ----
const ART = new Map();                                   // mid -> { mime, b64, v }
const artFile = mid => path.join(NEWS_IMG_DIR, 'm-' + String(mid).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) + '.bin');
function artOf(mid) {
  if (ART.has(mid)) return ART.get(mid);
  const rec = (db.matchArt || {})[mid]; if (!rec || !/^(generated|regen|failed)$/.test(rec.status)) return null;   // a replacement that is still being retried keeps showing the previous picture
  try { const b = fs.readFileSync(artFile(mid)); const a = { mime: rec.mime || 'image/png', b64: b.toString('base64'), v: String(rec.sha256 || '').slice(0, 8) }; ART.set(mid, a); return a; } catch {}
  if (rec.assetUrl && !rec.loading) { rec.loading = true; fetch(rec.assetUrl).then(async r => { if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); try { fs.mkdirSync(NEWS_IMG_DIR, { recursive: true }); fs.writeFileSync(artFile(mid), b); } catch {} ART.set(mid, { mime: rec.mime || 'image/png', b64: b.toString('base64'), v: String(rec.sha256 || '').slice(0, 8) }); } }).catch(() => {}).finally(() => { rec.loading = false; }); }
  return null;
}
const cardOf = id => (db.matchArt && db.matchArt[id] && db.matchArt[id].card) || null;
const withCard = row => ({ ...row, ended: true, scorecard: cardOf(row.id) });
function buildCard(sc) {   // top batting/bowling figures of a finished match, from the provider scorecard
  const batting = [], bowling = [];
  for (const inn of (sc && sc.scorecard) || []) {
    const team = String(inn.inning || '').replace(/\s+Inning.*$/i, '');
    for (const b of inn.batting || []) { const n = b && b.batsman && b.batsman.name; if (n && Number.isFinite(+b.r)) batting.push({ name: String(n).slice(0, 60), team, runs: +b.r, balls: Number.isFinite(+b.b) ? +b.b : null, fours: +b['4s'] || 0, sixes: +b['6s'] || 0 }); }
    for (const b of inn.bowling || []) { const n = b && b.bowler && b.bowler.name; if (n && Number.isFinite(+b.w)) bowling.push({ name: String(n).slice(0, 60), team: '', wickets: +b.w, runsConceded: Number.isFinite(+b.r) ? +b.r : null }); }
  }
  batting.sort((x, y) => y.runs - x.runs); bowling.sort((x, y) => y.wickets - x.wickets || (x.runsConceded ?? 999) - (y.runsConceded ?? 999));
  return batting.length || bowling.length ? { batting: batting.slice(0, 6), bowling: bowling.slice(0, 6) } : null;
}
// Top performers (scorecard only) as poster chips; a licensed Wikimedia Commons photo is added only when one was verified.
const phKey = (n, t) => (String(n).toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim() + '|' + String(t || '').toLowerCase().trim()).slice(0, 90);
const phFile = k => path.join(NEWS_IMG_DIR, 'pp-' + crypto.createHash('sha1').update(k).digest('hex').slice(0, 16) + '.bin');
const PH = new Map();
function photoOf(name, team) {
  const k = phKey(name, team); if (PH.has(k)) return PH.get(k);
  const rec = (db.playerPhotos || {})[k]; if (!rec || !rec.ok) return null;
  try { const b = fs.readFileSync(phFile(k)); const v = { mime: rec.mime, b64: b.toString('base64'), credit: rec.credit }; PH.set(k, v); return v; } catch { return null; }
}
function chipsFor(prep) {
  const pp = prep && prep.playerPerformance, out = []; if (!pp) return out;
  const b = (pp.batters || []).find(x => x.runs > 0), w = (pp.bowlers || []).find(x => x.wickets > 0);
  if (b) out.push({ name: b.name, role: 'Top scorer', line: b.runs + (b.balls != null ? ' (' + b.balls + ')' : ''), photo: photoOf(b.name, b.team) });
  if (w) out.push({ name: w.name, role: 'Best bowler', line: w.wickets + (w.runsConceded != null ? '/' + w.runsConceded : ' wkts'), photo: photoOf(w.name, w.team) });
  return out;
}
function prepWithArt(row, opts) {
  const art = artOf(row.id), first = prepareMedia(withCard(row), opts); if (!art || !first.ok) return first;
  return prepareMedia(withCard(row), { ...opts, artwork: art, perfChips: chipsFor(first) });
}
async function ensurePlayerPhotos(prep) {
  const pp = prep && prep.playerPerformance; if (!pp || process.env.PLAYER_PHOTOS === '0') return;
  db.playerPhotos ||= {};
  for (const x of [(pp.batters || []).find(x => x.runs > 0), (pp.bowlers || []).find(x => x.wickets > 0)].filter(Boolean)) {
    const k = phKey(x.name, x.team), rec = db.playerPhotos[k];
    if (rec && (rec.ok ? fs.existsSync(phFile(k)) : Date.now() - rec.at < 7 * 864e5)) continue;
    const r = await findPlayerPhoto(x.name);
    if (r.ok) { try { fs.mkdirSync(NEWS_IMG_DIR, { recursive: true }); fs.writeFileSync(phFile(k), r.bytes); } catch {} db.playerPhotos[k] = { ok: true, mime: r.mime, credit: r.credit, page: r.page, license: r.license, name: x.name, at: Date.now() }; PH.delete(k); }
    else db.playerPhotos[k] = { ok: false, reason: r.reason, name: x.name, at: Date.now() };
    saveDb();
  }
}
let matchArtBusy = false;
async function matchArtRun() {
  if (matchArtBusy) return null; matchArtBusy = true;
  const out = { made: 0, fallback: 0, review: 0, cards: 0 };
  try {
    db.matchArt ||= {};
    for (const { row } of await mediaRows()) {
      const rec = db.matchArt[row.id];
      if (rec && rec.pv !== 2 && rec.status === 'generated') { rec.status = 'regen'; rec.attempts = 0; }   // new match-specific brief: replace the generic picture (old one stays until the new one passes QA)
      if (rec && !rec.fix1 && rec.status !== 'generated' && (rec.qa?.failed || []).some(f => /verified-teams/.test(f))) { rec.fix1 = 1; rec.status = 'queued'; rec.attempts = 0; }   // earlier QA bug (team objects) rejected good posters: retry them
      if (rec && rec.status === 'generated' && !ART.has(row.id) && !rec.assetUrl && !fs.existsSync(artFile(row.id))) { rec.status = 'queued'; rec.attempts = 0; rec.healed = (rec.healed || 0) + 1; }   // image file lost (ephemeral disk after a redeploy) while the record still says generated: regenerate
      if (rec && !rec.fix2 && rec.status !== 'generated' && (rec.qa?.failed || []).some(f => /verified-teams/.test(f))) { rec.fix2 = 1; rec.status = 'queued'; rec.attempts = 0; }   // QA expected performer-strip text that chips replace: retry
      if (rec && (rec.status === 'generated' || rec.status === 'fallback' || (rec.status === 'failed' && (rec.attempts >= 3 || Date.now() - rec.at < 6e5)))) continue;
      if (CRIC_KEY && !cardOf(row.id) && /^[0-9a-f-]{20,}$/i.test(String(row.id)) && out.cards < 8 && !limited('mcard', 40, 36e5)) {
        const rc = (db.matchArt[row.id] ||= { status: 'queued', attempts: 0, seed: seedFor('m-' + row.id) });
        if (!rc.cardTried || Date.now() - rc.cardTried > 6 * 36e5) { rc.cardTried = Date.now(); out.cards++; try { const [r] = await cricFresh('match_scorecard', row.id, 6 * 36e5); const c = r && r.ok && buildCard(r.data); if (c) rc.card = c; } catch {} saveDb(); }
      }
      const m0 = prepareMedia(withCard(row), { language: 'en' }); if (!m0.ok) continue;
      const r0 = db.matchArt[row.id] = db.matchArt[row.id] || { status: 'queued', attempts: 0, seed: seedFor('m-' + row.id) };
      r0.prompt = buildMatchImagePrompt({ headline: m0.headline, teams: (row.teams || []).slice(0, 2).map(t => typeof t === 'string' ? t : t && t.name), type: row.type, name: row.name, performance: m0.playerPerformance, innings: m0.innings }); r0.pv = 2;
      r0.attempts++; r0.at = Date.now();
      const job = { jobId: 'mj-' + row.id, image: { prompt: r0.prompt, seed: r0.seed } };
      await ensurePlayerPhotos(m0);
      const g = await newsGenerate(job);
      if (!g.ok) { r0.status = (g.permanent || r0.attempts >= 3) ? (fs.existsSync(artFile(row.id)) ? 'generated' : 'fallback') : 'failed'; r0.error = String(g.error || '').slice(0, 100); if (r0.status === 'fallback') out.fallback++; saveDb(); continue; }
      const sha = crypto.createHash('sha256').update(g.bytes).digest('hex');
      const art = { mime: g.mime, b64: g.bytes.toString('base64') };
      const chips = chipsFor(m0), m = prepareMedia(withCard(row), { language: 'en', artwork: art, perfChips: chips });
      const others = Object.fromEntries(Object.entries(db.matchArt).filter(([k, v]) => k !== row.id && v.sha256).map(([k, v]) => [k, { jobId: k, image: { sha256: v.sha256 } }]));
      let assetUrl = null, posterUrl = null;
      if (MEDIA_STORE) {
        const u = await MEDIA_STORE.put(`match/${row.id}.${extOf(g.mime)}`.replace(/[^a-zA-Z0-9._\/-]/g, '_'), g.bytes, g.mime); if (u.ok) assetUrl = u.url;
        const p = await MEDIA_STORE.put(`match/${row.id}-poster.svg`.replace(/[^a-zA-Z0-9._\/-]/g, '_'), Buffer.from(m.posterSvg), 'image/svg+xml'); if (p.ok) posterUrl = p.url;
      }
      const expect = [...chips.flatMap(c => [c.name.slice(0, 20), c.line.slice(0, 18)]), ...(!chips.length && m.performers ? [...m.performers.bat, ...m.performers.bowl] : []), ...(m.innings || []).flatMap(i => [String(i.runs) + (i.wickets < 10 ? '/' + i.wickets : '')]), ...(row.teams || []).slice(0, 2).map(t => typeof t === 'string' ? t : t && t.name).filter(Boolean)];
      const qjob = { jobId: 'mj-' + row.id, title: m.headline, image: { status: 'generated' }, asset: posterUrl ? { url: posterUrl } : null };
      const qa = await qaJob({ job: qjob, image: { mime: g.mime, bytes: g.bytes }, svg: m.posterSvg, jobs: { ...others, ...(db.newsJobs || {}) }, requireAsset: !!MEDIA_STORE, expect });
      r0.qa = { passed: qa.passed, failed: qa.checks.filter(c => !c.ok).map(c => c.name + (c.note ? ' (' + c.note + ')' : '')), at: Date.now() };
      if (qa.passed) Object.assign(r0, { sha256: sha, mime: g.mime, provider: g.provider, assetUrl, posterAssetUrl: posterUrl });
      if (qa.passed) { try { fs.mkdirSync(NEWS_IMG_DIR, { recursive: true }); fs.writeFileSync(artFile(row.id), g.bytes); } catch {} r0.status = 'generated'; ART.set(row.id, { ...art, v: sha.slice(0, 8) }); out.made++; }
      else { r0.status = (r0.attempts >= 3 && !ART.has(row.id)) ? 'fallback' : (r0.attempts >= 3 ? 'generated' : 'failed'); out.review++; }
      saveDb();
    }
  } catch (e) { out.error = String(e.message).slice(0, 100); }
  finally { matchArtBusy = false; }
  agentStatus.matchArt = { ...out, at: Date.now() };
  return out;
}
async function newsPipelineRun() {
  if (newsPipeBusy) return null; newsPipeBusy = true;
  try {
    db.newsJobs ||= {};
    let items = []; try { const [, d] = await routes['GET /api/news']({}, { lang: 'en' }); items = (d && d.items) || []; } catch {}
    const out = await runPipeline({ items, store: db.newsJobs, generate: newsGenerate, finalize: newsFinalize, maxNew: +E.NEWS_MAX_PER_RUN || 200, maxProcess: +E.NEWS_MAX_PER_RUN || 200, autoPublish: E.NEWS_MEDIA_AUTO !== '0' });
    if (out.created || out.imaged || out.published || out.failed || out.fallback || out.review) saveDb();
    agentStatus.newsMedia = { ...out, storage: MEDIA_STORE ? MEDIA_STORE.provider : 'local-disk-only', at: Date.now(), provider: E.NEWS_IMAGE_PROVIDER || (E.HF_TOKEN ? 'huggingface' : 'pollinations') };
    matchArtRun().catch(() => {});
    return out;
  } catch (e) { agentStatus.newsMedia = { error: String(e.message).slice(0, 120), at: Date.now() }; return null; }
  finally { newsPipeBusy = false; }
}
if (E.NEWS_MEDIA_AUTO !== '0' && E.PAPER_AGENT !== '0') { setTimeout(newsPipelineRun, 90e3).unref?.(); setInterval(newsPipelineRun, Math.max(5, +E.NEWS_PIPELINE_MIN || 10) * 60e3).unref?.(); }
// Only serve photographs already matched to an exact cricketer and cleared for reuse.
routes['GET /api/media-player-photo'] = async (req, body, ip) => {
  const name = String(body.name || '').trim(), team = String(body.team || '').trim();
  if (!name || !team || name.length > 90 || team.length > 100) return [400, {ok:false,error:'Player name and team required'}];
  const key = phKey(name, team), rec = (db.playerPhotos || {})[key];
  if (!rec?.ok || !rec.license || !rec.credit) return [404, {ok:false,error:'No verified reusable player photograph'}];
  const photo = photoOf(name, team);
  if (!photo) return [404, {ok:false,error:'Verified photograph not available on this server'}];
  return [200, {ok:true,name,team,mime:photo.mime,photoDataUrl:'data:'+photo.mime+';base64,'+photo.b64,credit:rec.credit,license:rec.license,source:rec.page}];
};
routes['GET /api/news-jobs'] = async (req, body, ip) => {
  if (limited('nj-read:' + ip, 300, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  const status = String(body.status || 'published'), limit = Math.max(1, Math.min(60, Number(body.limit) || 30));
  const jobs = Object.values(db.newsJobs || {}).filter(j => status === 'all' || j.status === status).sort((a, b) => (b.publishedAt || b.createdAt) - (a.publishedAt || a.createdAt)).slice(0, limit).map(publicJob);
  return [200, { ok: true, jobs, pipeline: agentStatus.newsMedia || null }];
};
// ---- Match chat (viewing lounge) + first-party analytics / sponsor tracking: all in-house, no third-party service ----
const chatPhone = req => readSession((req.headers.authorization || '').replace(/^Bearer /, ''));
const roomOf = v => String(v || '').replace(/[^a-zA-Z0-9_|:.\-]/g, '').slice(0, 60);
const CHAT_BAD = new RegExp('(' + ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'dick', 'slut', 'porn', ...String(E.CHAT_BLOCK || '').split(',').map(x => x.trim()).filter(Boolean)].map(w => w.replace(/[^a-z0-9]/gi, '')).filter(Boolean).join('|') + ')', 'i');
routes['GET /api/chat'] = async (req, body, ip) => {
  if (limited('chat-r:' + ip, 1500, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  const room = roomOf(body.room), since = Number(body.since) || 0; if (!room) return [400, { ok: false, error: 'room required' }];
  const list = ((db.chat || {})[room] || []).filter(m => !m.hidden && m.t > since).slice(-60).map(m => ({ id: m.id, t: m.t, nick: m.nick, text: m.text }));
  return [200, { ok: true, room, now: Date.now(), messages: list }];
};
routes['POST /api/chat'] = async (req, body, ip) => {
  const phone = chatPhone(req), u = phone && db.users[phone]; if (!u || u.guest) return [401, { ok: false, error: 'Sign in to chat' }];
  const room = roomOf(body.room); let text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!room || !text) return [400, { ok: false, error: 'Write a message' }];
  if (limited('chat-w:' + phone, 30, 6e5)) return [429, { ok: false, error: 'Slow down for a moment' }];
  const last = (db.chatLast ||= {})[phone] || 0; if (Date.now() - last < 2500) return [429, { ok: false, error: 'Wait a few seconds between messages' }];
  if (/https?:\/\/|www\.|\.(com|in|net|org|me|ly)\b|\b\d{10}\b/i.test(text)) return [400, { ok: false, error: 'Links and phone numbers are not allowed in chat' }];
  if (CHAT_BAD.test(text.replace(/[^a-z0-9]/gi, ''))) return [400, { ok: false, error: 'Please keep the chat friendly' }];
  if (u.chatBan && u.chatBan > Date.now()) return [403, { ok: false, error: 'Chat is paused for your account' }];
  db.chatLast[phone] = Date.now();
  const chat = (db.chat ||= {}), arr = (chat[room] ||= []);
  const msg = { id: crypto.randomUUID().slice(0, 8), t: Date.now(), nick: String(u.nick || u.name || 'Fan').slice(0, 20), by: phone, text, rep: [] };
  arr.push(msg); if (arr.length > 150) arr.splice(0, arr.length - 150);
  const cut = Date.now() - 7 * 864e5; for (const k of Object.keys(chat)) if (!chat[k].length || chat[k][chat[k].length - 1].t < cut) delete chat[k];   // rooms idle for 7 days are dropped
  saveDb(); return [200, { ok: true, message: { id: msg.id, t: msg.t, nick: msg.nick, text: msg.text } }];
};
routes['POST /api/chat/report'] = async (req, body) => {
  const phone = chatPhone(req), u = phone && db.users[phone]; if (!u || u.guest) return [401, { ok: false, error: 'Sign in to report' }];
  const m = ((db.chat || {})[roomOf(body.room)] || []).find(x => x.id === String(body.id)); if (!m) return [404, { ok: false, error: 'Message not found' }];
  if (!m.rep.includes(phone)) m.rep.push(phone); if (m.rep.length >= 3) m.hidden = true; saveDb(); return [200, { ok: true, hidden: !!m.hidden }];
};
routes['POST /api/admin/chat'] = async (req, body) => {
  const phone = chatPhone(req), u = phone && db.users[phone]; if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone); if (u.role !== 'admin') return [403, { ok: false, error: 'Admin only' }];
  const arr = (db.chat || {})[roomOf(body.room)] || [], m = arr.find(x => x.id === String(body.id)); if (!m) return [404, { ok: false, error: 'Message not found' }];
  m.hidden = true; if (body.ban && db.users[m.by]) db.users[m.by].chatBan = Date.now() + 24 * 36e5; saveDb(); return [200, { ok: true }];
};
const TRACK_EV = new Set(['view', 'ad_imp', 'ad_click', 'share', 'chat_open']);
routes['POST /api/track'] = async (req, body, ip) => {   // counters only (no personal data): per day, per event, per screen/ad id
  if (limited('track:' + ip, 600, 36e5)) return [429, { ok: false }];
  const ev = String(body.ev || ''), id = String(body.id || '').replace(/[^a-zA-Z0-9_|:.\-]/g, '').slice(0, 40); if (!TRACK_EV.has(ev)) return [400, { ok: false }];
  const day = istDate(), st = ((db.stats ||= {})[day] ||= {}), k = id ? ev + ':' + id : ev;
  if (Object.keys(st).length < 400 || st[k] != null) st[k] = (st[k] || 0) + 1;
  for (const d of Object.keys(db.stats)) if (d < istDate(Date.now() - 45 * 864e5)) delete db.stats[d];
  return [200, { ok: true }];
};
routes['GET /api/admin/stats'] = async (req) => {
  const phone = chatPhone(req), u = phone && db.users[phone]; if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  promote(u, phone); if (u.role !== 'admin') return [403, { ok: false, error: 'Admin only' }];
  const days = Object.keys(db.stats || {}).sort().slice(-14), tot = {}, perDay = days.map(d => ({ day: d, views: Object.entries(db.stats[d]).filter(([k]) => k === 'view' || k.startsWith('view:')).reduce((a, [, v]) => a + v, 0), imp: Object.entries(db.stats[d]).filter(([k]) => k.startsWith('ad_imp')).reduce((a, [, v]) => a + v, 0), clicks: Object.entries(db.stats[d]).filter(([k]) => k.startsWith('ad_click')).reduce((a, [, v]) => a + v, 0) }));
  for (const d of days) for (const [k, v] of Object.entries(db.stats[d])) tot[k] = (tot[k] || 0) + v;
  const ads = (homeCfg().ads || []).map(a => { const i = tot['ad_imp:' + a.id] || 0, c = tot['ad_click:' + a.id] || 0; return { id: a.id, title: a.title || '', impressions: i, clicks: c, ctr: i ? Math.round(c / i * 1000) / 10 : 0 }; });
  const screens = Object.entries(tot).filter(([k]) => k.startsWith('view:')).map(([k, v]) => ({ screen: k.slice(5), views: v })).sort((a, b) => b.views - a.views).slice(0, 15);
  return [200, { ok: true, days: perDay, ads, screens, chatRooms: Object.keys(db.chat || {}).length, chatMessages: Object.values(db.chat || {}).reduce((a, r) => a + r.length, 0) }];
};
routes['GET /api/news-image-check'] = async (req, body, ip) => {   // free metadata call (no image generated, no cost): is the Google key valid and does the model exist?
  if (limited('nj-check:' + ip, 20, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  const key = E.GOOGLE_API_KEY || E.GEMINI_API_KEY || '', model = E.GOOGLE_IMAGE_MODEL || '', out = { ok: true, google: { keySet: !!key, modelSet: !!model, model: model || null } };
  if (!key || !model) { out.google.verdict = !key ? 'GOOGLE_API_KEY is not set in Render' : 'GOOGLE_IMAGE_MODEL is not set in Render'; return [200, out]; }
  try {
    const r = await fetch((E.GOOGLE_API_BASE || 'https://generativelanguage.googleapis.com') + '/v1/models/' + encodeURIComponent(model), { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(15000) });
    let msg = ''; try { const j = await r.json(); msg = String(j?.error?.message || j?.name || '').replace(key, '***').slice(0, 160); } catch {}
    out.google.http = r.status; out.google.message = msg;
    out.google.verdict = r.ok ? 'KEY VALID and model exists' : r.status === 404 ? 'Key accepted but model name not found: change GOOGLE_IMAGE_MODEL' : (r.status === 400 || r.status === 401 || r.status === 403) ? 'KEY REJECTED by Google (invalid, restricted, or API not enabled)' : r.status === 429 ? 'Key valid but rate/quota limited' : 'Unexpected response';
  } catch (e) { out.google.verdict = 'Could not reach Google: ' + String(e.message).slice(0, 80); }
  return [200, out];
};
routes['GET /api/news-qa'] = async (req, body, ip) => {
  if (limited('nj-qa:' + ip, 120, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  const jobs = Object.values(db.newsJobs || {}), by = s => jobs.filter(j => j.status === s).length;
  const pub = jobs.filter(j => j.status === 'published'), hashes = pub.map(j => j.image?.sha256).filter(Boolean);
  return [200, { ok: true, storage: MEDIA_STORE ? MEDIA_STORE.provider : 'local-disk-only', total: jobs.length, published: by('published'), review: by('manual_review'), failed: by('failed'), queued: by('queued'),
    qaPassed: pub.filter(j => j.qa && j.qa.passed).length, withPermanentUrl: pub.filter(j => j.asset && j.asset.url).length, aiImages: pub.filter(j => j.image?.status === 'generated').length, fallbackGraphics: pub.filter(j => j.image?.status === 'fallback').length,
    duplicateImages: hashes.length - new Set(hashes).size, providers: [...new Set(pub.map(j => j.image?.provider).filter(Boolean))],
    matches: (() => { const A = Object.values(db.matchArt || {}); return { total: A.length, generated: A.filter(x => x.status === 'generated').length, withImageFile: Object.entries(db.matchArt || {}).filter(([k, x]) => x.status === 'generated' && (ART.has(k) || fs.existsSync(artFile(k)))).length, fallback: A.filter(x => x.status === 'fallback').length, failed: A.filter(x => x.status === 'failed').length, reasons: Object.entries(A.flatMap(x => (x.qa?.failed || []).concat(x.error ? ['error: ' + x.error] : [])).reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {})).slice(0, 6), qaPassed: A.filter(x => x.qa && x.qa.passed).length, withPermanentUrl: A.filter(x => x.posterAssetUrl).length, providers: [...new Set(A.map(x => x.provider).filter(Boolean))], notGenerated: Object.entries(db.matchArt || {}).filter(([, x]) => x.status !== 'generated').slice(0, 8).map(([id, x]) => ({ id, status: x.status, attempts: x.attempts, error: x.error || null, qaFailed: (x.qa && x.qa.failed) || null, at: x.at })) }; })(),
    sample: pub.slice(-5).map(j => ({ jobId: j.jobId, qa: j.qa ? j.qa.passed : null, posterAssetUrl: j.asset?.url || null, posterUrl: '/api/news-poster?job=' + j.jobId })) }];
};
routes['POST /api/admin/news-jobs/run'] = async (req) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can run this' }];
  const out = await newsPipelineRun();
  return [200, { ok: !!out, run: out, pipeline: agentStatus.newsMedia || null }];
};
routes['GET /api/paper'] = async (req, body) => {
  const day = /^\d{4}-\d\d-\d\d$/.test(body.date || '') ? body.date : istDate();
  const P = db.papers[day] || { world: [], sh: [] };
  const recent = Object.keys(db.papers).sort().slice(-4).flatMap(d => (db.papers[d].news || [])).sort((x, y) => y.t - x.t).slice(0, 40);
  return [200, { ok: true, date: day, world: P.world, sh: P.sh, news: P.news || [], media: P.media || [], recent, agent: agentStatus, days: Object.keys(db.papers).sort().slice(-14) }];
};
routes['POST /api/paper'] = async (req, body, ip) => {
  const phone = readSession((req.headers.authorization || '').replace(/^Bearer /, '')), u = phone && db.users[phone];
  if (!u) return [401, { ok: false, error: 'Please sign in again' }];
  if (body.run === '1' || body.run === 1) { if (u.role !== 'admin') return [403, { ok: false, error: 'Only an admin can run the agent' }]; await paperAgentRun(); return [200, { ok: true, agent: agentStatus }]; }
  if (u.role !== 'admin' && u.role !== 'scorer') return [403, { ok: false, error: 'Only scorers and admins can publish match reports' }];
  if (limited('pp:' + phone, 60, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  const day = /^\d{4}-\d\d-\d\d$/.test(body.date || '') ? body.date : istDate();
  const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
  const t = (x, n) => String(x == null ? '' : x).slice(0, n);
  const clean = items.map(a => ({ id: t(a.id, 60), h: t(a.h, 200), sub: t(a.sub, 300), body: (Array.isArray(a.body) ? a.body : []).slice(0, 8).map(x => t(x, 900)), card: a.card && typeof a.card === 'object' ? { a: t(a.card.a, 60), b: t(a.card.b, 60), sa: t(a.card.sa, 40), sb: t(a.card.sb, 40), res: t(a.card.res, 160), d: t(a.card.d, 20) } : null, by: t(u.nick || u.name || 'Scorer', 40), at: Date.now() })).filter(a => a.id && a.h);
  const P = db.papers[day] = db.papers[day] || { world: [], sh: [] };
  for (const a of clean) { const i = P.sh.findIndex(x => x.id === a.id); if (i < 0) P.sh.push(a); else P.sh[i] = a; }
  saveDb(); return [200, { ok: true, saved: clean.length, date: day }];
};

// ---- Free-licence photo finder (Openverse: Creative Commons / public domain images, licence and creator kept with each picture) ----
const OV_BASE = (E.OPENVERSE_BASE || 'https://api.openverse.org/v1').replace(/\/$/, '');
const ovCache = new Map();
routes['GET /api/freephoto/search'] = async (req, body, ip) => {
  const q = String(body.q || '').trim().slice(0, 80);
  if (q.length < 2) return [400, { ok: false, error: 'Type at least 2 letters' }];
  if (limited('fp:' + ip, 60, 36e5)) return [429, { ok: false, error: 'Too many searches, try later' }];
  const hit = ovCache.get(q.toLowerCase());
  if (hit && Date.now() - hit.t < 10 * 60e3) return [200, hit.d];
  try {
    const r = await fetch(`${OV_BASE}/images/?q=${encodeURIComponent(q)}&license_type=commercial,modification&page_size=12&mature=false`, { headers: { 'user-agent': 'ScoringHeroes/1.0 (free photo finder)' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [502, { ok: false, error: 'Photo source answered ' + r.status + (r.status === 429 ? ' (rate limit, try later)' : '') }];
    const j = await r.json();
    const results = (j.results || []).filter(x => /^[0-9a-f-]{36}$/i.test(x.id || '')).slice(0, 12).map(x => ({
      id: x.id, title: String(x.title || '').slice(0, 120), creator: String(x.creator || '').slice(0, 80), license: String(x.license || '').toUpperCase(), lv: String(x.license_version || ''),
      attr: String(x.attribution || '').slice(0, 400), page: String(x.foreign_landing_url || '').slice(0, 300), source: String(x.source || x.provider || '').slice(0, 40)
    }));
    const d = { ok: true, q, results };
    ovCache.set(q.toLowerCase(), { t: Date.now(), d }); if (ovCache.size > 200) ovCache.delete(ovCache.keys().next().value);
    return [200, d];
  } catch (e) { return [502, { ok: false, error: 'Photo source not reachable: ' + e.message }]; }
};
routes['GET /api/freephoto/img'] = async (req, body, ip) => {
  const id = String(body.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return [400, { ok: false, error: 'Bad id' }];
  if (limited('fi:' + ip, 300, 36e5)) return [429, { ok: false, error: 'Too many requests' }];
  try {
    const r = await fetch(`${OV_BASE}/images/${id}/thumb/`, { headers: { 'user-agent': 'ScoringHeroes/1.0 (free photo finder)' }, signal: AbortSignal.timeout(20000) });
    const ct = String(r.headers.get('content-type') || '');
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)/.test(ct)) return [502, { ok: false, error: 'Picture not available' }];
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 1.5e6) return [502, { ok: false, error: 'Picture too large' }];
    return [200, { ok: true, ct: ct.split(';')[0], b64: buf.toString('base64') }];
  } catch (e) { return [502, { ok: false, error: 'Picture not reachable' }]; }
};

// ---- Sports news (Google News RSS, cached 10 min) ----
const NEWS_BASE = E.NEWS_BASE || 'https://news.google.com/rss/search';
const NEWS_QUERY = E.NEWS_QUERY || 'cricket';
const newsC = {};   // per language cache
const NEWS_LANG = { en: { q: NEWS_QUERY, hl: 'en-IN', ceid: 'IN:en' }, hi: { q: 'क्रिकेट', hl: 'hi', ceid: 'IN:hi' }, te: { q: 'క్రికెట్', hl: 'te', ceid: 'IN:te' } };
const decode = x => String(x || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
routes['GET /api/news'] = async (req, body) => {
  const lang = NEWS_LANG[body && body.lang] ? body.lang : 'en', L = NEWS_LANG[lang], c = newsC[lang] || (newsC[lang] = { t: 0, data: null });
  if (c.data && Date.now() - c.t < 6e5) return [200, c.data];
  try {
    const r = await fetch(`${NEWS_BASE}?q=${encodeURIComponent(L.q)}&hl=${L.hl}&gl=IN&ceid=${L.ceid}`);
    const xml = await r.text();
    const items = xml.split('<item>').slice(1, 15).map(it => {
      const g = re => { const m = re.exec(it); return m ? decode(m[1]) : ''; };
      let title = g(/<title>([\s\S]*?)<\/title>/), source = g(/<source[^>]*>([\s\S]*?)<\/source>/);
      if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
      return { title, link: g(/<link>([\s\S]*?)<\/link>/), source, date: g(/<pubDate>([\s\S]*?)<\/pubDate>/) };
    }).filter(x => x.title);
    c.t = Date.now(); c.data = { ok: true, lang, items };
    return [200, c.data];
  } catch (e) { return c.data ? [200, c.data] : [502, { ok: false, error: 'News unavailable' }]; }
};


// ---- FREE login: mobile number + PIN (no SMS needed) ----
const validPin = x => /^\d{4,6}$/.test(String(x || ''));
const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const fails = new Map();
function locked(phone) { const f = fails.get(phone); return f && f.n >= 5 && Date.now() - f.t < 15 * 60e3; }
function bad(phone) { const f = fails.get(phone) || { n: 0, t: 0 }; if (Date.now() - f.t > 15 * 60e3) f.n = 0; f.n++; f.t = Date.now(); fails.set(phone, f); }

// ---- Email OTP: one code mailed to the address proves the person can read it. No SMS or phone network needed. ----
function smtpSend({ host, port, user, pass, from, to, subject, text, mode }) {   // minimal SMTP client (implicit TLS on 465, STARTTLS on 587, plain only for local tests)
  return new Promise((resolve, reject) => {
    let sock = mode === 'ssl' ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    let buf = '', waiting = null, done = false;
    const fail = e => { if (!done) { done = true; try { sock.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); } };
    const hook = s => { s.setEncoding('utf8'); s.on('data', d => { buf += d; const lines = buf.split('\r\n'); buf = lines.pop(); for (const l of lines) if (/^\d{3} /.test(l) && waiting) { const w = waiting; waiting = null; w(l); } }); s.on('error', fail); };
    hook(sock); const timer = setTimeout(() => fail(new Error('SMTP timeout')), 20000);
    const read = () => new Promise(r => { waiting = r; });
    const cmd = async (c, ok) => { if (c) sock.write(c + '\r\n'); const l = await read(); if (!ok.includes(l.slice(0, 3))) throw new Error('SMTP ' + l); return l; };
    (async () => {
      await cmd(null, ['220']); await cmd('EHLO sh', ['250']);
      if (mode === 'starttls') { await cmd('STARTTLS', ['220']); sock.removeAllListeners('data'); sock = tls.connect({ socket: sock, servername: host }); hook(sock); await cmd('EHLO sh', ['250']); }
      if (user) { await cmd('AUTH LOGIN', ['334']); await cmd(Buffer.from(user).toString('base64'), ['334']); await cmd(Buffer.from(pass).toString('base64'), ['235']); }
      const addr = x => (/<([^>]+)>/.exec(x) || [0, x])[1];
      await cmd('MAIL FROM:<' + addr(from) + '>', ['250']); await cmd('RCPT TO:<' + to + '>', ['250', '251']); await cmd('DATA', ['354']);
      const msg = ['From: ' + from, 'To: ' + to, 'Subject: ' + subject, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', '', text.replace(/^\./gm, '..')].join('\r\n');
      await cmd(msg + '\r\n.', ['250']); try { sock.write('QUIT\r\n'); } catch {} done = true; clearTimeout(timer); sock.end(); resolve();
    })().catch(e => { clearTimeout(timer); fail(e); });
  });
}
async function sendMail(to, subject, text) {
  try { await sendMail0(to, subject, text); svcLast.email = EMAIL_PROVIDER === 'console' ? { ok: false, at: Date.now(), err: 'console mode: the code was only printed in the server log, nothing was emailed' } : { ok: true, at: Date.now() }; } catch (e) { svcLast.email = { ok: false, at: Date.now(), err: String(e.message).slice(0, 300) }; throw e; }
}
async function sendMail0(to, subject, text) {
  if (EMAIL_PROVIDER === 'console') { console.log(`[EMAIL to ${to}] ${subject}: ${text}`); return; }
  if (EMAIL_PROVIDER === 'brevo') {   // HTTPS (port 443), so it works on Render free instances where SMTP ports are blocked. The sender address must be verified in Brevo (one email link).
    const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(EMAIL_FROM), sender = m ? { name: m[1].replace(/^"|"$/g, '') || 'SH Sports', email: m[2] } : { name: 'SH Sports', email: String(EMAIL_FROM).trim() };
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
    const r = await fetch((E.BREVO_BASE || 'https://api.brevo.com') + '/v3/smtp/email', { method: 'POST', headers: { 'api-key': E.BREVO_API_KEY || '', 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sender, to: [{ email: to }], subject, htmlContent: '<p>' + esc(text) + '</p>' }) });
    if (!r.ok) throw new Error('Brevo ' + r.status + ' ' + (await r.text()).slice(0, 200)); return;
  }
  if (EMAIL_PROVIDER === 'resend') {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + (E.RESEND_API_KEY || ''), 'content-type': 'application/json' }, body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, text }) });
    if (!r.ok) throw new Error('Resend ' + r.status + ' ' + (await r.text()).slice(0, 200)); return;
  }
  if (EMAIL_PROVIDER === 'smtp') { const port = +E.SMTP_PORT || 465; return smtpSend({ host: E.SMTP_HOST || 'smtp.gmail.com', port, user: E.SMTP_USER, pass: E.SMTP_PASS, from: EMAIL_FROM, to, subject, text, mode: E.SMTP_TLS || (port === 465 ? 'ssl' : 'starttls') }); }
  throw new Error('Unknown EMAIL_PROVIDER');
}
const EMAIL_OTP_DIGITS = 6;
const EMAIL_OTP_TTL_SECONDS = 10 * 60;
const createEmailOtp = () => String(crypto.randomInt(0, 10 ** EMAIL_OTP_DIGITS)).padStart(EMAIL_OTP_DIGITS, '0');
const mailOtp = new Map(), mailProof = new Map();   // email -> {hash,salt,exp,tries}; proof -> {email,exp}
routes['POST /api/email/send'] = async (req, body, ip) => {
  const email = String(body.email || '').trim().toLowerCase();
  if (!validEmail(email)) return [400, { ok: false, error: 'Enter a valid email address' }];
  const purpose = ['reset', 'login'].includes(body.purpose) ? body.purpose : 'register', existing = db.users['e:' + email];
  if (purpose === 'register' && existing) return [200, { ok: false, exists: true, error: 'This email is already registered. Please login.' }];
  if (purpose !== 'register' && !existing) return [200, { ok: false, noAccount: true, error: 'No account for this email. Please register.' }];
  if (limited('m:' + email + ':30s', 1, 30e3)) return [429, { ok: false, error: 'Please wait 30 seconds before asking for another code' }];
  if (limited('m:' + email, 5, 36e5) || limited('mip:' + ip, 30, 36e5)) return [429, { ok: false, error: 'Too many requests. Try again later.' }];
  const code = createEmailOtp(), salt = crypto.randomBytes(8).toString('hex');
  mailOtp.set(email + ':' + purpose, { hash: hashCode(code, salt), salt, exp: Date.now() + EMAIL_OTP_TTL_SECONDS * 1000, tries: 0 });
  try { await sendMail(email, 'Your SH Sports code: ' + code, `Your Scoring Heroes code is ${code}. It works for 10 minutes. If you did not ask for it, ignore this email.`); }
  catch (e) { if (mailOtp.get(email + ':' + purpose)?.salt === salt) mailOtp.delete(email + ':' + purpose); console.error('mail:', e.message); return [502, { ok: false, error: 'Could not send the email right now. Try again later.' }]; }
  return [200, { ok: true, digits: EMAIL_OTP_DIGITS, expiresInSeconds: EMAIL_OTP_TTL_SECONDS, ...(EMAIL_PROVIDER === 'console' ? { devCode: code } : {}) }];
};
routes['POST /api/email/verify'] = async (req, body) => {
  const email = String(body.email || '').trim().toLowerCase(), purpose = ['reset', 'login'].includes(body.purpose) ? body.purpose : 'register', k = email + ':' + purpose, p = mailOtp.get(k);
  if (!p || p.exp < Date.now()) return [400, { ok: false, error: 'Code expired. Please request a new one.' }];
  if (p.tries >= 5) { mailOtp.delete(k); return [429, { ok: false, error: 'Too many wrong attempts. Request a new code.' }]; }
  const code = String(body.code ?? body.otp ?? '').trim();
  if (!/^\d{6}$/.test(code)) return [400, { ok: false, error: 'Enter the 6-digit email OTP' }];
  p.tries++;
  if (!safeEq(hashCode(code, p.salt), p.hash)) return [400, { ok: false, error: 'Wrong code, try again' }];
  mailOtp.delete(k);
  const proof = crypto.randomBytes(20).toString('hex'); mailProof.set(proof, { email, purpose, exp: Date.now() + 15 * 60e3 });
  return [200, { ok: true, proof }];
};
const useProof = (proof, email, purpose) => { const p = mailProof.get(String(proof || '')); if (!p) return false; mailProof.delete(String(proof)); return p.exp > Date.now() && p.email === email && p.purpose === purpose; };
routes['POST /api/auth/email-login'] = async (req, body) => {   // new device: the emailed code is the login. The returned token keeps this device signed in.
  const email = String(body.email || '').trim().toLowerCase(), u = db.users['e:' + email];
  if (!u || !useProof(body.proof, email, 'login')) return [400, { ok: false, error: 'Verify your email with the code first' }];
  if (u.closed) { if (Date.now() - u.closed > 30 * 864e5) return [400, { ok: false, error: 'This account was closed more than 30 days ago. Contact support to reopen it.' }]; delete u.closed; saveDb(); }
  return [200, { ok: true, profile: pub(u), token: sign('e:' + email) }];
};
routes['POST /api/auth/reset'] = async (req, body) => {   // forgot PIN for email accounts: the emailed code is the proof
  const email = String(body.email || '').trim().toLowerCase(), u = db.users['e:' + email];
  if (!u || !useProof(body.proof, email, 'reset')) return [400, { ok: false, error: 'Verify your email first' }];
  if (!validPin(body.newPin)) return [400, { ok: false, error: 'New PIN must be 4 to 6 digits' }];
  u.salt = crypto.randomBytes(8).toString('hex'); u.ph = pinHash(body.newPin, u.salt); u.emailVerified = true; fails.delete('e:' + email); saveDb();
  return [200, { ok: true }];
};
routes['POST /api/auth/register'] = async (req, body, ip) => {
  const P = pk(body), phone = P.key;
  if (!validIntl(P)) return [400, { ok: false, error: P.isEmail ? 'Enter a valid email address' : BADNUM }];
  if (!validPin(body.pin)) return [400, { ok: false, error: 'PIN must be 4 to 6 digits' }];
  if (limited('reg:' + ip, 20, 36e5)) return [429, { ok: false, error: 'Too many sign-ups from this device. Try later.' }];
  if (db.users[phone] || aliasBag()[phone]) return [200, { ok: false, exists: true, error: P.isEmail ? 'This email is already registered. Please login.' : 'This number is already registered. Please login.' }];
  if (P.isEmail && !useProof(body.proof, P.email, 'register')) return [400, { ok: false, needCode: true, error: 'Verify your email with the code we send you first' }];
  const c = cleanProfile(P.isEmail ? Object.assign({}, body.profile, { email: P.email }) : body.profile);
  if (c.error) return [400, { ok: false, error: c.error }];
  if (Object.values(db.users).some(u => u.nick.toLowerCase() === c.profile.nick.toLowerCase())) return [400, { ok: false, error: 'That nickname is taken' }];
  const salt = crypto.randomBytes(8).toString('hex');
  const u = db.users[phone] = { ...c.profile, phone, e164: e164(P), role: roleFor(phone, c.profile.kind), created: Date.now(), salt, ph: pinHash(body.pin, salt), ...(P.isEmail ? { emailVerified: true } : {}) };
  await userPid(phone, u);
  saveDb();
  return [200, { ok: true, profile: pub(u), token: sign(phone) }];
};
routes['POST /api/auth/login'] = async (req, body) => {
  const k0 = pk(body).key, phone = aliasBag()[k0] || k0, u = db.users[phone];
  if (locked(phone)) return [429, { ok: false, error: 'Too many wrong PINs. Try again in 15 minutes.' }];
  if (!u) return [200, { ok: false, noAccount: true, error: 'No account for this number. Please register.' }];
  if (!u.ph) return [200, { ok: false, error: 'This account has no PIN yet. Ask the admin to reset it.' }];
  if (!safeEq(pinHash(body.pin || '', u.salt), u.ph)) { bad(phone); return [200, { ok: false, error: 'Wrong PIN' }]; }
  fails.delete(phone);
  if (u.closed) { if (Date.now() - u.closed > 30 * 864e5) return [200, { ok: false, error: 'This account was closed more than 30 days ago. Contact support to reopen it.' }]; delete u.closed; saveDb(); }
  return [200, { ok: true, profile: pub(u), token: sign(phone), reopened: true }];
};
routes['POST /api/auth/pin'] = async (req, body) => {
  const phone = pk(body).key, u = db.users[phone];
  if (!u || !u.ph || locked(phone)) return [400, { ok: false, error: 'Not allowed' }];
  if (!safeEq(pinHash(body.pin || '', u.salt), u.ph)) { bad(phone); return [200, { ok: false, error: 'Current PIN is wrong' }]; }
  if (!validPin(body.newPin)) return [400, { ok: false, error: 'New PIN must be 4 to 6 digits' }];
  u.salt = crypto.randomBytes(8).toString('hex'); u.ph = pinHash(body.newPin, u.salt); saveDb();
  return [200, { ok: true }];
};

const allow = o => ORIGINS.length === 0 ? '*' : (ORIGINS.includes(o) ? o : 'null');
const sseClients = new Set();
const sseSend = o => { const line = `data: ${JSON.stringify(o)}\n\n`; for (const r of sseClients) { try { r.write(line); } catch { sseClients.delete(r); } } };
/* demo and abandoned test matches expire after 24 hours on the shared server copy too (demo flag, or never finished with fewer than 6 balls) */
setInterval(() => {
  try {
    const bag = db.shared && db.shared.matches, now = Date.now(); if (!bag) return; let n = 0;
    for (const [id, it] of Object.entries(bag)) {
      const m = it && it.data && it.data.m; if (!m || m.ended || m.status === 'done') continue;
      const t = +m.createdAt || +it.created || +it.updated || 0; if (!t || now - t < 864e5) continue;
      const balls = (m.innings || []).reduce((q, i) => q + (((i && i.ev) || []).length), 0);
      if (m.demo || m.umpires === 'Demo umpires' || balls < 6) { delete bag[id]; n++; sseSend({ col: 'matches', id, gone: 1 }); }
    }
    if (n) saveDb();
  } catch {}
}, 30 * 60 * 1000).unref();
setInterval(() => { for (const r of sseClients) { try { r.write(': ping\n\n'); } catch { sseClients.delete(r); } } }, 20000).unref();
http.createServer(async (req, res) => {
  const origin = req.headers.origin, path = new URL(req.url, 'http://x').pathname;
  const out = (code, obj) => {
    res.writeHead(code, { 'content-type': typeof obj === 'string' ? 'text/plain' : 'application/json', 'access-control-allow-origin': allow(origin), vary: 'origin', 'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS', 'access-control-allow-headers': 'authorization, content-type' });
    res.end(code === 204 ? '' : typeof obj === 'string' ? obj : JSON.stringify(obj));
  };
  if (req.method === 'OPTIONS') return out(204);
  if (E.SH_READONLY_REVIEW === '1') {
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
    if (req.method !== 'GET' && req.method !== 'HEAD') return out(405,{ok:false,error:'Read-only 3D review'});
    if (req.method === 'GET' && (path==='/api/live'||path==='/api/cric')) {
      const u=new URL(req.url,'http://x'), target=reviewFeedUrl(path,u.searchParams);
      if(!target)return out(400,{ok:false,error:'Unsupported public score request'});
      const data=await reviewScoreFeed(target);
      if(!data)return out(503,{ok:false,error:'Public match feed unavailable'});
      res.setHeader('X-SH-Review-Feed',data.stale?'public-score-cache':'public-score-live');
      return out(200,data.json);
    }
  }

  if (req.method === 'GET' && path === '/api/shared-stream') {   // live push: viewers hear about a saved match the moment the scorer's save lands
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no', 'access-control-allow-origin': allow(origin), vary: 'origin' });
    res.write('retry: 2000\n\n'); sseClients.add(res); req.on('close', () => sseClients.delete(res)); return;
  }
  if (req.method === 'GET' && path === '/api/series-matches') {   // all matches of one series from the provider (the main list is capped)
    const q = new URL(req.url, 'http://x').searchParams.get('id') || '';
    if (!YK()) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"ok":false,"error":"Bad request"}'); }
    try { const d = await YKP.seriesMatches(q); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' }); return res.end(JSON.stringify({ ok: true, matches: d })); }
    catch (e) { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, error: String(e.message || 'UPSTREAM').slice(0, 80) })); }
  }
  if (req.method === 'GET' && path === '/api/yk-data') {   // provider tables (rankings / series / points tables), cached, whitelisted
    const q = new URL(req.url, 'http://x').searchParams.get('p') || '';
    if (!YK() || !YKP.isOpenPath(q)) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"ok":false,"error":"Bad request"}'); }
    try { const d = await YKP.openData(q); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' }); return res.end(JSON.stringify({ ok: true, data: d })); }
    catch (e) { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, error: String(e.message || 'UPSTREAM').slice(0, 80) })); }
  }
  if (req.method === 'GET' && (path === '/api/yk-photo' || path === '/photo-credits')) {   // licensed player photos (Wikimedia Commons, free licences only); no photo -> the app shows its own avatar
    try {
      if (path === '/photo-credits') {
        const E2 = x => String(x || '').replace(/[<>&"]/g, ''), U2 = x => /^https?:\/\//.test(x || '') ? E2(x) : '';
        const derived = Object.values(db.autoAv || {}).filter(v => v.credit && v.credit.credit).map(v => [v.name + ' (Scoring Heroes portrait made from this photo)', { credit: v.credit.credit, license: v.credit.license, page: v.credit.page }]);
        const rows = [...YKP.photoCredits(), ...derived].map(([n, v]) => `<li>${E2(n)} — ${E2(v.credit)} · ${v.licenseUrl ? `<a href="${U2(v.licenseUrl)}">${E2(v.license)}</a>` : E2(v.license)}${v.page ? ` · <a href="${U2(v.page)}">source</a>` : ''}</li>`).join('');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Photo credits</title><body style="font:15px system-ui;padding:16px;max-width:720px;margin:auto"><h2>Player photo credits</h2><p>Photographs from Wikimedia Commons under free licences (CC BY, CC BY-SA, CC0, public domain).</p><ul>${rows || '<li>No photos shown yet.</li>'}</ul>`);
      }
      const name = String(new URL(req.url, 'http://x').searchParams.get('name') || '').trim().slice(0, 80);
      if (!name) return out(400, { ok: false, error: 'name required' });
      if (limited('ykph:' + (req.socket.remoteAddress || ''), 900, 36e5)) return out(429, { ok: false, error: 'Too many requests' });
      const k = name.toLowerCase(); let rec = ykPhotos.get(k);
      if (!rec || Date.now() - rec.t > (rec.ok ? 30 * 864e5 : 3 * 864e5)) {
        while (ykPhotoBusy >= 2) await new Promise(z => setTimeout(z, 250));
        ykPhotoBusy++; try { const r = await findPlayerPhoto(name); rec = { t: Date.now(), ...r }; } finally { ykPhotoBusy--; }
        ykPhotos.set(k, rec); if (ykPhotos.size > 3000) ykPhotos.clear();
      }
      if (!rec.ok) return out(404, { ok: false, error: 'No verified reusable photograph', reason: rec.reason || '' });
      res.writeHead(200, { 'content-type': rec.mime, 'cache-control': 'public, max-age=604800', 'x-content-type-options': 'nosniff', 'x-photo-credit': encodeURIComponent(rec.credit || ''), 'access-control-allow-origin': '*' });
      return res.end(rec.bytes);
    } catch (e) { return out(500, { ok: false, error: 'Photo failed' }); }
  }
  if (req.method === 'GET' && path === '/api/logo-px') {   // kit colour agent: team logo bytes with CORS so the live page can read its colours (provider image hosts only)
    try {
      const u = new URL(String(new URL(req.url, 'http://x').searchParams.get('u') || ''));
      if (u.protocol !== 'https:' || !/(^|\.)(cricapi\.com|cricketdata\.org|cricbuzz\.com|espncricinfo\.com|wikimedia\.org)$/i.test(u.hostname)) return out(400, { ok: false });
      const r = await fetch(u.href, { signal: AbortSignal.timeout(6000) });
      const ct = r.headers.get('content-type') || '';
      if (!r.ok || !/^image\//.test(ct)) return out(404, { ok: false });
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 1500000) return out(413, { ok: false });
      res.writeHead(200, { 'content-type': ct, 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*' }); return res.end(buf);
    } catch { return out(404, { ok: false }); }
  }
  if (req.method === 'GET' && path === '/api/player-3d') {   // the player's own 3D body: recipe kept in the db for good (same recipe -> same person), GLB built once with Ara 3D Gen and cached on disk
    const q = new URL(req.url, 'http://x').searchParams, name = String(q.get('name') || '').trim().slice(0, 80), fk = faceKey(name);
    if (fk.length < 3 || !P3D.available()) return out(404, { ok: false });
    const meta = { country: String(q.get('country') || '').slice(0, 40), team: String(q.get('team') || '').slice(0, 60), role: String(q.get('role') || '').slice(0, 40), style: String(q.get('style') || '').slice(0, 60), born: String(q.get('born') || '').slice(0, 30) };
    db.player3d ||= {}; let rec = db.player3d[fk];
    if (rec && rec.params.own && rec.params.gender !== 0 && rec.params.bodyV !== 2) { rec.params = { ...rec.params, modifiers: { ...P3D.MALE_CHEST, ...(rec.params.modifiers || {}) }, weight: Math.min(rec.params.weight, 0.42), bodyV: 2 }; saveDb(); }   // his own avatar keeps his face and hair; only the chest is made a man's
    if (!rec || (!rec.params.own && rec.params.bodyV !== 2) || (rec.params.guessed && !rec.params.own && P3D.regionOf(meta.country || meta.team))) {   /* older stock recipes are remade once with the men's chest fix */ rec = { params: P3D.buildParams(name, meta), name, at: Date.now() }; db.player3d[fk] = rec; saveDb(); }   // a guessed region is replaced once the country is known
    const dir = P3D_DIR, file = P3D_FILE('c-' + crypto.createHash('sha1').update(fk + JSON.stringify(rec.params)).digest('hex').slice(0, 16) + '.glb');
    if (!fs.existsSync(file)) {
      if (limited('p3d:' + (req.socket.remoteAddress || ''), 90, 36e5)) return out(429, { ok: false });
      p3dQueue = p3dQueue.then(async () => { if (fs.existsSync(file)) return; const g = await P3D.generate(rec.params); const sl = await P3D.slim(g); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, sl); }).catch(e => console.warn('player 3d build failed', name, e.message));
      await p3dQueue;
      if (!fs.existsSync(file)) return out(503, { ok: false });
    }
    res.writeHead(200, { 'content-type': 'model/gltf-binary', 'cache-control': 'public, max-age=2592000', 'access-control-allow-origin': '*' }); return res.end(fs.readFileSync(file));
  }
  if (req.method === 'GET' && path === '/api/avatar-face') {   // the user's own face for his 3D avatar (only users who uploaded one)
    const q = new URL(req.url, 'http://x').searchParams;
    const fk = faceKey(String(q.get('name') || '').trim().slice(0, 80));
    const f = q.has('playerId') ? lookupFace(db, q.get('playerId')) : db.faceTex && db.faceTex[fk];
    const m = f && /^data:image\/jpeg;base64,(.+)$/.exec(f.img); if (!m) return out(404, { ok: false });
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-face-fit, x-face-revision', 'x-face-revision': String(f.t||0)+':'+String(f.lockedAt||0), ...(f.fit ? { 'x-face-fit': JSON.stringify(f.fit) } : {}) }); return res.end(Buffer.from(m[1], 'base64'));
  }
  if (req.method === 'GET' && path === '/api/player-pic') {   // player picture agent for the broadcast: admin photo -> AI avatar -> licensed Wikimedia photo; 404 = the page draws its own figure
    const name = String(new URL(req.url, 'http://x').searchParams.get('name') || '').trim().slice(0, 80), fk = faceKey(name);
    if (fk.length < 2) return out(400, { ok: false });
    const fromData = d => { const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(String(d || '')); return m ? { mime: m[1], bytes: Buffer.from(m[2], 'base64') } : null; };
    let pic = fromData(db.faces && db.faces[fk] && db.faces[fk].img) || fromData(db.avatars && db.avatars[fk] && db.avatars[fk].img);
    if (!pic && db.autoAv && db.autoAv[fk]) { try { pic = { mime: 'image/webp', bytes: fs.readFileSync(autoAvFile(fk)) }; } catch {} }
    if (!pic) {
      if (limited('ppic:' + (req.socket.remoteAddress || ''), 1200, 36e5)) return out(429, { ok: false });
      const rec = await ppGet(name);   // photo agent cache: memory -> disk -> licensed Wikimedia photo
      if (rec.ok) pic = { mime: rec.mime, bytes: rec.bytes };
    }
    if (!pic) { res.writeHead(404, { 'content-type': 'application/json', 'cache-control': 'public, max-age=1800' }); return res.end('{"ok":false}'); }
    res.writeHead(200, { 'content-type': pic.mime, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' }); return res.end(pic.bytes);
  }
  if (req.method === 'GET' && path === '/api/news-poster') {   // news poster as an image URL: AI picture behind the caption, or the original graphic when no picture exists
    try {
      const id = String(new URL(req.url, 'http://x').searchParams.get('job') || '').slice(0, 40), job = (db.newsJobs || {})[id];
      if (!job || job.status === 'queued') return out(404, { ok: false, error: 'Poster not available' });
      if (limited('nposter:' + (req.socket.remoteAddress || ''), 600, 36e5)) return out(429, { ok: false, error: 'Too many requests' });
      let image = await newsImageBytes(job);
      if (!image && job.image && job.image.status === 'generated') { const r = await newsGenerate(job); if (r.ok) image = { mime: r.mime, bytes: r.bytes }; }   // nothing stored anywhere: same seed, same picture
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' });
      return res.end(renderNewsPoster(job, image));
    } catch (e) { return out(500, { ok: false, error: 'Poster failed' }); }
  }
  if (req.method === 'GET' && path === '/api/media-poster') {   // result poster as a real image URL, so apps can show it with a plain <img>
    try {
      const q = new URL(req.url, 'http://x').searchParams, mid = String(q.get('mid') || '').slice(0, 64);
      if (limited('media-poster:' + (req.socket.remoteAddress || ''), 600, 36e5)) return out(429, { ok: false, error: 'Too many requests' });
      const hit = (await mediaRows()).find(x => x.row.id === mid);
      const m = hit && prepWithArt(hit.row, { language: resolveLanguage(q.get('lang') || 'en').articleLanguage });
      if (!m || !m.ok) return out(404, { ok: false, error: 'Poster not available for this match' });
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' });
      return res.end(m.posterSvg);
    } catch (e) { return out(500, { ok: false, error: 'Poster failed' }); }
  }
  const STATIC = { '/manifest.webmanifest': 'application/manifest+json', '/sw.js': 'application/javascript', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png', '/icon-maskable.png': 'image/png', '/apple-touch-icon.png': 'image/png', '/sh-icon.png': 'image/png', '/logo-wide.png': 'image/png' };
  if (req.method === 'GET' && /^\/players\/[a-z0-9_]+\.webp$/.test(path)) { try { const f = fs.readFileSync(new URL('./public' + path, import.meta.url)); res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' }); return res.end(f); } catch { /* fall through */ } }
  if (req.method === 'GET' && /^\/balls\/[a-z0-9_]+\.webp$/.test(path)) { try { const f = fs.readFileSync(new URL('./public' + path, import.meta.url)); res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' }); return res.end(f); } catch { /* fall through */ } }
  if (req.method === 'GET' && /^\/posters\/[a-z0-9-]+\.webp$/.test(path)) { try { const f = fs.readFileSync(new URL('./public' + path, import.meta.url)); res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' }); return res.end(f); } catch { /* fall through */ } }
  const em = /^\/emblems\/[a-z-]+\.webp$/.exec(path);
  const lg = /^\/logos\/[a-z0-9._-]+\.(webp|png|jpg|jpeg|svg|json)$/i.exec(path);
  if (req.method === 'GET' && lg) { try { const f = fs.readFileSync(new URL('./public' + path, import.meta.url)); const x = lg[1].toLowerCase(); res.writeHead(200, { 'content-type': x === 'json' ? 'application/json' : x === 'svg' ? 'image/svg+xml' : x === 'jpg' ? 'image/jpeg' : 'image/' + x, 'cache-control': x === 'json' ? 'no-cache' : 'public, max-age=86400', 'access-control-allow-origin': '*' }); return res.end(f); } catch { /* fall through */ } }
  if (req.method === 'GET' && em) { try { const f = fs.readFileSync(new URL('./public' + path, import.meta.url)); res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=604800' }); return res.end(f); } catch { /* fall through */ } }
  if (req.method === 'GET' && STATIC[path]) {   // installable-app files (PWA)
    try { const f = fs.readFileSync(new URL('./public' + path, import.meta.url)); res.writeHead(200, { 'content-type': STATIC[path], 'cache-control': path === '/sw.js' ? 'no-cache' : 'public, max-age=86400' }); return res.end(f); } catch { /* fall through */ }
  }
  // Only explicitly configured, licensed HTTPS streams can be exposed to the player.
  // BROADCAST_FEEDS_JSON is a JSON array: [{matchId, name, url, territories:["IN"], priority:1}].
  // Territory must be enforced by the authorized video CDN; the server-side deployment territory is only an additional coarse filter. No user-selected country unlocks playback.
  if (req.method === 'GET' && path === '/api/broadcast-feeds') {
    let configured = [];
    try { configured = JSON.parse(E.BROADCAST_FEEDS_JSON || '[]'); } catch { return out(503, { ok: false, error: 'Broadcast configuration invalid' }); }
    if (!Array.isArray(configured)) return out(503, { ok: false, error: 'Broadcast configuration invalid' });
    const query = new URL(req.url, 'http://x').searchParams;
    const matchId = query.get('matchId') || '';
    if (!matchId || matchId.length > 128) return out(400, { ok: false, error: 'Valid matchId required' });
    const territory = String(E.BROADCAST_VIEWER_TERRITORY || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(territory)) return out(200, { ok: true, matchId, territory: null, feeds: [], reason: 'Viewer territory not verified' });
    const feeds = configured.filter(f => f && String(f.matchId) === matchId &&
      Array.isArray(f.territories) && f.territories.includes(territory) &&
      typeof f.url === 'string' && /^https:\/\/[^\s]+$/i.test(f.url) &&
      !/[?#].*(token|key|secret)=/i.test(f.url))
      .sort((a,b) => (Number(a.priority)||100)-(Number(b.priority)||100))
      .map(f => ({ id: String(f.id||f.name||'feed'), name: String(f.name||'Authorized feed'),
        url: f.url, type: f.type === 'mp4' ? 'video/mp4' : 'application/vnd.apple.mpegurl' }));
    return out(200, { ok: true, matchId, territory, feeds, reason: feeds.length ? null : 'No authorized stream configured for this match and territory' });
  }
  if (req.method === 'GET' && (/^\/vendor\/(three\.core\.js|three\.module\.js|GLTFLoader\.js|SkeletonUtils\.js|BufferGeometryUtils\.js|shdress\.js|shfixturekits\.js|sh-live-face-id\.js|sh-live-stature\.js|sh-bat-grip\.js|shnative-look\.js|shmatch-fit\.js|shtoss-closeup\.js|sh-toss-crest\.webp|shbowlact\.js|shequip\.js|shlife\.js|shsportplay\.js|shsportlife\.js|shbroadcast-look\.js|shface\.js|shface3d\.js|sh-helmet\.js|sh-pads\.js|sh-pad-front\.webp|sh-pad-back\.webp|sh-pad-strap\.webp|shstadium\.js|shbody\.js|shbat\.js|shbatplay\.js|shplay3d\.js|batting-master\.js|shglyph\.js|shfx3d\.js|shfield\.js|shled\.js|shpyro\.js|shea\.js|shout\.js|Xbot\.glb|sh_(?:p[1-9]|f[1-3]|anim)\.glb)$/.test(path) ||
      (/^\/vendor\/sh_(?:r[1-9]|rf[1-3])m?\.glb$/.test(path) &&
       new URL(req.url, 'http://x').searchParams.get('native-look') === '1'))) {   // 3D engine and the animated human model used by the game streams
    try {
      const f = path.slice('/vendor/'.length), body = fs.readFileSync(new URL('./public/vendor/' + f, import.meta.url));
      res.writeHead(200, { 'content-type': f.endsWith('.glb') ? 'model/gltf-binary' : f.endsWith('.webp') ? 'image/webp' : 'text/javascript; charset=utf-8', 'cache-control': /^(sh[a-z]*|batting-master)\.js$/.test(f) ? 'public, max-age=300' : 'public, max-age=604800', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' });
      return res.end(body);
    } catch { return out(404, { ok: false, error: 'Asset unavailable' }); }
  }
  if (req.method === 'GET' && /^\/vendor\/batpose\/[A-Z0-9_]{2,20}_[LR]\.json$/.test(path)) {   // baked batting pose tables (86 shots x right/left hand)
    try {
      const f = path.slice('/vendor/batpose/'.length), body = fs.readFileSync(new URL('./public/vendor/batpose/' + f, import.meta.url));
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' });
      return res.end(body);
    } catch { return out(404, { ok: false, error: 'Batting pose unavailable' }); }
  }
  if (req.method === 'GET' && /^\/packs\/[a-z0-9_]{3,32}\/(manifest\.json|[A-Z0-9_]{3,24}\/frame_\d{3}\.png)$/.test(path)) {   // drop-in transparent PNG sequence packs
    try {
      const f = path.slice('/packs/'.length), body = fs.readFileSync(new URL('./public/packs/' + f, import.meta.url));
      res.writeHead(200, { 'content-type': f.endsWith('.json') ? 'application/json' : 'image/png', 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' });
      return res.end(body);
    } catch { return out(404, { ok: false, error: 'Pack file unavailable' }); }
  }
  if (req.method === 'GET' && /^\/coins\/(gold|red|silver|sh)-(heads|tails)\.webp$/.test(path)) {   // toss coin faces
    try { const body = fs.readFileSync(new URL('./public' + path, import.meta.url)); res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }); return res.end(body); }
    catch { return out(404, { ok: false, error: 'Coin unavailable' }); }
  }
  if (req.method === 'GET' && /^\/mascots\/(four|six|wicket|drs|sh|shwkt|shsix|shfour|shump|shout|shkit|shwide|shnoball|shfree)\.webp$/.test(path)) {   // cricket mascot poses
    try { const body = fs.readFileSync(new URL('./public' + path, import.meta.url)); res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' }); return res.end(body); }
    catch { return out(404, { ok: false, error: 'Mascot unavailable' }); }
  }
  if (req.method === 'GET' && /^\/themes\/[a-z0-9-]{3,48}\.html$/.test(path)) {   // Theme Factory screens (original broadcast graphics)
    try {
      const body = fs.readFileSync(new URL('./public' + path, import.meta.url));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' });
      return res.end(body);
    } catch { return out(404, { ok: false, error: 'Theme screen unavailable' }); }
  }
  if (req.method === 'GET' && (path === '/media-studio' || path === '/media-studio/')) {
    try {
      const html = fs.readFileSync(new URL('./public/media-studio.html', import.meta.url));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; object-src 'none'" });
      return res.end(html);
    } catch { return out(404, { ok: false, error: 'Media Studio preview unavailable' }); }
  }
  if (req.method === 'GET' && path === '/broadcast-demo') {
    try {
      const html = fs.readFileSync(new URL('./public/broadcast-router-demo.html', import.meta.url));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      return res.end(html);
    } catch { return out(404, { ok: false, error: 'Broadcast demo unavailable' }); }
  }
  if (req.method === 'GET' && (path === '/demo-harness' || path === '/demo-harness.html')) {   // vertical demo screen: broadcast on top, real scorer below
    try { const html = fs.readFileSync(new URL('./public/demo-harness.html', import.meta.url)); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html); }
    catch { res.writeHead(404); return res.end('not found'); }
  }
  if (req.method === 'GET' && (path === '/install' || path === '/install.html')) {   // install guide: iPhone (Add to Home Screen) and Android (APK)
    try { const html = fs.readFileSync(new URL('./public/install.html', import.meta.url)); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(html); }
    catch { return out(404, { ok: false, error: 'Install page not available' }); }
  }
  if (req.method === 'GET' && path === '/vendor/hls.min.js') {   // hls.js 1.5.8 (Apache-2.0), plays .m3u8 in the Watch live player
    try { const body = fs.readFileSync(new URL('./public/vendor/hls.min.js', import.meta.url)); res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }); return res.end(body); } catch { return out(404, { ok: false }); }
  }
  if(req.method==='GET' && ['/watch','/external-watch.js','/external-watch.css','/external-watch-link.js','/watch-live.js'].includes(path)){
    const file=path==='/watch'?'external-watch.html':path.slice(1);
    try{const content=fs.readFileSync(new URL('./public/'+file,import.meta.url));
      res.writeHead(200,{'content-type':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'});return res.end(content);
    }catch{return out(404,{ok:false,error:'Watch page unavailable'});}
  }
  if (req.method === 'GET' && path === '/live-score') {
    try { const html = fs.readFileSync(new URL('./public/live-score.html', import.meta.url)); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html); }
    catch { return out(404, { ok: false, error: 'Live score page not installed' }); }
  }
  if (req.method === 'GET' && (path === '/yt/connect' || path === '/yt/callback')) {   // one-time YouTube "Allow" for the automatic match streams
    try { if (await YTL.page(path, new URL(req.url, 'http://x').searchParams, res) !== false) return; } catch (e) { return out(500, { ok: false, error: 'YouTube connection failed' }); }
  }
  if (req.method === 'GET' && path === '/api/oci/status') return out(200, (({ publicKey, ...o }) => o)(OCI.status()));
  if (req.method === 'GET' && path === '/oci-key') {   // phone-friendly page: the PUBLIC key to paste into Oracle, and the live status
    const s = OCI.status(), e = t => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Oracle key</title><body style="font:15px system-ui;background:#0b1630;color:#fff;padding:14px;max-width:640px;margin:auto"><h2>Scoring Heroes → Oracle</h2><p>Public key (safe to share). Tap Copy, then paste it in Oracle → API keys → Add API key → <b>Paste a public key</b>.</p><textarea id=k readonly style="width:100%;height:190px;font:12px monospace">${e(s.publicKey)}</textarea><button onclick="k.select();navigator.clipboard.writeText(k.value).then(()=>this.textContent='Copied ✓')" style="font:700 17px system-ui;padding:12px 22px;margin:8px 0;border:0;border-radius:10px;background:#ffd23f">Copy</button><p>Fingerprint: <b>${e(s.fingerprint)}</b></p><p>Ids set: <b>${s.configured ? 'yes' : 'not yet'}</b> · Tries: <b>${s.attempts}</b> · Servers: <b>${(s.instances || []).map(i => (i.lang || '?') + ' (' + (i.state || '') + ')').join(', ') || 'not yet'}</b></p><p>Languages wanted: <b>${(s.want || []).join(', ')}</b></p><p style="color:#9ab">${e(s.lastError)}</p></body>`);
  }
  // admin switch: pause / resume the automatic YouTube streams (no new lives listed or started while paused; resume brings everything back)
  if (req.method === 'POST' && path === '/api/yt/pause') {
    const sx = grUser(req); if (!sx || sx.u.role !== 'admin') return out(403, { ok: false, error: 'Admins only' });
    let body = ''; for await (const c of req) { body += c; if (body.length > 2000) break; } let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
    db.ytPaused = j.paused === true ? { at: Date.now(), by: sx.u.name || 'admin' } : null; saveDb(); return out(200, { ok: true, paused: !!db.ytPaused });
  }
  // admin switch: after the match, make our own live's recording public (one per match), or keep it as it is. Whole channel or one match.
  if (path === '/api/yt/after-match' && (req.method === 'GET' || req.method === 'POST')) {
    const sx = grUser(req); if (!sx || sx.u.role !== 'admin') return out(403, { ok: false, error: 'Admins only' });
    if (req.method === 'POST') {
      let body = ''; for await (const c of req) { body += c; if (body.length > 2000) break; } let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
      const a = db.ytAfterPublic = db.ytAfterPublic || { on: E.YT_AFTER_PUBLIC === '1', off: {} }; a.off = a.off || {};
      if (typeof j.on === 'boolean') a.on = j.on;
      const id = String(j.id || '').replace(/^[mw]/, '').slice(0, 80);
      if (id) { if (j.off === true) a.off[id] = { at: Date.now(), by: sx.u.name || 'admin' }; else delete a.off[id]; }
      a.at = Date.now(); saveDb();
    }
    return out(200, { ok: true, ...YTP.status().afterMatch, off: Object.keys((db.ytAfterPublic && db.ytAfterPublic.off) || {}) });
  }
  // lives left on YouTube by older app versions that never went on air: an admin sees the list, and only an admin's yes deletes them
  // (the app deletes its own new unaired lives by itself; these older ones wait for the owner, because a delete can't be undone)
  if (path === '/api/yt/cleanup-old' && (req.method === 'GET' || req.method === 'POST')) {
    const sx = grUser(req); if (!sx || sx.u.role !== 'admin') return out(403, { ok: false, error: 'Admins only' });
    try {
      if (req.method === 'GET') { const list = await YTP.oldLives(); return out(200, { ok: true, count: list.length, lives: list.map(b => ({ id: b.id, title: String(b.snippet.title || ''), start: b.snippet.scheduledStartTime || '' })) }); }
      let body = ''; for await (const c of req) { body += c; if (body.length > 200000) break; } let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
      const ids = Array.isArray(j.ids) ? j.ids.map(String).filter(x => /^[A-Za-z0-9_-]{6,20}$/.test(x)).slice(0, 1000) : [];
      if (!ids.length) return out(400, { ok: false, error: 'No lives chosen' });
      return out(200, { ok: true, ...(await YTP.removeOld(ids)) });
    } catch (e) { return out(502, { ok: false, error: String(e.message || e) }); }
  }
  if (req.method === 'GET' && path === '/yt/after-match') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(YT_AFTER_PAGE); }
  if (req.method === 'GET' && path === '/yt/cleanup') {   // phone page for the admin: list of the old empty lives + one Delete button
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(YT_CLEANUP_PAGE);
  }
  if (db.ytPaused && (path === '/api/yt/token' || path === '/api/yt/slot') && req.method === 'GET') return out(503, { ok: false, error: 'Streams are paused by the admin' });
  if (req.method === 'GET' && path === '/api/yt/token') { const [c, b] = await YTL.api(new URL(req.url, 'http://x').searchParams); if (c === 200) { db.ytSeen = Date.now(); if (Date.now() - ytSeenSaved > 30 * 60e3) { ytSeenSaved = Date.now(); saveDb(); } } return out(c, b); }
  if (req.method === 'GET' && path === '/api/yt/slot') {   // streamer: the YouTube live for one match + language (planned earlier, or made now)
    const q = new URL(req.url, 'http://x').searchParams, [c, b] = await YTL.api(q); if (c !== 200) return out(c, b);
    try { const it = await YTP.slot(String(q.get('id') || ''), String(q.get('lang') || 'en')); return out(200, { ok: true, broadcast: it.broadcast, target: it.target, title: it.title }); } catch (e) { return out(502, { ok: false, error: String(e.message || e) }); }
  }
  if (req.method === 'GET' && path === '/api/yt/beat') {   // streamer heartbeat: cloud server or home computer; tells the computer when the cloud runs
    const q = new URL(req.url, 'http://x').searchParams, k = String(q.get('k') || ''), sec = String(E.YT_STREAMER_SECRET || '');
    if (!sec || k.length !== sec.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(sec))) return out(403, { ok: false });
    const who = q.get('who') === 'pc' ? 'pc' : 'cloud'; db.ytBeat = db.ytBeat || {}; db.ytBeat[who] = Date.now(); try { const st = JSON.parse(String(q.get('st') || 'null')); if (st && typeof st === 'object') db.ytBeat.st = { ...st, who, at: Date.now() }; } catch {} db.ytSeen = Date.now(); const su = String(q.get('url') || ''); if (/^https:\/\/[a-z0-9-]+\.hf\.space$/.test(su)) db.ytWakeUrl = su;
    if (Date.now() - ytSeenSaved > 30 * 60e3) { ytSeenSaved = Date.now(); saveDb(); }
    let assign = null; const boxId = String(q.get('box') || '').slice(0, 60);
    if (who === 'cloud' && boxId) { try { assign = await YTP.assign(boxId, +q.get('cap') || 1); } catch (e) {} }
    return out(200, { ok: true, paused: !!db.ytPaused, cloud: Date.now() - (db.ytBeat.cloud || 0) < 5 * 60e3, pc: Date.now() - (db.ytBeat.pc || 0) < 5 * 60e3, assign });
  }
  if (req.method === 'GET' && path === '/api/vl-health') {   // the streamed broadcast page reports once a minute: is the 3D on air, which drawing engine
    const q = new URL(req.url, 'http://x').searchParams, id = String(q.get('id') || '').slice(0, 40), lang = String(q.get('lang') || 'en').slice(0, 4);
    if (!/^(sm)?[0-9a-z-]{1,40}$/i.test(id) || limited('vlh:' + (req.socket.remoteAddress || ''), 600, 36e5)) return out(400, { ok: false });
    vlHealth.set(id + '|' + lang, { id, lang, sh3d: String(q.get('sh3d') || '').slice(0, 10), tries: +q.get('tries') || 0, gl: String(q.get('gl') || '').slice(0, 80), at: Date.now() });
    for (const [k, v] of vlHealth) if (Date.now() - v.at > 3 * 36e5) vlHealth.delete(k);
    return out(200, { ok: true });
  }
  if (req.method === 'GET' && path === '/api/yt/watch') {
    const q = new URL(req.url, 'http://x').searchParams, id = String(q.get('id') || '').slice(0, 40);
    let w = YTP.watch(id, String(q.get('lang') || 'en').slice(0, 4));
    // 3D View must not use a stream still showing the fallback picture or one no longer on air.
    if (q.get('only3d') === '1' && w?.video) {
      const h = vlHealth.get(id + '|' + w.lang);
      if (db.ytPaused || h?.sh3d !== 'on' || Date.now() - h.at > 120e3) w = null;
    }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }); return res.end(JSON.stringify(w || { video: null }));
  }
  if (req.method === 'GET' && path === '/api/yt/subs') {   // new subscribers for the on-air thank-you card (name + picture), newest first
    const since = +new URL(req.url, 'http://x').searchParams.get('since') || 0, L = (db.ytSubs && db.ytSubs.list) || [];
    return out(200, { ok: true, now: Date.now(), subs: L.filter(x => x.t > since && Date.now() - x.t < 30 * 60e3).slice(0, 10).map(x => ({ id: x.id, name: x.name, pic: x.pic, t: x.t })) });
  }
  if (req.method === 'GET' && path === '/api/yt/plan') return out(200, { ...YTP.status(), paused: !!db.ytPaused, streamer: (db.ytBeat && db.ytBeat.st) || null, pages: [...vlHealth.values()].filter(v => Date.now() - v.at < 5 * 60e3) });   // streamer report: picture health of each stream (black / frozen / drawing mode)
  if (req.method === 'GET' && path === '/api/yt/thumb') {   // preview of a match thumbnail (PNG)
    const q = new URL(req.url, 'http://x').searchParams, d = await liveMatches().catch(() => null), m = ((d && d.matches) || []).find(x => String(x.id) === String(q.get('id'))) || ((d && d.matches) || [])[0];
    const img = m && await YTP.thumbnail(m, ['te', 'hi'].includes(q.get('lang')) ? q.get('lang') : 'en').catch(() => null);
    if (!img) return out(404, { ok: false });
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); return res.end(img);
  }
  if (req.method === 'GET' && path === '/api/yt/words') { const q = new URL(req.url, 'http://x').searchParams, d = await liveMatches().catch(() => null), m = ((d && d.matches) || []).find(x => String(x.id) === String(q.get('id'))) || ((d && d.matches) || [])[0]; return out(200, m ? YTP.words(m, q.get('lang') || 'en') : {}); }
  if (req.method === 'GET' && path === '/api/vl-tts') {   // commentator voice for one line (Gemini TTS, cached); {ok:false} = the page uses the device voice
    const q = new URL(req.url, 'http://x').searchParams;
    if (limited('vlt:' + (req.socket.remoteAddress || ''), 1500, 36e5)) return out(429, { ok: false });
    const r = await (await import('./broadcast-commentary.mjs')).speech({ text: q.get('text'), lang: q.get('lang'), role: q.get('role'), mood: q.get('mood') });
    if (!r.ok) return out(200, { ok: false, reason: r.reason });
    res.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }); return res.end(r.bytes);
  }
  if (req.method === 'GET' && path === '/api/vl-bg') {   // photo-real stadium backdrops for the virtual broadcast: free AI picture (fixed seed = same picture every time), cached in memory and on disk
    const k = String(new URL(req.url, 'http://x').searchParams.get('k') || '');
    if (!VLBG.prompts[k.split('-')[0]] || !/^(day|dusk|night)-(h|v)$/.test(k)) return out(400, { ok: false, error: 'bad k' });
    try { const r = await VLBG.get(k); if (!r) return out(404, { ok: false, error: 'not ready' });
      res.writeHead(200, { 'content-type': r.mime, 'cache-control': 'public, max-age=2592000, immutable', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' }); return res.end(r.bytes); }
    catch { return out(502, { ok: false, error: 'image failed' }); }
  }
  if (req.method === 'GET' && /^\/shb\/(?:(?:index|overlay|game)\.html|css\/overlay\.css|js\/(?:sports|store|bridge|overlay-view|game-link|swing-bat|swing-modes)\.js)?$/.test(path)) {   // SH broadcast module: 3D ground (game.html), phone scorer, OBS overlay
    try {
      const f = path.slice('/shb/'.length) || 'index.html', body = fs.readFileSync(new URL('./public/shb/' + f, import.meta.url));
      res.writeHead(200, { 'content-type': f.endsWith('.css') ? 'text/css; charset=utf-8' : f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
      return res.end(body);
    } catch { return out(404, { ok: false, error: 'Broadcast module not installed' }); }
  }
  if (req.method === 'GET' && (path === '/motion-studio' || path === '/motion-studio.html')) {   // Motion Studio (admin): phone video -> 3D player action
    try { const html = fs.readFileSync(new URL('./public/motion-studio.html', import.meta.url)); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); return res.end(html); } catch { return out(404, { ok: false, error: 'Not installed' }); }
  }
  if (req.method === 'GET' && /^\/motion-studio\/body-(1|2|3)\.glb$/.test(path)) {   // preview bodies for the studio (Rocketbox, MIT; phone-size copies)
    try { const body = fs.readFileSync(new URL('./public/vendor/sh_r' + path.match(/body-(\d)/)[1] + 'm.glb', import.meta.url)); res.writeHead(200, { 'content-type': 'model/gltf-binary', 'cache-control': 'public, max-age=604800', 'x-content-type-options': 'nosniff' }); return res.end(body); } catch { return out(404, { ok: false }); }
  }
  if (req.method === 'GET' && path === '/vendor/shmotion.js') {
    try { const body = fs.readFileSync(new URL('./public/vendor/shmotion.js', import.meta.url)); res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }); return res.end(body); } catch { return out(404, { ok: false }); }
  }
  // MediaPipe Pose (Apache-2.0) served from this server, so the studio works on networks that block outside script hosts
  if (req.method === 'GET' && /^\/vendor\/mediapipe\/(vision_bundle\.mjs|wasm\/vision_wasm_(?:module_)?internal\.(?:js|wasm))$/.test(path)) {
    try { const f = path.slice('/vendor/mediapipe/'.length), body = fs.readFileSync(new URL('./node_modules/@mediapipe/tasks-vision/' + f, import.meta.url));
      res.writeHead(200, { 'content-type': f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }); return res.end(body); }
    catch { return out(404, { ok: false, error: 'Pose engine not installed' }); }
  }
  if (req.method === 'GET' && /^\/vendor\/mediapipe\/pose_landmarker_(lite|full|heavy)\.task$/.test(path)) {   // the pose model (Apache-2.0), fetched once from Google's model store and kept
    const m = /_(lite|full|heavy)\./.exec(path)[1], dir = path_.join(path_.dirname(DATA_FILE), 'mediapipe-models'), file = path_.join(dir, 'pose_landmarker_' + m + '.task');
    try { let body; try { body = fs.readFileSync(file); } catch {
        const r = await fetch('https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_' + m + '/float16/latest/pose_landmarker_' + m + '.task'); if (!r.ok) throw new Error('model ' + r.status);
        body = Buffer.from(await r.arrayBuffer()); if (body.length < 1e6) throw new Error('model too small'); try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, body); } catch {} }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=2592000', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }); return res.end(body); }
    catch (e) { return out(502, { ok: false, error: 'Pose model unavailable' }); }
  }
  if (req.method === 'GET' && (path === '/avatar-view' || path === '/avatar-view.html')) {   // the profile's 360° 3D avatar viewer (embedded in My profile)
    try { const html = fs.readFileSync(new URL('./public/avatar-view.html', import.meta.url)); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); return res.end(html); } catch { return out(404, { ok: false }); }
  }
  if (req.method === 'GET' && (path === '/virtual-live' || path === '/virtual-live.html')) {   // virtual broadcast: provider live data drawn as TV graphics with own commentary, AI voice and crowd sound (in-app Watch live and the YouTube auto-streamer)
    try { const html = fs.readFileSync(new URL('./public/virtual-live.html', import.meta.url)); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); return res.end(html); }
    catch { return out(404, { ok: false, error: 'Virtual broadcast not installed' }); }
  }
  if (req.method === 'GET' && path === '/live-studio') {
    try { const html = fs.readFileSync(new URL('./public/live-studio.html', import.meta.url)); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html); }
    catch { return out(404, { ok: false, error: 'Live studio not installed' }); }
  }
  if (req.method === 'GET' && path.startsWith('/app-js/')) {   // the app's code files (see splitAppScripts): cached on the phone for a year
    appPage();
    const f = APP_JS.get(path.slice('/app-js/'.length)), ae = String(req.headers['accept-encoding'] || '');
    if (!f) return out(404, { ok: false, error: 'Old app file: reload the app' });
    const base = { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable', vary: 'accept-encoding', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' };
    if (/\bbr\b/.test(ae)) { res.writeHead(200, { ...base, 'content-encoding': 'br', 'content-length': f.br.length }); return res.end(f.br); }
    if (/\bgzip\b/.test(ae)) { res.writeHead(200, { ...base, 'content-encoding': 'gzip', 'content-length': f.gz.length }); return res.end(f.gz); }
    res.writeHead(200, { ...base, 'content-length': f.body.length }); return res.end(f.body);
  }
  if (req.method === 'GET' && (path === '/' || path === '/index.html')) {   // serve the app itself, same address as the API
    try {   // the page is ~2.5 MB: build it once, compress it, and let browsers revalidate with an ETag (a 304 costs almost nothing). This is what keeps Render bandwidth low.
      const P = appPage(), inm = String(req.headers['if-none-match'] || ''), ae = String(req.headers['accept-encoding'] || '');
      const pq = new URL(req.url, 'http://x').searchParams.get('player'), pc = pq && /^[\w-]{3,40}$/.test(pq) && db.shared && db.shared.players && db.shared.players[pq] && db.shared.players[pq].data && db.shared.players[pq].data.c;
      if (pc) {   // a shared player link: give WhatsApp, Telegram and other link previews the player's name and numbers (public card only)
        const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0], host = String(req.headers.host || ''), origin = /^[\w.:-]+$/.test(host) ? proto + '://' + host : '';
        const ttl = esc(pc.name + ' · Scoring Heroes'), dsc = esc([pc.role, pc.team, pc.m + ' matches', pc.r + ' runs', pc.w + ' wickets'].filter(Boolean).join(' · ')), img = origin ? esc(origin + '/icon-512.png') : '';
        const tags = '<title>' + ttl + '</title><meta property="og:type" content="profile"><meta property="og:site_name" content="Scoring Heroes"><meta property="og:title" content="' + ttl + '"><meta property="og:description" content="' + dsc + '"><meta name="description" content="' + dsc + '">' + (img ? '<meta property="og:image" content="' + img + '"><meta name="twitter:card" content="summary"><meta name="twitter:image" content="' + img + '">' : '') + (origin ? '<meta property="og:url" content="' + esc(origin + '/?player=' + pq) + '">' : '');
        const html2 = P.html.toString('utf8').replace(/<title>[^<]*<\/title>/, '').replace('</head>', tags + '</head>'), hd = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', vary: 'accept-encoding' };
        if (/\bgzip\b/.test(ae)) { const z = zlib.gzipSync(html2, { level: 6 }); res.writeHead(200, { ...hd, 'content-encoding': 'gzip', 'content-length': z.length }); return res.end(z); }
        res.writeHead(200, hd); return res.end(html2);
      }
      const base = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', etag: P.etag, vary: 'accept-encoding', 'x-sh-commit': String(E.RENDER_GIT_COMMIT || 'local') };
      if (inm === P.etag) { res.writeHead(304, base); return res.end(); }
      if (/\bbr\b/.test(ae)) { res.writeHead(200, { ...base, 'content-encoding': 'br', 'content-length': P.br.length }); return res.end(P.br); }
      if (/\bgzip\b/.test(ae)) { res.writeHead(200, { ...base, 'content-encoding': 'gzip', 'content-length': P.gz.length }); return res.end(P.gz); }
      res.writeHead(200, base); return res.end(P.html);
    } catch { /* fall through to 404 */ }
  }
  if (path === '/api/academy' || path === '/api/academy/mine') {   // academy backup/sync for the owner; parents read only their own child's record by signed-in mobile number
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in again' });
    const bag = (db.academy = db.academy || {}), d10 = v => String(v || '').replace(/\D/g, '').slice(-10);
    if (path === '/api/academy/mine' && req.method === 'GET') {
      const me = d10(phone), items = [], mk = new Date().toISOString().slice(0, 7);
      if (me.length === 10) for (const [own, ac] of Object.entries(bag)) for (const st of (ac.students || [])) {
        if (d10(st.phone) !== me) continue;
        const b = (ac.batches || []).find(x => x.id === st.batch), c = (ac.coaches || []).find(x => x.id === st.coachId || x.name === st.coach), days = Object.keys(st.att || {}).sort(), paid = st.paid || {};
        items.push({ academy: String(ac.name || 'Academy').slice(0, 60), ownerPhone: own === phone ? '' : own.slice(0, 3) + '*****' + own.slice(-2), id: st.id, name: st.name, sport: st.sport || 'Cricket', level: st.level || '', batch: b ? { name: b.name, days: b.days || [], time: b.time || '' } : null, coach: (c && c.name) || st.coach || '', fee: +st.fee || 0, paid: Object.fromEntries(Object.keys(paid).sort().slice(-6).map(k => [k, typeof paid[k] === 'number' ? paid[k] : (paid[k] ? +st.fee || 0 : 0)])), thisMonth: mk, att: { n: days.length, p: days.filter(x => st.att[x]).length, last: days.slice(-14).map(x => [x, st.att[x] ? 1 : 0]) } });
      }
      return out(200, { ok: true, items });
    }
    if (path === '/api/academy' && req.method === 'GET') return out(200, { ok: true, academy: bag[phone] || null });
    if (path === '/api/academy' && req.method === 'PUT') {
      if (limited('ay:' + phone, 120, 36e5)) return out(429, { ok: false, error: 'Too many requests, slow down' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 400000) return out(413, { ok: false, error: 'Too large' }); }
      let b; try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); }
      const a = b && b.academy; if (!a || typeof a !== 'object' || !Array.isArray(a.students)) return out(400, { ok: false, error: 'Bad academy data' });
      const str = (v, n) => String(v == null ? '' : v).slice(0, n), arr = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
      const clean = { name: str(a.name, 60), updated: Date.now(),
        students: arr(a.students, 2000).map(x => ({ id: str(x.id, 24), name: str(x.name, 60), sport: str(x.sport, 30), dob: str(x.dob, 10), batch: str(x.batch, 24), coach: str(x.coach, 60), coachId: str(x.coachId, 24), fee: Math.max(0, +x.fee || 0), level: str(x.level, 20), parent: str(x.parent, 60), phone: str(x.phone, 20), paid: x.paid && typeof x.paid === 'object' ? Object.fromEntries(Object.entries(x.paid).slice(-36).map(([k, v]) => [str(k, 7), typeof v === 'number' ? v : (v ? 1 : 0)])) : {}, att: x.att && typeof x.att === 'object' ? Object.fromEntries(Object.entries(x.att).slice(-400).map(([k, v]) => [str(k, 10), v ? 1 : 0])) : {} })),
        batches: arr(a.batches, 200).map(x => ({ id: str(x.id, 24), name: str(x.name, 60), days: arr(x.days, 7).map(d => str(d, 3)), time: str(x.time, 30) })),
        coaches: arr(a.coaches, 100).map(x => ({ id: str(x.id, 24), name: str(x.name, 60) })) };
      bag[phone] = clean; saveDb(); return out(200, { ok: true, students: clean.students.length });
    }
    return out(405, { ok: false, error: 'Method not allowed' });
  }
  if (path.startsWith('/api/gbook/')) {   // online ground booking: customers request, the ground's owner accepts. Prices and clashes are decided here, never by the client.
    const [, , , gid, bid] = path.split('/'), tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    const gr = (db.shared.grounds || {})[gid], g = gr && gr.data && gr.data.g;
    if (!g) return out(404, { ok: false, error: 'Ground not found' });
    const bag = (db.gb = db.gb || {}), L = (bag[gid] = bag[gid] || {}), isOwner = !!phone && (gr.owner === phone || (u && u.role === 'admin'));
    const mins = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : NaN; };
    const slotMin = [30, 60, 90, 120].includes(+g.slotMin) ? +g.slotMin : 60, rt = g.rates || {}, base = +rt.base || +g.rate || 0, peak = +rt.peak || base, wk = +rt.wkend || base, pf = +g.peakFrom || 17;
    const price = (date, s, d) => { const we = [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay()); let tot = 0; for (let m = s; m < s + d; m += slotMin) tot += (we ? wk : (m / 60 >= pf ? peak : base)) * Math.min(slotMin, s + d - m) / 60; return Math.round(tot); };
    const clash = (date, s, e, skip) => Object.values(L).find(b => b.id !== skip && b.date === date && b.status !== 'cancelled' && s < b.start + b.dur && e > b.start);
    const pub = b => ({ id: b.id, date: b.date, start: b.start, dur: b.dur, status: b.status });
    const full = b => ({ id: b.id, date: b.date, start: b.start, dur: b.dur, status: b.status, who: b.who, phone: b.phone, note: b.note, amt: b.amt, paid: b.paid, created: b.created, mine: b.owner === phone });
    if (req.method === 'GET' && !bid) {
      const q = new URL(req.url, 'http://x').searchParams;
      if (q.get('busy')) return out(200, { ok: true, busy: Object.values(L).filter(b => b.status !== 'cancelled' && (!q.get('date') || b.date === q.get('date'))).map(pub) });
      if (!u) return out(401, { ok: false, error: 'Please sign in again' });
      return out(200, { ok: true, owner: isOwner, items: Object.values(L).filter(b => isOwner || b.owner === phone).sort((a, b) => b.created - a.created).slice(0, 300).map(full) });
    }
    if (!u) return out(401, { ok: false, error: 'Please sign in again' });
    if (limited('gb:' + phone, 60, 36e5)) return out(429, { ok: false, error: 'Too many requests, slow down' });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 4000) return out(413, { ok: false, error: 'Too large' }); }
    let b = {}; if (raw) { try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); } }
    if (req.method === 'POST' && !bid) {
      const date = String(b.date || ''), s = mins(b.start), d = Math.floor(+b.dur), today = new Date().toISOString().slice(0, 10), str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return out(400, { ok: false, error: 'Pick a valid future date' });
      if (!(s >= 0) || !(d >= slotMin) || d > 720 || d % slotMin) return out(400, { ok: false, error: 'Pick a valid start time and duration' });
      if (g.on === false) return out(409, { ok: false, error: 'This ground is not taking bookings' });
      if ((g.blackout || []).includes(date)) return out(409, { ok: false, error: 'Ground is closed on this date' });
      if (s < mins(g.open || '06:00') || s + d > mins(g.close || '22:00')) return out(409, { ok: false, error: 'Outside opening hours' });
      if (clash(date, s, s + d)) return out(409, { ok: false, error: 'That time is already booked' });
      const who = str(b.who, 60), ph = str(b.phone, 20); if (!who || !/^[+\d][\d\s-]{6,17}$/.test(ph)) return out(400, { ok: false, error: 'Enter your name and a valid mobile number' });
      const id = crypto.randomBytes(5).toString('hex'), now = Date.now(), status = isOwner ? 'confirmed' : 'requested';
      L[id] = { id, owner: phone, date, start: s, dur: d, who, phone: ph, note: str(b.note, 100), amt: price(date, s, d), paid: 0, status, created: now };
      saveDb(); return out(200, { ok: true, booking: full(L[id]) });
    }
    const cur = L[bid]; if (!cur) return out(404, { ok: false, error: 'Booking not found' });
    if (req.method === 'PUT') {
      const st = String(b.status || '');
      if (st === 'cancelled') { if (!isOwner && cur.owner !== phone) return out(403, { ok: false, error: 'Not allowed' }); cur.status = 'cancelled'; }
      else if (['confirmed', 'completed'].includes(st)) { if (!isOwner) return out(403, { ok: false, error: 'Only the ground owner can do this' }); if (cur.status === 'cancelled') return out(409, { ok: false, error: 'Booking was cancelled' }); if (st === 'confirmed' && clash(cur.date, cur.start, cur.start + cur.dur, cur.id)) return out(409, { ok: false, error: 'That time is already booked' }); cur.status = st; }
      else if (b.paid != null) { if (!isOwner) return out(403, { ok: false, error: 'Only the ground owner can record payments' }); const p = Math.floor(+b.paid); if (!(p >= 0) || p > cur.amt) return out(400, { ok: false, error: 'Amount is more than the total' }); cur.paid = p; }
      else return out(400, { ok: false, error: 'Nothing to change' });
      cur.updated = Date.now(); saveDb(); return out(200, { ok: true, booking: full(cur) });
    }
    return out(405, { ok: false, error: 'Method not allowed' });
  }
  if (path.startsWith('/api/shared/')) {   // shared public data: matches, tournaments, auctions (anyone reads, the owner writes)
    const [, , , col, id] = path.split('/'), COLS = ['matches', 'sports', 'tours', 'auc', 'grounds', 'market', 'teams', 'players', 'logos'];
    if (!COLS.includes(col)) return out(404, { ok: false, error: 'Unknown collection' });
    const bag = db.shared[col] = db.shared[col] || {};
    if (req.method === 'GET' && !id) {
      const since = +new URL(req.url, 'http://x').searchParams.get('since') || 0;
      const list = Object.values(bag).filter(d => d.updated > since).sort((a, b) => b.updated - a.updated).slice(0, 200);
      return out(200, { ok: true, items: list, now: Date.now() });
    }
    if (req.method === 'GET') return bag[id] ? out(200, { ok: true, item: bag[id] }) : out(404, { ok: false, error: 'Not found' });
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in again' });
    if (col === 'logos' && u.role !== 'admin') return out(403, { ok: false, error: 'Only an admin can change the team logo library' });
    if (!id || !/^[\w-]{3,40}$/.test(id)) return out(400, { ok: false, error: 'Bad id' });
    const cur = bag[id];
    if (cur && cur.owner !== phone && u.role !== 'admin') return out(403, { ok: false, error: 'Only the owner can change this' });
    if (req.method === 'DELETE') { delete bag[id]; saveDb(); sseSend({ col, id, gone: 1 }); return out(200, { ok: true }); }
    if (req.method !== 'PUT') return out(405, { ok: false, error: 'Method not allowed' });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 400000) return out(413, { ok: false, error: 'Too large' }); }
    let b; try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); }
    if (col === 'players') {   // public player card: the player's own account or an admin shares a small summary so a ?player= link opens on any phone; no phone, email or date of birth
      const c = b.data && b.data.c, str = (v, n) => v == null || (typeof v === 'string' && v.length <= n), num = v => v == null || (Number.isFinite(v) && v >= 0 && v < 1e6);
      if (!c || c.id !== id || typeof c.name !== 'string' || !c.name.trim() || !str(c.name, 60) || !str(c.role, 20) || !str(c.team, 60) || !str(c.city, 60) || !str(c.shid, 24) || !str(c.bat, 40) || !str(c.bowl, 40) || !num(c.m) || !num(c.r) || !num(c.w) || !num(c.hs) || !num(c.f50) || !num(c.f100) || (c.lg != null && !/^\d{1,12}$/.test(String(c.lg)))  || (c.cf != null && !(() => { try { const j = JSON.stringify(c.cf); if (j.length > 9000 || typeof c.cf !== 'object') return false; const okV = o => o && typeof o === 'object' && Object.values(o).every(v => typeof v === 'string' || typeof v === 'number'); const okS = x => x && typeof x === 'object' && okV(x.bat || {}) && okV(x.bowl || {}); return okS(c.cf.all || {}) && Object.entries(c.cf.fm || {}).every(([k, v]) => k.length <= 30 && okS(v)) && Object.entries(c.cf.tn || {}).every(([k, v]) => k.length <= 80 && okS(v)); } catch { return false; } })())|| (c.e != null && !(Array.isArray(c.e) && c.e.length <= 16 && c.e.every(x => Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && x[0].length <= 20 && typeof x[1] === 'string' && x[1].length <= 20)))) return out(400, { ok: false, error: 'Invalid player card' });
      b.data = { c: { id, name: c.name.trim(), role: c.role || '', team: c.team || '', city: c.city || '', shid: c.shid || '', bat: c.bat || '', bowl: c.bowl || '', m: c.m || 0, r: c.r || 0, w: c.w || 0, hs: c.hs || 0, f50: c.f50 || 0, f100: c.f100 || 0, lg: c.lg ? String(c.lg) : '', cf: c.cf || null, e: Array.isArray(c.e) ? c.e : [], at: Date.now() } };
    }
    if (col === 'logos' && req.method === 'PUT') {   // team logo library: admin adds a small image plus the names it matches
      const l = b.data && b.data.l, okN = Array.isArray(l && l.names) && l.names.length > 0 && l.names.length <= 10 && l.names.every(n => typeof n === 'string' && n.trim() && n.length <= 60);
      if (!l || l.id !== id || !okN || typeof l.img !== 'string' || !/^data:image\/(png|webp|jpeg);base64,/.test(l.img) || l.img.length > 150000) return out(400, { ok: false, error: 'Invalid logo' });
      b.data = { l: { id, names: l.names.map(n => n.trim()), img: l.img } };
    }
    if (col === 'sports') {
      const m = b.data && b.data.m;
      if (!m || m.id !== id || !['football','kabaddi','bd','bd15','vb','vbb','tennis','basketball','rugby','tt','pb'].includes(m.sport) ||
          !Array.isArray(m.tn) || m.tn.length !== 2 || m.tn.some(n => typeof n !== 'string' || !n.trim() || n.length > 100) ||
          (m.ev != null && !Array.isArray(m.ev)) || (m.log != null && !Array.isArray(m.log))) {
        return out(400, { ok: false, error: 'Invalid sport match' });
      }
      delete m.rm; delete m._sh;
    }
    if (col === 'market') {   // marketplace listing: owner publishes, anyone reads; only an admin can mark a shop/brand listing verified
      const x = b.data && b.data.x, str = (v, n) => typeof v === 'string' && v.trim() && v.length <= n;
      if (!x || x.id !== id || !str(x.title, 120) || (x.desc != null && String(x.desc).length > 600) || (x.price != null && String(x.price).length > 14) ||
          (x.img != null && (typeof x.img !== 'string' || x.img.length > 300000)) || (x.phone != null && String(x.phone).length > 20) || (x.status != null && !['open', 'active', 'sold', 'removed'].includes(x.status))) {
        return out(400, { ok: false, error: 'Invalid listing' });
      }
      delete x.rm; delete x._sh; delete x._pv;
      const was = cur && cur.data && cur.data.x && cur.data.x.verified;
      if (u.role !== 'admin') { if (x.kind && !['used', 'rent', 'rfq'].includes(x.kind)) x.verified = was === true ? true : false; else delete x.verified; }
    }
    if (col === 'teams') {   // public team card: name, code, colour, level. No squad, no phone numbers.
      const t = b.data && b.data.t, str = (v, n) => typeof v === 'string' && v.trim() && v.length <= n;
      if (!t || t.id !== id || !str(t.name, 80) || !str(t.short, 6) || (t.color != null && !/^#[0-9a-f]{6}$/i.test(t.color))) return out(400, { ok: false, error: 'Invalid team' });
      b.data = { t: { id: t.id, name: t.name.trim(), short: t.short.trim(), color: t.color || '#2563eb', level: String(t.level || '').slice(0, 20), state: String(t.state || '').slice(0, 60), country: String(t.country || '').slice(0, 60) } };
    }
    if (limited('shw:' + phone, 600, 36e5)) return out(429, { ok: false, error: 'Too many saves, slow down' });
    let part = null, prevPart = [];
    if (col === 'matches' && b.data) { const link = b.data.link; delete b.data.link; db.matchPart = db.matchPart || {}; prevPart = db.matchPart[id] || []; if (link && typeof link === 'object') { part = resolveParts(link); db.matchPart[id] = part; } else part = prevPart; }
    bag[id] = { id, owner: cur ? cur.owner : phone, ownerName: u.nick || u.name || '', updated: Date.now(), data: b.data };
    if (col === 'auc') { try { auctionAlerts(id, cur && cur.data && cur.data.a, b.data && b.data.a); } catch { /* alerts never block a save */ } }
    if (col === 'matches') { try { matchAlerts(id, cur && cur.data && cur.data.m, b.data && b.data.m, b.data && b.data.teams, bag[id].owner, part || []);
      const mm = b.data && b.data.m, tn = x => String(((b.data.teams || {})[x] || {}).name || 'Team').slice(0, 40);
      if (mm && mm.status !== 'done') for (const ph of (part || [])) if (ph !== bag[id].owner && !prevPart.includes(ph)) pushTo(ph, { title: 'You are in a match', body: tn(mm.a) + ' v ' + tn(mm.b), url: '/?match=' + id }).catch(() => {}); } catch { /* alerts never block a save */ } }
    const localSaved = saveDb();
    const updated = bag[id].updated;
    sseSend({ col, id, updated });
    if (col === 'matches' && (localSaved || neonOk)) await queueScoreline(id,'shared',bag[id].data,db.wbb?.[id]);
    return out(200, { ok: true, updated });
  }
  if (path.startsWith('/api/teamreq/')) {   // join requests: a signed-in person asks to join a published team; only the team owner (or an admin) reads and answers them
    const [, , , tid, rid] = path.split('/');
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in first' });
    if (!tid || !/^[\w-]{3,40}$/.test(tid)) return out(400, { ok: false, error: 'Bad team' });
    const tm = db.shared.teams && db.shared.teams[tid];
    if (!tm) return out(404, { ok: false, error: 'This team is not published yet' });
    const bag = (db.teamreq = db.teamreq || {}), list = (bag[tid] = bag[tid] || []), isOwn = tm.owner === phone || u.role === 'admin';
    if (req.method === 'GET') return out(200, isOwn ? { ok: true, owner: true, items: list.map(r => ({ id: r.id, name: r.name, phone: r.phone, msg: r.msg, at: r.at, status: r.status })) } : { ok: true, owner: false, mine: list.filter(r => r.by === phone).map(r => ({ id: r.id, status: r.status, at: r.at })) });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 4000) return out(413, { ok: false, error: 'Too large' }); }
    let b; try { b = raw ? JSON.parse(raw) : {}; } catch { return out(400, { ok: false, error: 'Bad body' }); }
    if (limited('treq:' + phone, 30, 36e5)) return out(429, { ok: false, error: 'Too many requests, slow down' });
    if (req.method === 'POST' && !rid) {
      if (list.some(r => r.by === phone && r.status === 'pending')) return out(409, { ok: false, error: 'You already sent a request to this team' });
      const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n), name = str(b.name || u.nick || u.name, 60);
      if (!name) return out(400, { ok: false, error: 'Name is required' });
      const r = { id: crypto.randomBytes(6).toString('hex'), by: phone, name, phone: str(b.phone, 20), msg: str(b.msg, 140), at: Date.now(), status: 'pending' };
      list.push(r); if (list.length > 300) list.shift(); saveDb(); return out(200, { ok: true, id: r.id });
    }
    if (req.method === 'PUT' && rid) {
      if (!isOwn) return out(403, { ok: false, error: 'Only the team owner can answer requests' });
      const r = list.find(x => x.id === rid); if (!r) return out(404, { ok: false, error: 'Request not found' });
      if (!['accepted', 'declined'].includes(b.status)) return out(400, { ok: false, error: 'Bad status' });
      r.status = b.status; r.answered = Date.now(); saveDb(); return out(200, { ok: true });
    }
    return out(405, { ok: false, error: 'Method not allowed' });
  }
  if (path === '/api/face' && req.method === 'GET') {   // player photos supplied by the data provider: downloaded once, kept on disk, served from here (provider hosts only)
    const ip0 = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (limited('face:' + ip0, 240, 6e4)) return out(429, { ok: false, error: 'Too many requests' });
    let u; try { u = new URL(new URL(req.url, 'http://x').searchParams.get('u') || ''); } catch { return out(400, { ok: false, error: 'Bad address' }); }
    const hostOk = new RegExp(E.FACE_HOSTS || '(^|\\.)(cricapi\\.com|cricketdata\\.org|sportmonks\\.com)$', 'i');
    if (!/^https?:$/.test(u.protocol) || !hostOk.test(u.hostname) || (u.protocol !== 'https:' && !E.FACE_HOSTS) || /placeholder|default|icon-?player|no.?[-_]?image|icon512|icon192|silhouette|blank/i.test(u.href)) return out(404, { ok: false, error: 'Not a provider photo' });
    const dir = path_.join(path_.dirname(DATA_FILE), 'faces'), key = crypto.createHash('sha1').update(u.href).digest('hex'), fp = path_.join(dir, key);
    const send = (buf, ct) => { res.writeHead(200, { 'content-type': ct, 'cache-control': 'public, max-age=2592000', 'access-control-allow-origin': '*' }); res.end(buf); };
    try { const ct = fs.readFileSync(fp + '.ct', 'utf8'); return send(fs.readFileSync(fp), ct); } catch { /* not cached yet */ }
    try {
      const r = await fetch(u.href, { signal: AbortSignal.timeout(8000), redirect: 'error' });
      const ct = String(r.headers.get('content-type') || '').split(';')[0].trim();
      if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(ct)) return out(404, { ok: false, error: 'No photo' });
      const buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 500 || buf.length > 2e6) return out(404, { ok: false, error: 'No photo' });
      try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(fp, buf); fs.writeFileSync(fp + '.ct', ct); } catch { /* serve anyway */ }
      return send(buf, ct);
    } catch { return out(404, { ok: false, error: 'No photo' }); }
  }
  if (path.startsWith('/api/wbb/')) {   // ball by ball for a world match, entered live by SH scorers (admin or scorer accounts); anyone can read
    const mid = decodeURIComponent(path.split('/')[3] || '');
    if (!/^[\w-]{3,60}$/.test(mid)) return out(400, { ok: false, error: 'Bad match' });
    const bag = (db.wbb = db.wbb || {}), list = (bag[mid] = bag[mid] || []);
    if (req.method === 'GET') { if (!list.length) delete bag[mid]; return out(200, { ok: true, balls: list, n: list.length }); }
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in first' });
    promote(u, phone);
    if (!['admin', 'scorer'].includes(u.role)) return out(403, { ok: false, error: 'Only an Admin or Scorer account can score a world match' });
    if (limited('wbb:' + phone, 600, 36e5)) return out(429, { ok: false, error: 'Too many balls, slow down' });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 4000) return out(413, { ok: false, error: 'Too large' }); }
    let b; try { b = raw ? JSON.parse(raw) : {}; } catch { return out(400, { ok: false, error: 'Bad body' }); }
    if (req.method === 'DELETE' || b.undo) { const last = list[list.length - 1]; if (!last) return out(404, { ok: false, error: 'No ball to undo' }); list.pop();
      const localSaved=saveDb(), result={ok:true,balls:list.slice(),n:list.length};
      if(localSaved||neonOk)await queueScoreline(mid,'wbb',db.shared.matches?.[mid]?.data,list);
      return out(200,result); }
    const x = (b.ball && typeof b.ball === 'object') ? b.ball : b, str = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').trim().slice(0, n);
    const runs = Math.round(+x.runs), bat = Math.round(+(x.bat ?? x.runs)), over = Math.round(+x.over), ball = Math.round(+x.ball), kind = ['legal', 'wd', 'nb'].includes(x.kind) ? x.kind : 'legal';
    if (!isFinite(runs) || runs < 0 || runs > 12 || !isFinite(bat) || bat < 0 || bat > 7 || !isFinite(over) || over < 0 || over > 999 || !isFinite(ball) || ball < 1 || ball > 6) return out(400, { ok: false, error: 'Bad ball' });
    if (list.length >= 4000) return out(409, { ok: false, error: 'Too many balls for one match' });
    const rec = { n: list.length + 1, inning: str(x.inning, 80), over, ball, runs, bat, kind, wicket: !!x.wicket, out: str(x.out, 60), batsman: str(x.batsman, 60), ns: str(x.ns, 60), ex: ['b', 'lb'].includes(x.ex) ? x.ex : '', bowler: str(x.bowler, 60), at: Date.now(), by: u.name || phone.slice(-4) };
    if (x.ang && isFinite(+x.ang.a) && isFinite(+x.ang.d) && Math.abs(+x.ang.a) <= 7 && +x.ang.d >= 0 && +x.ang.d <= 1.1) rec.ang = { a: +(+x.ang.a).toFixed(3), d: +(+x.ang.d).toFixed(2) };
    if (['Drive','Cut','Pull','Sweep','Flick','Defence','Glance','Hook','Upper cut','Other'].includes(x.shot)) rec.shot = x.shot;
    list.push(rec);
    const localSaved=saveDb(), result={ok:true,balls:list.slice(),n:list.length};
    if(localSaved||neonOk)await queueScoreline(mid,'wbb',db.shared.matches?.[mid]?.data,list);
    return out(200,result);
  }
  if (path.startsWith('/api/offers/')) {   // marketplace offers: a signed-in buyer offers on a published listing; only the seller (or an admin) reads all and answers
    const [, , , lid, oid] = path.split('/');
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in first' });
    if (!lid || !/^[\w-]{3,60}$/.test(lid)) return out(400, { ok: false, error: 'Bad listing' });
    const li = db.shared.market && db.shared.market[lid];
    if (!li) return out(404, { ok: false, error: 'This listing is not published yet' });
    const bag = (db.offers = db.offers || {}), list = (bag[lid] = bag[lid] || []), isOwn = li.owner === phone || u.role === 'admin';
    const view = (r, full) => ({ id: r.id, amt: r.amt, msg: r.msg, at: r.at, status: r.status, counter: r.counter, answered: r.answered, ...(full ? { by: r.name, phone: r.phone } : {}) });
    if (req.method === 'GET') return out(200, isOwn ? { ok: true, owner: true, items: list.map(r => view(r, true)) } : { ok: true, owner: false, mine: list.filter(r => r.by === phone).map(r => view(r, false)) });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 4000) return out(413, { ok: false, error: 'Too large' }); }
    let b; try { b = raw ? JSON.parse(raw) : {}; } catch { return out(400, { ok: false, error: 'Bad body' }); }
    if (limited('offer:' + phone, 40, 36e5)) return out(429, { ok: false, error: 'Too many requests, slow down' });
    const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n), num = v => String(v == null ? '' : v).replace(/[^\d.]/g, '').slice(0, 10);
    if (req.method === 'POST' && !oid) {
      if (li.owner === phone) return out(400, { ok: false, error: 'You cannot offer on your own listing' });
      if (list.filter(r => r.by === phone && r.status === 'pending').length >= 3) return out(409, { ok: false, error: 'You already have pending offers on this item' });
      const amt = num(b.amt); if (!amt || !(+amt > 0)) return out(400, { ok: false, error: 'Enter an amount' });
      const r = { id: crypto.randomBytes(6).toString('hex'), by: phone, name: str(b.name || u.nick || u.name, 60), phone: str(b.phone, 20), amt, msg: str(b.msg, 200), at: Date.now(), status: 'pending' };
      list.push(r); if (list.length > 200) list.shift(); saveDb(); return out(200, { ok: true, id: r.id });
    }
    if (req.method === 'PUT' && oid) {
      if (!isOwn) return out(403, { ok: false, error: 'Only the seller can answer offers' });
      const r = list.find(x => x.id === oid); if (!r) return out(404, { ok: false, error: 'Offer not found' });
      if (!['accepted', 'declined', 'countered'].includes(b.status)) return out(400, { ok: false, error: 'Bad status' });
      if (b.status === 'countered') { const c = num(b.counter); if (!c) return out(400, { ok: false, error: 'Enter your price' }); r.counter = c; }
      r.status = b.status; r.answered = Date.now(); saveDb(); return out(200, { ok: true });
    }
    return out(405, { ok: false, error: 'Method not allowed' });
  }
  if (path.startsWith('/api/aucroom/')) {   // live bid room: owners bid with a team code; the server orders bids and checks amount, purse and eligibility; the organiser's app mirrors them
    const [, , , aid, act] = path.split('/');
    if (!aid || !/^[\w-]{3,40}$/.test(aid)) return out(400, { ok: false, error: 'Bad auction' });
    const au = db.shared.auc && db.shared.auc[aid];
    if (!au) return out(404, { ok: false, error: 'This auction is not published yet' });
    const bag = (db.aucroom = db.aucroom || {}), room = bag[aid] = bag[aid] || { ver: 0, codes: {}, teams: [], cur: null, ladder: [], idx: 0, bid: null, bidTeam: null, open: false, log: [], updated: Date.now() };
    const pub = (full) => ({ now: Date.now(), last: room.last || null, ver: room.ver, open: room.open, cur: room.cur && (full ? room.cur : { ...room.cur, photo: '' }), bid: room.bid, bidTeam: room.bidTeam, next: room.ladder[room.idx] == null ? null : room.ladder[room.idx], teams: room.teams.map(t => ({ id: t.id, name: t.name, short: t.short, purse: t.purse, max: t.max, ok: t.ok, left: t.left })), log: room.log.slice(-8), updated: room.updated });
    if (req.method === 'GET') return out(200, { ok: true, room: pub(new URL(req.url, 'http://x').searchParams.get('full') === '1') });
    if (req.method !== 'POST') return out(405, { ok: false, error: 'Method not allowed' });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 60000) return out(413, { ok: false, error: 'Too large' }); }
    let b; try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); }
    if (act === 'bid') {
      const tm = room.teams.find(t => t.id === String(b.team || ''));
      if (!room.open || !room.cur) return out(409, { ok: false, error: 'No player is on the block right now', room: pub() });
      if (!tm || !room.codes[tm.id] || String(b.code || '').trim().toUpperCase() !== room.codes[tm.id]) return out(403, { ok: false, error: 'Wrong team code' });
      if (limited('bid:' + aid + ':' + tm.id, 40, 6e4)) return out(429, { ok: false, error: 'Too fast, wait a moment' });
      if (b.ver != null && +b.ver !== room.ver) return out(409, { ok: false, error: 'The bid moved, check the new amount', room: pub() });
      if (room.bidTeam === tm.id) return out(409, { ok: false, error: 'You already lead this bid', room: pub() });
      const amt = room.ladder[room.idx];
      if (amt == null) return out(409, { ok: false, error: 'Bidding limit reached', room: pub() });
      if (tm.ok === false) return out(409, { ok: false, error: tm.why || 'Your team cannot bid on this player', room: pub() });
      if (!(tm.max >= amt)) return out(409, { ok: false, error: 'Not enough purse for this bid', room: pub() });
      room.bid = amt; room.bidTeam = tm.id; room.idx++; room.ver++; room.updated = Date.now(); room.pending = (room.pending || []).concat([{ pid: room.cur.id, team: tm.id, amt, at: room.updated }]).slice(-50);
      room.log.push({ t: tm.short, a: amt, at: room.updated }); room.log = room.log.slice(-30); saveDb();
      return out(200, { ok: true, room: pub() });
    }
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in first' });
    if (au.owner !== phone && u.role !== 'admin') return out(403, { ok: false, error: 'Only the auction organiser can run the bid room' });
    if (act === 'codes') {   // organiser reads the team codes to hand them to owners
      for (const t of room.teams) if (!room.codes[t.id]) room.codes[t.id] = crypto.randomBytes(3).toString('hex').toUpperCase();
      if (b.reset) { for (const t of room.teams) room.codes[t.id] = crypto.randomBytes(3).toString('hex').toUpperCase(); }
      saveDb(); return out(200, { ok: true, codes: room.codes, room: pub() });
    }
    if (act === 'sync') {   // organiser pushes the state of the block; a bid placed by an owner meanwhile wins unless the organiser has seen it
      const num = v => Number.isFinite(v) && v >= 0 && v < 1e12;
      if (!Array.isArray(b.teams) || b.teams.length > 40 || b.teams.some(t => typeof t.id !== 'string' || t.id.length > 40 || !num(t.purse) || !num(t.max))) return out(400, { ok: false, error: 'Bad teams' });
      if (b.ladder != null && (!Array.isArray(b.ladder) || b.ladder.length > 80 || b.ladder.some(x => !num(x)))) return out(400, { ok: false, error: 'Bad ladder' });
      const pend = room.pending || [];
      if (b.ver != null && +b.ver !== room.ver && pend.length) { room.pending = []; return out(409, { ok: false, error: 'Owner bids arrived', pending: pend, room: pub() }); }
      room.teams = b.teams.map(t => ({ id: t.id, name: String(t.name || '').slice(0, 60), short: String(t.short || '').slice(0, 8), purse: t.purse, max: t.max, ok: t.ok !== false, why: String(t.why || '').slice(0, 80), left: Math.max(0, Math.min(99, +t.left || 0)) }));
      for (const t of room.teams) if (!room.codes[t.id]) room.codes[t.id] = crypto.randomBytes(3).toString('hex').toUpperCase();
      const c = b.cur && typeof b.cur === 'object' ? { id: String(b.cur.id || '').slice(0, 40), name: String(b.cur.name || '').slice(0, 60), role: String(b.cur.role || '').slice(0, 30), base: num(b.cur.base) ? b.cur.base : 0, lot: num(b.cur.lot) ? b.cur.lot : 0, total: num(b.cur.total) ? b.cur.total : 0, photo: typeof b.cur.photo === 'string' && b.cur.photo.length < 40000 && /^data:image\/(jpeg|png|webp);base64,/.test(b.cur.photo) ? b.cur.photo : '' } : null;
      room.cur = c; room.open = !!b.open && !!c; room.bid = num(b.bid) ? b.bid : null; room.bidTeam = b.bidTeam ? String(b.bidTeam).slice(0, 40) : null; room.ladder = Array.isArray(b.ladder) ? b.ladder : []; room.idx = 0; room.pending = [];
      const L = b.last && typeof b.last === 'object' ? b.last : null;   // result of the last player: SOLD or UNSOLD, stamped with server time so streams show it for a few seconds
      if (L && L.key && (!room.last || room.last.key !== String(L.key).slice(0, 60))) room.last = { key: String(L.key).slice(0, 60), st: L.st === 'sold' ? 'sold' : 'unsold', name: String(L.name || '').slice(0, 60), role: String(L.role || '').slice(0, 30), team: String(L.team || '').slice(0, 60), short: String(L.short || '').slice(0, 8), price: num(L.price) ? L.price : null, at: Date.now() };
      room.ver++; room.updated = Date.now(); if (!c) room.log = room.log; saveDb();
      return out(200, { ok: true, ver: room.ver, codes: room.codes });
    }
    if (act === 'pending') { const p = room.pending || []; room.pending = []; return out(200, { ok: true, pending: p, ver: room.ver }); }
    return out(404, { ok: false, error: 'Unknown action' });
  }
  if (path.startsWith('/api/aucreg/')) {   // auction player registrations: players submit, organiser reviews (server decides status)
    const [, , , aid, rid] = path.split('/');
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in first' });
    if (!aid || !/^[\w-]{3,40}$/.test(aid)) return out(400, { ok: false, error: 'Bad auction' });
    const au = db.shared && db.shared.auc && db.shared.auc[aid];
    if (!au) return out(404, { ok: false, error: 'This auction is not published yet' });
    const cfg = au.data && au.data.a && au.data.a.reg;
    const bag = (db.aucreg = db.aucreg || {}), regs = (bag[aid] = bag[aid] || {});
    const isOrg = au.owner === phone || u.role === 'admin';
    if (!u.shid) { let id; do { id = 'SH-' + crypto.randomBytes(5).toString('hex').slice(0, 8).toUpperCase(); } while (Object.values(db.users).some(x => x.shid === id)); u.shid = id; }
    const socClean = s => { const o = {}; s = s && typeof s === 'object' ? s : {}; for (const k of ['ig', 'fb', 'x', 'yt', 'web']) { const v = String(s[k] == null ? '' : s[k]).trim().slice(0, 120); if (/^https:\/\/[^\s<>"']+$/i.test(v) || /^@?[\w.]{1,40}$/.test(v)) o[k] = v; } return o; };
    const view = r => ({ id: r.id, pid: r.pid, status: r.status, form: r.form, cat: r.cat, base: r.base, max: r.max, fee: r.fee, paid: r.paid, note: r.note, created: r.created, updated: r.updated, audit: r.audit });
    const feeCh = cfg && cfg.feeCharge && (db.shared.pay || {})[String(cfg.feeCharge)];   // fee collected by UPI: a payment the organiser confirmed marks the registration paid
    if (feeCh && feeCh.owner === au.owner) { let ch = false; for (const r of Object.values(regs)) { if (r.paid || !(feeCh.subs || []).some(x => x.by === r.owner && x.status === 'confirmed')) continue; r.paid = true; if (r.status === 'PAYMENT_PENDING') r.status = 'SUBMITTED'; r.audit.push({ t: Date.now(), by: 'organiser', a: 'fee confirmed by UPI' }); ch = true; } if (ch) saveDb(); }
    const mine = Object.values(regs).find(r => r.owner === phone);
    if (req.method === 'GET') {
      if (isOrg && !rid) return out(200, { ok: true, org: true, regs: Object.values(regs).map(view) });
      return out(200, { ok: true, org: false, reg: mine ? view(mine) : null });
    }
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 300000) return out(413, { ok: false, error: 'Photo or form too large' }); }
    let b; try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); }
    if (limited('areg:' + phone, 120, 36e5)) return out(429, { ok: false, error: 'Too many requests, slow down' });
    const now = Date.now();
    if (req.method === 'POST' && !rid) {   // player submits or re-submits own registration
      if (!cfg || !cfg.open) return out(400, { ok: false, error: 'Registration is not open for this auction' });
      const today = new Date().toISOString().slice(0, 10);
      if (cfg.from && today < cfg.from) return out(400, { ok: false, error: 'Registration opens on ' + cfg.from });
      if (cfg.to && today > cfg.to) return out(400, { ok: false, error: 'Registration closed on ' + cfg.to });
      const f = b.form || {}, str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
      const form = { name: str(f.name, 60), dob: str(f.dob, 10), city: str(f.city, 60), role: str(f.role, 30), bat: str(f.bat, 30), bowl: str(f.bowl, 40), team: str(f.team, 60), link: str(f.link, 300), avail: str(f.avail, 120), prefCat: str(f.prefCat, 30), photo: str(f.photo, 200000), decl: !!f.decl, srcKind: str(f.srcKind, 30), srcNote: str(f.srcNote, 200), social: socClean(f.social), fgn: !!f.fgn };
      if (!form.name) return out(400, { ok: false, error: 'Display name is required' });
      if (!/^data:image\/(png|jpe?g|webp);base64,/.test(form.photo)) return out(400, { ok: false, error: 'A player photo is required for this auction' });
      if (!form.decl) return out(400, { ok: false, error: 'Please accept the declaration' });
      if (form.dob && !/^\d{4}-\d{2}-\d{2}$/.test(form.dob)) return out(400, { ok: false, error: 'Date of birth looks wrong' });
      const fee = +cfg.fee || 0;
      if (mine) {
        if (!['CHANGES_REQUIRED', 'PAYMENT_PENDING'].includes(mine.status)) return out(409, { ok: false, error: 'You already registered (' + mine.status.replace(/_/g, ' ') + '). Edits are allowed only when changes are requested.' });
        mine.form = form; mine.updated = now; if (mine.status === 'CHANGES_REQUIRED') mine.status = (fee && !mine.paid) ? 'PAYMENT_PENDING' : 'SUBMITTED'; mine.audit.push({ t: now, by: 'player', a: 'resubmitted' });
      } else {
        const id = 'RG-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        regs[id] = { id, owner: phone, pid: u.shid, form, fee, paid: fee === 0, status: fee ? 'PAYMENT_PENDING' : 'SUBMITTED', created: now, updated: now, audit: [{ t: now, by: 'player', a: 'submitted' }] };
      }
      saveDb(); if (!mine) pushTo(au.owner, { title: 'New registration', body: (form.name || 'A player') + ' registered for ' + String((au.data.a && au.data.a.name) || 'your auction').slice(0, 60), url: '/?reg=' + aid }).catch(() => {});
      return out(200, { ok: true, reg: view(mine || Object.values(regs).find(r => r.owner === phone)) });
    }
    if (req.method === 'PUT' && rid) {   // organiser decision
      if (!isOrg) return out(403, { ok: false, error: 'Only the auction organiser can review registrations' });
      const r = regs[rid]; if (!r) return out(404, { ok: false, error: 'Registration not found' });
      const act = String(b.action || ''), note = String(b.note || '').slice(0, 300);
      if (act === 'paid') { r.paid = true; if (r.status === 'PAYMENT_PENDING') r.status = 'SUBMITTED'; r.audit.push({ t: now, by: 'organiser', a: 'payment recorded by organiser' }); }
      else if (act === 'review') { if (r.status === 'SUBMITTED') r.status = 'UNDER_REVIEW'; r.audit.push({ t: now, by: 'organiser', a: 'under review' }); }
      else if (act === 'approve') {
        if (!r.paid) return out(400, { ok: false, error: 'Fee is not recorded as paid yet' });
        const cat = String(b.cat || '').slice(0, 30), base = +b.base, max = b.max === '' || b.max == null ? null : +b.max;
        if (!cat || !(base > 0)) return out(400, { ok: false, error: 'Choose a category and a base price first' });
        if (max != null && !(max >= base)) return out(400, { ok: false, error: 'Maximum must not be below the base price' });
        r.status = 'APPROVED'; r.cat = cat; r.base = base; r.max = max; r.note = note; r.audit.push({ t: now, by: 'organiser', a: 'approved: ' + cat + ' base ' + base });
      } else if (act === 'changes' || act === 'reject') {
        if (!note) return out(400, { ok: false, error: 'Add a short reason for the player' });
        r.status = act === 'changes' ? 'CHANGES_REQUIRED' : 'REJECTED'; r.note = note; r.audit.push({ t: now, by: 'organiser', a: r.status.toLowerCase().replace(/_/g, ' ') + ': ' + note });
      } else return out(400, { ok: false, error: 'Unknown action' });
      r.updated = now; saveDb();
      if (['approve', 'changes', 'reject'].includes(act)) pushTo(r.owner, { title: act === 'approve' ? 'Registration approved' : act === 'changes' ? 'Changes needed on your registration' : 'Registration not accepted', body: String((au.data.a && au.data.a.name) || 'Auction').slice(0, 60) + (note ? ': ' + note : ''), url: '/?reg=' + aid }).catch(() => {});
      return out(200, { ok: true, reg: view(r) });
    }
    return out(405, { ok: false, error: 'Method not allowed' });
  }
  if (path === '/api/cases' || path.startsWith('/api/cases/')) {   // support / dispute cases: user files, admin decides, everything audited
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (!u) return out(401, { ok: false, error: 'Please sign in first' });
    const cs = (db.cases = db.cases || {}), TYPES = ['identity', 'duplicate', 'career', 'score', 'ranking', 'payment', 'order'];
    const view = c => ({ id: c.id, type: c.type, ref: c.ref, text: c.text, evidence: c.evidence, status: c.status, decision: c.decision, role: c.role, created: c.created, updated: c.updated, audit: c.audit, by: c.byName });
    const rid = path.split('/')[3];
    if (req.method === 'GET') return out(200, { ok: true, admin: u.role === 'admin', cases: Object.values(cs).filter(c => u.role === 'admin' || c.owner === phone).sort((a, b) => b.created - a.created).slice(0, 200).map(view) });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20000) return out(413, { ok: false, error: 'Too large' }); }
    let b; try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); }
    if (limited('case:' + phone, 60, 36e5)) return out(429, { ok: false, error: 'Too many requests, slow down' });
    const now = Date.now(), str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
    if (req.method === 'POST' && !rid) {
      const type = str(b.type, 20), text = str(b.text, 1500);
      if (!TYPES.includes(type)) return out(400, { ok: false, error: 'Choose what the problem is about' });
      if (text.length < 10) return out(400, { ok: false, error: 'Describe the problem in a few words (at least 10 characters)' });
      const id = 'CS-' + crypto.randomBytes(4).toString('hex').toUpperCase();
      cs[id] = { id, owner: phone, byName: u.nick || u.name || '', type, ref: str(b.ref, 200), text, evidence: str(b.evidence, 500), status: 'OPEN', role: type === 'payment' || type === 'order' ? 'admin (finance)' : 'admin', created: now, updated: now, audit: [{ t: now, by: u.nick || 'user', a: 'filed' }] };
      saveDb(); return out(200, { ok: true, case: view(cs[id]) });
    }
    if (req.method === 'PUT' && rid) {
      if (u.role !== 'admin') return out(403, { ok: false, error: 'Only an admin can decide cases' });
      const c = cs[rid]; if (!c) return out(404, { ok: false, error: 'Case not found' });
      const st = str(b.status, 20), dec = str(b.decision, 600);
      if (!['IN_REVIEW', 'RESOLVED', 'REJECTED'].includes(st)) return out(400, { ok: false, error: 'Bad status' });
      if (st !== 'IN_REVIEW' && !dec) return out(400, { ok: false, error: 'Write the decision and reason' });
      c.status = st; if (dec) c.decision = dec; c.updated = now; c.audit.push({ t: now, by: u.nick || 'admin', a: st.toLowerCase().replace('_', ' ') + (dec ? ': ' + dec : '') });
      saveDb(); return out(200, { ok: true, case: view(c) });
    }
    return out(405, { ok: false, error: 'Method not allowed' });
  }
  if (path === '/api/prefs' || path === '/api/catalogue') {   // account preferences (country, sports, primary sport) and the admin-managed sports catalogue
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), phone = readSession(tok), u = phone && db.users[phone];
    if (path === '/api/catalogue') {
      if (req.method === 'GET') return out(200, { ok: true, cfg: db.catalogue || null });
      if (req.method !== 'PUT') return out(405, { ok: false, error: 'Method not allowed' });
      if (!u) return out(401, { ok: false, error: 'Please sign in again' });
      if (u.role !== 'admin') return out(403, { ok: false, error: 'Only an admin can change the sports catalogue' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 600000) return out(413, { ok: false, error: 'Too large' }); }
      let b; try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); }
      const cfg = b.cfg;
      if (!cfg || !Array.isArray(cfg.cat) || cfg.cat.length > 3000 || typeof cfg.cdef !== 'object') return out(400, { ok: false, error: 'Bad catalogue' });
      if (limited('cat:' + phone, 120, 36e5)) return out(429, { ok: false, error: 'Too many saves, slow down' });
      db.catalogue = { updated: Date.now(), by: u.nick || u.name || phone, cat: cfg.cat, cdef: cfg.cdef };
      saveDb(); return out(200, { ok: true, updated: db.catalogue.updated });
    }
    if (!u) return out(401, { ok: false, error: 'Please sign in again' });
    if (!u.shid) { let id; do { id = 'SH-' + crypto.randomBytes(5).toString('hex').slice(0, 8).toUpperCase(); } while (Object.values(db.users).some(x => x.shid === id)); u.shid = id; saveDb(); }
    if (req.method === 'GET') return out(200, { ok: true, prefs: u.prefs || null, shid: u.shid });
    if (req.method !== 'PUT') return out(405, { ok: false, error: 'Method not allowed' });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20000) return out(413, { ok: false, error: 'Too large' }); }
    let b; try { b = JSON.parse(raw); } catch { return out(400, { ok: false, error: 'Bad body' }); }
    const q = b.prefs || {}, id = /^[\w-]{1,40}$/;
    if (!Array.isArray(q.sports) || q.sports.length > 100 || !q.sports.every(x => typeof x === 'string' && id.test(x))) return out(400, { ok: false, error: 'Bad sports list' });
    if (q.primary && !(typeof q.primary === 'string' && id.test(q.primary))) return out(400, { ok: false, error: 'Bad primary sport' });
    if (q.country && !/^[A-Z]{2}$/.test(q.country)) return out(400, { ok: false, error: 'Bad country' });
    if (limited('prf:' + phone, 300, 36e5)) return out(429, { ok: false, error: 'Too many saves, slow down' });
    u.prefs = { country: q.country || '', sports: q.sports, primary: q.primary || 'cricket', lang: String(q.lang || 'en').slice(0, 8), updated: Date.now() };
    saveDb(); return out(200, { ok: true, updated: u.prefs.updated, shid: u.shid });
  }
  const pth = path === '/otp/verify-link' ? '/api/otp/link' : (/^\/(otp|live|cric|streams|mo|wa|news|auth|paper|history|freephoto)/.test(path) || /^\/(geo|viewers|view)$/.test(path) ? '/api' + path : path);
  const h = routes[req.method + ' ' + pth];
  if (!h) return out(404, { ok: false, error: 'Not found' });
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > (pth === '/api/studio/sheet' ? 9000000 : pth === '/api/studio/portrait' ? 5000000 : pth === '/api/studio/set-dp' ? 400000 : pth === '/api/paper' ? 300000 : pth === '/api/admin/home-config' ? 400000 : pth === '/api/grounds/photo' ? 330000 : pth === '/api/faces' ? 130000 : pth === '/api/my-avatar' ? 300000 : pth === '/api/my-avatar/dp' ? 200000 : pth === '/api/avatar-face' ? 200000 : pth === '/api/motions' ? 1500000 : pth === '/api/avatars/save' || pth === '/api/avatars/push' ? 420000 : pth === '/api/avatars/queue' ? 60000 : pth === '/api/avatars/generate' ? 130000 : pth === '/api/editorial' ? 120000 : 20000)) return out(413, { ok: false, error: 'Too large' }); }
  let body = {};
  try { body = raw ? (raw.trim().startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw))) : {}; } catch { return out(400, { ok: false, error: 'Bad body' }); }
  if (req.method === 'GET') body = { ...Object.fromEntries(new URL(req.url, 'http://x').searchParams), ...body };
  else for (const [k, v] of new URL(req.url, 'http://x').searchParams) if (body[k] == null) body[k] = v;
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  try { const [code, obj] = await h(req, body, ip); out(code, obj); }
  catch (e) { console.error(e); out(500, { ok: false, error: 'Server error' }); }
}).listen(PORT, () => console.log(`Scoring Heroes API on :${PORT}  (SMS: ${SMS_PROVIDER}, live feed: ${SM ? 'sportmonks' : CRIC_KEY ? 'cricketdata' : 'off'})`));


