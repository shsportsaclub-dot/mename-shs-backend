// YouTube match planner: as soon as the provider schedule shows a match, its YouTube live is listed on the channel
// (title, description with hashtags, search tags, Sports category, own thumbnail) and scheduled for the match start.
// The streamer (tools/yt-autolive) only takes the planned live (GET /api/yt/slot) and pushes the picture at match time;
// YouTube then starts the live by itself (auto start) and ends it after the result (auto stop).
//
// Lives are only listed while a streamer is running (it checks in through /api/yt/token), so the channel never shows
// "upcoming" lives that nobody will stream. YT_PLAN_ALWAYS=1 lists them anyway.
// Budget: YouTube gives 10,000 API units a day (new day at midnight Pacific time); one planned live costs about 250.
// Every call's units are counted. Main-market matches (Big Bash, ILT20, SA20, IPL, India, big-nation internationals...)
// always come first, and YT_MAIN_RESERVE_UNITS (default 3000, about 12 lives) is kept for them: small matches never use
// it, so a main match never misses its live because small matches used up the day. YT_PLAN_DAILY (default 24 a day)
// caps lives for small matches only. YT_PLAN_AHEAD_H (list main matches starting within this many hours, default 24),
// YT_DAILY_UNITS (default 10000), YT_PRIVACY public|unlisted|private.
// Cleanup: a live the app listed that never went on air is deleted YT_UNAIRED_GRACE_MIN (default 60, at least 15) minutes after
// its planned start, or as soon as it is a duplicate or its match is over. Lives that aired or have a recording are never deleted.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawRank, isMain, isTestLike } from './stream-rank.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONTS = ['Anton_400Regular.ttf', 'Inter_800ExtraBold.ttf'].map(f => path.join(HERE, 'assets/fonts', f));
// Telugu / Hindi labels as ready-shaped outlines (Noto Sans, shaped with HarfBuzz), so the letters are always right
let LABELS = {}; try { LABELS = JSON.parse(fs.readFileSync(path.join(HERE, 'assets/fonts/labels.json'), 'utf8')); } catch {}
const LANG = {
  en: { name: 'English', native: 'ENGLISH COMMENTARY', code: 'en' },
  te: { name: 'Telugu', native: 'తెలుగు కామెంటరీ', code: 'te' },
  hi: { name: 'Hindi', native: 'हिंदी कमेंट्री', code: 'hi' },
};
// the one language every YouTube live is made in (one live per match, never an English / Telugu copy)
export const STREAM_LANG = 'hi';
const FMT = t => ({ t20: 'T20', t10: 'T10', odi: 'ODI', test: 'Test', t20i: 'T20I', odii: 'ODI' }[String(t || '').toLowerCase()] || String(t || 'Cricket').toUpperCase());
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gmt = m => { const s = String(m.dateTimeGMT || ''); const t = Date.parse(s + (/Z|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); return isFinite(t) ? t : 0; };
const ist = t => new Date(t + 5.5 * 36e5);
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const whenIst = t => { if (!t) return ''; const d = ist(t), h = d.getUTCHours(), mi = d.getUTCMinutes(); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} • ${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'} IST`; };
const code = t => String(t.short || t.name || '?').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 5) || '?';
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

// ---------- which YouTube live belongs to which match ----------
// Every live the app makes carries one line "SH ref: <match id> <teams@day> <language>" at the end of its description.
// From that line the app knows its own lives on YouTube even after a restart (or a lost database), so it reuses a live
// instead of listing the same match again, and it can safely delete the ones it made that never went on air.
// The "teams@day" part also catches the same match coming back from the data provider under a new id.
const normTeam = s => String(s || '').toLowerCase().replace(/\bwomen\b/g, 'w').replace(/\bmen\b/g, '').replace(/[^a-z0-9]/g, '');
export const matchFp = m => {
  const teams = (m.teams || []).map(t => normTeam(t && t.name)).filter(Boolean).sort().join('-') || normTeam(m.name) || String(m.id || '');
  const t0 = gmt(m), day = t0 ? ist(t0).toISOString().slice(0, 10) : 'nodate';
  return (teams.slice(0, 70) + '@' + day).replace(/\s/g, '');
};
export const refLine = (m, lang) => `SH ref: ${String(m.id || '').replace(/\s/g, '').slice(0, 40)} ${matchFp(m)} ${lang}`;
const REF_RE = /SH ref: (\S+) (\S+) (en|hi|te)\b/;
export const readRef = b => { const x = REF_RE.exec(String(b && b.snippet && b.snippet.description || '')); return x ? { id: x[1], fp: x[2], lang: x[3] } : null; };
// lives made by older app versions (before the ref line): recognised by the app's own description wording
export const isOldAppLive = b => {
  const d = String(b && b.snippet && b.snippet.description || '');
  return !readRef(b) && /Scoring Heroes/.test(d) && /(Live score in the app:|Follow the match in the app:|#ScoringHeroes)/.test(d);
};
// never went on air: no start time, nothing recorded, still only "created" or "ready"
export const neverAired = b => {
  const s = (b && b.status) || {}, sn = (b && b.snippet) || {};
  return /^(created|ready)$/.test(String(s.lifeCycleStatus || '')) && !sn.actualStartTime && !sn.actualEndTime && (!s.recordingStatus || s.recordingStatus === 'notRecording');
};
export function createYtPlanner({ db, save, env = process.env, accessToken, liveMatches, background, art = async () => null, base, streamerAlive, fetchImpl = (...a) => fetch(...a), now = () => Date.now() }) {
  const PRIV = ['public', 'unlisted', 'private'].includes(env.YT_PRIVACY) ? env.YT_PRIVACY : 'public';
  const DAILY = Math.max(1, +env.YT_PLAN_DAILY || 24), AHEAD = Math.max(1, +env.YT_PLAN_AHEAD_H || 24) * 36e5;
  // a live the app listed that has not gone on air this many minutes after its planned start is deleted from YouTube
  // (default 60: a toss is 30 minutes before the start and a late streamer still makes it; a match delayed longer gets a fresh live
  // the moment it really starts). YT_UNAIRED_GRACE_MIN changes it (15 or more).
  const GRACE = Math.max(15, +env.YT_UNAIRED_GRACE_MIN || 60) * 60e3;
  const st = { last: null, lastError: '', made: 0, running: false, deleted: 0, lastClean: null, old: [], ours: [] };
  const P = () => { const d = db(); d.ytPlan = d.ytPlan || { items: {}, day: '', used: 0 }; return d.ytPlan; };
  const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  // ---- YouTube daily quota (units), counted per Pacific-time day like YouTube does ----
  const LIMIT = Math.max(1000, +env.YT_DAILY_UNITS || 10000), RESERVE = Math.max(0, Math.min(LIMIT - 500, env.YT_MAIN_RESERVE_UNITS == null || env.YT_MAIN_RESERVE_UNITS === '' ? 3000 : +env.YT_MAIN_RESERVE_UNITS || 0));
  const CREATE_UNITS = 260;   // liveStreams.insert + liveBroadcasts.insert + bind + videos.update + thumbnails.set, plus a little
  const ptDay = (t = now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const Q = () => { const p = P(), d = ptDay(); if (p.qDay !== d) { p.qDay = d; p.units = 0; p.qBlocked = false; } return p; };
  const unitsOf = (method, url) => method === 'GET' ? 1 : 50;
  const quotaOk = (need, main) => { const q = Q(); return !q.qBlocked && (q.units || 0) + need <= LIMIT - (main ? 100 : RESERVE); };

  async function yt(method, url, body, raw) {
    const t = await accessToken(); if (!t) throw new Error('YouTube not connected');
    const r = await fetchImpl(url.startsWith('http') ? url : 'https://www.googleapis.com/youtube/v3/' + url, { method, headers: { authorization: 'Bearer ' + t, ...(raw ? { 'content-type': raw.type } : body ? { 'content-type': 'application/json' } : {}) }, body: raw ? raw.bytes : body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
    const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
    const q = Q(); q.units = (q.units || 0) + unitsOf(method, url);
    if (!r.ok) {
      // out of daily quota (or YouTube's per-day rate limit): stop all YouTube calls until the new Pacific day
      if (r.status === 403 && /quota|rate ?limit|exceed/i.test(JSON.stringify(j.error || ''))) { q.qBlocked = true; q.units = Math.max(q.units, LIMIT); save(); }
      throw new Error(`YouTube ${url.split('?')[0].split('/').pop()} ${r.status}: ${j.error?.message || ''}`);
    }
    return j;
  }

  // the channel's own upcoming lives, straight from YouTube (1 unit a page of 50)
  let upCache = { t: 0, list: null, full: false };
  async function upcoming(fresh) {
    if (!fresh && upCache.list && now() - upCache.t < 60e3) return upCache;
    const list = []; let tok = '', full = false;
    for (let i = 0; i < 12; i++) {
      const j = await yt('GET', `liveBroadcasts?part=id,snippet,status,contentDetails&broadcastStatus=upcoming&broadcastType=all&maxResults=50${tok ? '&pageToken=' + encodeURIComponent(tok) : ''}`);
      for (const b of j.items || []) list.push(b);
      tok = j.nextPageToken || ''; if (!tok) { full = true; break; }
    }
    upCache = { t: now(), list, full }; return upCache;
  }
  async function deleteLive(b) {
    try { await yt('DELETE', `liveBroadcasts?id=${encodeURIComponent(b.id)}`); }
    catch (e) { if (!/ 404/.test(e.message)) throw e; }
    const sid = b.contentDetails && b.contentDetails.boundStreamId;
    if (sid) try { await yt('DELETE', `liveStreams?id=${encodeURIComponent(sid)}`); } catch {}   // its private stream key goes too
    if (upCache.list) upCache.list = upCache.list.filter(x => x.id !== b.id);
    st.deleted++;
  }

  // ---------- words people search for ----------
  function words(m, lang) {
    const [a, b] = m.teams || [], A = a?.name || 'Team A', B = b?.name || 'Team B', ca = code(a || {}), cb = code(b || {}), f = FMT(m.type), L = LANG[lang];
    const t0 = gmt(m), series = String(m.series || '').replace(/\b(Men|Women) s\b/g, "$1's").replace(/\s+/g, ' ').trim();
    let title = `🔴 LIVE: ${A} vs ${B} | ${f}${lang !== 'en' ? ' | ' + L.name + ' Commentary' : ''} | Live Score`;
    if (lang === 'te') title += ' తెలుగు'; if (lang === 'hi') title += ' हिंदी';
    if (title.length > 100) title = `🔴 LIVE: ${ca} vs ${cb} | ${f} | ${L.name} Commentary | Live Score`.slice(0, 100);
    const lg = (() => { const x = (series + ' ' + A + ' ' + B).toLowerCase(), F = [[/big bash|\bbbl\b|scorchers|sixers|strikers|brisbane heat|hurricanes|renegades|melbourne stars|sydney thunder/, ['#BBL', '#BigBash']], [/indian premier|\bipl\b|super kings|mumbai indians|royal challengers|knight riders|sunrisers|rajasthan royals|delhi capitals|punjab kings|lucknow|gujarat titans/, ['#IPL', '#TATAIPL']], [/pakistan super|\bpsl\b|qalandars|zalmi|gladiators|multan sultans|islamabad united|karachi kings/, ['#PSL', '#HBLPSL']], [/\bsa20\b|paarl royals|pretoria capitals|joburg super kings|mi cape town|eastern cape/, ['#SA20']], [/\bilt20\b|international league|desert vipers|gulf giants|mi emirates|sharjah warriors|dubai capitals/, ['#ILT20']], [/caribbean premier|\bcpl\b|tallawahs|amazon warriors|trinbago/, ['#CPL']], [/world cup/, ['#WorldCup', '#CricketWorldCup']], [/asia cup/, ['#AsiaCup']], [/ashes/, ['#Ashes']]]; for (const [r, t] of F) if (r.test(x)) return t; return []; })();
    const hash = [...lg, `#${ca}vs${cb}`, `#${A.replace(/[^A-Za-z0-9]/g, '')}vs${B.replace(/[^A-Za-z0-9]/g, '')}`, '#Cricket', '#LiveCricket', '#CricketLive', `#${f.replace(/[^A-Za-z0-9]/g, '')}`, lang === 'te' ? '#TeluguCommentary' : lang === 'hi' ? '#HindiCommentary' : '#CricketCommentary', '#ScoringHeroes'];
    const description = [
      `${hash.slice(0, 3).join(' ')}`,
      `${A} vs ${B} live${series ? ' – ' + series : ''} (${f}).`,
      t0 ? `Start: ${whenIst(t0)}` : '',
      m.venue ? `Venue: ${m.venue}` : '',
      '',
      `Watch ball-by-ball live score with ${L.name} commentary, 3D match animation, player stats, partnerships, win prediction and every boundary and wicket – live from Scoring Heroes.`,
      '',
      `📲 Live score in the app: ${base}`,
      `🔔 Subscribe and press the bell to get every live match.`,
      `👍 Like  🔁 Share with your friends  💬 Comment your prediction: who wins today? (live chat is for subscribers)`,
      '',
      'This is a live score broadcast with graphics and commentary (no camera footage).',
      '',
      hash.join(' '),
    ].filter((x, i, arr) => x !== '' || arr[i - 1] !== '').join('\n').slice(0, 4800) + '\n\n' + refLine(m, lang);
    const tg = [`${A} vs ${B}`, `${B} vs ${A}`, `${ca} vs ${cb}`, `${A} vs ${B} live`, `${A} vs ${B} live score`, `${ca} vs ${cb} live`, A, B, series, `${series} live`, `${f} live`, 'live cricket', 'cricket live', 'live cricket score', 'live score', 'cricket live streaming', 'today cricket match', 'cricket match today live', `${L.name} commentary`, `cricket ${L.name.toLowerCase()} commentary`, lang === 'te' ? 'telugu cricket' : lang === 'hi' ? 'hindi cricket' : 'cricket commentary', m.venue, 'ball by ball', 'Scoring Heroes'];
    const tags = []; let len = 0;
    for (const x of tg) { const v = String(x || '').replace(/[<>"]/g, '').trim().slice(0, 60); if (!v || tags.includes(v)) continue; const add = v.length + (v.includes(' ') ? 2 : 0) + 1; if (len + add > 480) break; tags.push(v); len += add; }
    return { title, description, tags };
  }

  // ---------- thumbnail 1280x720 ----------
  const flagCache = new Map();
  async function flag(url) {
    if (!url || !/^https:\/\//.test(url)) return '';
    if (flagCache.has(url)) return flagCache.get(url);
    let out = '';
    try { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); const b = Buffer.from(await r.arrayBuffer()); const ty = r.headers.get('content-type') || '';
      if (r.ok && b.length < 400000) { const mime = /svg/.test(ty) || /<svg/.test(b.slice(0, 300).toString()) ? 'image/svg+xml' : b[0] === 0x89 ? 'image/png' : b[0] === 0xff ? 'image/jpeg' : ''; if (mime) out = `data:${mime};base64,${b.toString('base64')}`; } } catch {}
    flagCache.set(url, out); if (flagCache.size > 300) flagCache.clear(); return out;
  }
  // team colours (kit) for the artwork and the name plates; unknown teams get a steady colour from their name
  const KIT = { india: ['#1565ff', 'royal blue'], australia: ['#ffc400', 'golden yellow'], england: ['#1d3f8f', 'navy blue'], pakistan: ['#0b8a3e', 'dark green'], 'south africa': ['#0a7a3c', 'green and gold'], 'new zealand': ['#111111', 'black'], 'sri lanka': ['#1a3fa8', 'blue and yellow'], bangladesh: ['#0b6e3c', 'green and red'], afghanistan: ['#1d4fd6', 'blue and red'], 'west indies': ['#7a1131', 'maroon'], ireland: ['#1f9e4a', 'green'], zimbabwe: ['#d62828', 'red'], netherlands: ['#ff7a00', 'orange'], scotland: ['#5a3d9a', 'purple'], nepal: ['#c8102e', 'crimson red'], 'united arab emirates': ['#c8102e', 'red'], usa: ['#0a3161', 'navy blue'], oman: ['#d4202c', 'red'] };
  const kit = (t, alt) => { const n = String(t?.name || '').toLowerCase().replace(/\s+(women|w|a|u19|xi)\b.*$/, '').trim(); if (KIT[n]) return KIT[n]; const h = hue(n + (alt ? 'x' : '')); return [`hsl(${h},75%,45%)`, ['red', 'orange', 'yellow', 'green', 'teal', 'sky blue', 'blue', 'purple', 'pink'][Math.floor(h / 40) % 9]]; };
  const artPrompt = (m) => { const [a, b] = m.teams || [], ka = kit(a), kb = kit(b, ka[1] === kit(b)[1]); return { prompt: `epic cinematic cricket match poster background, on the far left edge a cricket batsman in ${ka[1]} kit and helmet swinging the bat in dramatic rim light, on the far right edge a fast bowler in ${kb[1]} kit in delivery stride, split background ${ka[1]} storm sky on the left and ${kb[1]} fire glow on the right, stadium floodlights, smoke and sparks, dark empty centre, faces in shadow, no text, no letters, no logos, no watermark`, ca: ka[0], cb: kb[0] }; };
  let LOGO = ''; try { LOGO = 'data:image/png;base64,' + fs.readFileSync(path.join(HERE, 'assets/sh-logo.png')).toString('base64'); } catch {}
  function svgThumb(m, lang, bg, fa, fb) {
    const [a, b] = m.teams || [{}, {}], ca = code(a || {}), cb = code(b || {}), L = LANG[lang], f = FMT(m.type), t0 = gmt(m), art = artPrompt(m);
    const series = String(m.series || '').replace(/\b(Men|Women) s\b/g, "$1's").replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 48), sw = Math.min(900, 60 + series.length * 17.5);
    const nm = t => String(t?.name || '').toUpperCase(), na = nm(a), nb = nm(b), nfs = Math.max(30, Math.min(52, Math.round(52 * 11 / Math.max(11, na.length, nb.length))));
    const d = t0 ? ist(t0) : null, day = d ? `${['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][d.getUTCDay()]}, ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}` : 'LIVE NOW';
    const tm = d ? `${((d.getUTCHours() + 11) % 12) + 1}:${String(d.getUTCMinutes()).padStart(2, '0')} ${d.getUTCHours() < 12 ? 'AM' : 'PM'} IST` : '';
    const lab = LABELS[lang], lk = lab ? Math.min(40 / lab.upem, 430 / lab.w) : 0;
    const label = lab ? `<path d="${lab.d}" transform="translate(${640 - lab.w * lk / 2},${688}) scale(${lk.toFixed(5)})" fill="#0b1630"/>` : `<text x="640" y="688" text-anchor="middle" font-family="Anton" font-size="40" fill="#0b1630" letter-spacing="2">${esc(L.native)}</text>`;
    const crest = (x, fl, cd, col) => `<g transform="translate(${x},392)"><circle r="62" fill="#fff"/><circle r="56" fill="${col}"/>${fl ? `<clipPath id="k${x}"><circle r="54"/></clipPath><image href="${fl}" x="-74" y="-54" width="148" height="108" preserveAspectRatio="xMidYMid slice" clip-path="url(#k${x})"/>` : `<text y="20" text-anchor="middle" font-family="Anton" font-size="${cd.length > 3 ? 40 : 54}" fill="#fff">${esc(cd.slice(0, 4))}</text>`}</g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
<defs><linearGradient id="gold" x2="1" y2="1"><stop stop-color="#fff1b8"/><stop offset=".5" stop-color="#ffc21a"/><stop offset="1" stop-color="#c98a00"/></linearGradient>
<radialGradient id="vig" cx=".5" cy=".5" r=".62"><stop stop-color="#000" stop-opacity=".62"/><stop offset=".55" stop-color="#000" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<linearGradient id="split" x2="1"><stop stop-color="${art.ca}" stop-opacity=".55"/><stop offset=".48" stop-color="${art.ca}" stop-opacity="0"/><stop offset=".52" stop-color="${art.cb}" stop-opacity="0"/><stop offset="1" stop-color="${art.cb}" stop-opacity=".55"/></linearGradient>
<linearGradient id="pa" x2="1"><stop stop-color="${art.ca}"/><stop offset="1" stop-color="#0b1630"/></linearGradient><linearGradient id="pb" x2="1"><stop stop-color="#0b1630"/><stop offset="1" stop-color="${art.cb}"/></linearGradient>
<linearGradient id="bot" x2="0" y2="1"><stop stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient>
<filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
${bg ? `<image href="${bg}" width="1280" height="720" preserveAspectRatio="xMidYMin slice"/>` : `<rect width="1280" height="720" fill="#071433"/><path d="M0 0H700L560 720H0Z" fill="${art.ca}" opacity=".7"/><path d="M700 0H1280V720H560Z" fill="${art.cb}" opacity=".7"/>`}
<rect width="1280" height="720" fill="url(#split)"/><rect width="1280" height="720" fill="url(#vig)"/><rect y="520" width="1280" height="200" fill="url(#bot)"/>
${LOGO ? `<image href="${LOGO}" x="22" y="14" width="330" height="118"/>` : ''}
<g transform="translate(1110,30)"><rect width="148" height="56" rx="10" fill="#e8141b"/><circle cx="28" cy="28" r="10" fill="#fff"/><text x="48" y="45" font-family="Anton" font-size="38" fill="#fff">LIVE</text></g>
<g transform="translate(640,${series ? 150 : 120})"><rect x="${-sw / 2}" y="-34" width="${sw}" height="58" rx="29" fill="#fff" stroke="url(#gold)" stroke-width="4"/><text y="8" text-anchor="middle" font-family="Anton" font-size="34" fill="#c8102e" letter-spacing="1">${esc(series || 'CRICKET LIVE')}</text></g>
<text x="640" y="258" text-anchor="middle" font-family="Anton" font-size="54" fill="#fff" letter-spacing="10" filter="url(#glow)">${esc(f)} CRICKET</text>
<text x="640" y="350" text-anchor="middle" font-family="Anton" font-size="104" fill="url(#gold)" stroke="#2a1600" stroke-width="3" paint-order="stroke" letter-spacing="4">MATCH DAY</text>
<path d="M120 362H600L570 422H90Z" fill="url(#pa)" stroke="#fff" stroke-width="3"/><path d="M680 362H1190L1160 422H650Z" fill="url(#pb)" stroke="#fff" stroke-width="3"/>
<text x="${(150 + 590) / 2 + 40}" y="${392 + nfs * .36}" text-anchor="middle" font-family="Anton" font-size="${nfs}" fill="#fff">${esc(na.slice(0, 22))}</text>
<text x="${(690 + 1130) / 2 - 40}" y="${392 + nfs * .36}" text-anchor="middle" font-family="Anton" font-size="${nfs}" fill="#fff">${esc(nb.slice(0, 22))}</text>
${crest(118, fa, ca, art.ca)}${crest(1162, fb, cb, art.cb)}
<g transform="translate(640,392)"><path d="M-14 -58L22 -6H4L18 58L-24 2H-6Z" fill="#ff3b1f" filter="url(#glow)"/><circle r="40" fill="url(#gold)" stroke="#0b1630" stroke-width="5"/><text y="17" text-anchor="middle" font-family="Anton" font-size="46" fill="#0b1630">VS</text></g>
<g transform="translate(640,500)"><rect x="-300" y="-30" width="600" height="56" rx="28" fill="#0b1630" stroke="url(#gold)" stroke-width="3"/><text y="10" text-anchor="middle" font-family="Anton" font-size="34" fill="#fff" letter-spacing="2">${esc(day)}</text></g>
${tm ? `<text x="640" y="572" text-anchor="middle" font-family="Anton" font-size="44" fill="#ffd23f" letter-spacing="2">AT ${esc(tm)}</text>` : ''}
<path d="M380 642H900L880 700H400Z" fill="url(#gold)"/>${label}
<g transform="translate(30,650)"><rect width="196" height="44" rx="8" fill="#e8141b"/><circle cx="22" cy="22" r="8" fill="#fff"/><text x="114" y="32" text-anchor="middle" font-family="Anton" font-size="26" fill="#fff" letter-spacing="1">LIVE STREAM</text></g>
<text x="1250" y="684" text-anchor="end" font-family="Inter" font-weight="800" font-size="22" fill="#fff">YouTube • SH SPORT'S CLUB</text>
</svg>`;
  }
  let RV;
  async function png(svg) {
    if (RV === undefined) { try { RV = (await import('@resvg/resvg-js')).Resvg; } catch { RV = null; } }
    if (!RV) return null;
    return new RV(svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: 1280 } }).render().asPng();
  }
  async function thumbnail(m, lang) {
    const [a, b] = m.teams || [];
    const [fa, fb] = await Promise.all([flag(a?.img), flag(b?.img)]);
    let bg = '';
    try { const ap = artPrompt(m), seed = 500 + hue(String(m.id)) % 60; const im = await art(ap.prompt, seed); if (im && im.bytes) bg = `data:${im.mime};base64,${im.bytes.toString('base64')}`; } catch {}
    if (!bg) try { const im = await background('night-h'); if (im && im.bytes) bg = `data:${im.mime};base64,${im.bytes.toString('base64')}`; } catch {}
    let out = await png(svgThumb(m, lang, bg, fa, fb));
    if (out && out.length > 1950000) out = await png(svgThumb(m, lang, '', fa, fb));   // YouTube takes at most 2 MB
    return out;
  }

  // ---------- one planned live ----------
  const live = it => !!(it && !it.removed && !it.ytDeleted && it.broadcast);
  // a live this app already has on YouTube for the match + language (made before a restart, or under the provider's old id):
  // take it over instead of listing the same match again
  async function adopt(m, lang) {
    const up = await upcoming().catch(() => null); if (!up || !up.list) return null;
    const id = String(m.id), fp = matchFp(m);
    const b = up.list.filter(x => { const r = readRef(x); return r && r.lang === lang && (r.id === id || r.fp === fp) && neverAired(x) && x.contentDetails && x.contentDetails.boundStreamId; })
      .sort((x, y) => String(x.snippet.publishedAt || '').localeCompare(String(y.snippet.publishedAt || '')))[0];
    if (!b) return null;
    const sid = b.contentDetails.boundStreamId;
    const sj = await yt('GET', `liveStreams?part=id,cdn&id=${encodeURIComponent(sid)}`), ing = sj.items && sj.items[0] && sj.items[0].cdn && sj.items[0].cdn.ingestionInfo;
    if (!ing || !ing.ingestionAddress) return null;
    const it = { id, lang, name: m.name, broadcast: b.id, stream: sid, target: `${ing.ingestionAddress}/${ing.streamName}`, start: b.snippet.scheduledStartTime || new Date(now()).toISOString(), created: b.snippet.publishedAt || new Date(now()).toISOString(), title: b.snippet.title, adopted: true };
    P().items[id + '|' + lang] = it; save();
    console.log('YouTube live reused', m.name, lang, 'https://youtu.be/' + b.id);
    return it;
  }
  async function ensure(m, lang) { const cur = P().items[m.id + '|' + lang]; if (live(cur)) return cur; return (await adopt(m, lang).catch(() => null)) || create(m, lang); }

  async function create(m, lang) {
    const key = m.id + '|' + lang, p = P();
    const w = words(m, lang), t0 = gmt(m);
    const start = new Date(Math.max(now() + 2 * 60e3, t0 || 0)).toISOString();
    const s = await yt('POST', 'liveStreams?part=snippet,cdn,contentDetails', { snippet: { title: w.title.slice(0, 128) }, cdn: { frameRate: '30fps', ingestionType: 'rtmp', resolution: '720p' }, contentDetails: { isReusable: false } });
    let bc;
    try { bc = await yt('POST', 'liveBroadcasts?part=snippet,status,contentDetails', { snippet: { title: w.title, description: w.description, scheduledStartTime: start }, status: { privacyStatus: PRIV, selfDeclaredMadeForKids: false }, contentDetails: { enableAutoStart: true, enableAutoStop: true, enableDvr: true, latencyPreference: 'low', monitorStream: { enableMonitorStream: false } } }); }
    catch (e) { await yt('DELETE', `liveStreams?id=${s.id}`).catch(() => {}); throw e; }
    // a half-made live (bind failed) is removed at once, so a retry never leaves an empty "Upcoming" behind
    try { await yt('POST', `liveBroadcasts/bind?id=${bc.id}&part=id&streamId=${s.id}`); }
    catch (e) { await deleteLive({ id: bc.id, contentDetails: { boundStreamId: s.id } }).catch(() => {}); throw e; }
    const ing = s.cdn.ingestionInfo;
    const it = { id: String(m.id), lang, name: m.name, broadcast: bc.id, stream: s.id, target: `${ing.ingestionAddress}/${ing.streamName}`, start, created: new Date(now()).toISOString(), title: w.title };
    p.items[key] = it; p.madeDay === today() ? p.made++ : (p.madeDay = today(), p.made = 1); save();
    if (upCache.list) upCache.list.push({ id: bc.id, snippet: { title: w.title, description: w.description, scheduledStartTime: start, publishedAt: it.created }, status: { lifeCycleStatus: 'ready', recordingStatus: 'notRecording' }, contentDetails: { boundStreamId: s.id } });
    try { await yt('PUT', 'videos?part=snippet', { id: bc.id, snippet: { title: w.title, description: w.description, tags: w.tags, categoryId: '17', defaultLanguage: lang, defaultAudioLanguage: lang } }); it.tags = true; } catch (e) { it.tagErr = e.message; }
    try { const img = await thumbnail(m, lang); if (img) { await yt('POST', `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${bc.id}&uploadType=media`, null, { type: 'image/png', bytes: img }); it.thumb = true; } else it.thumbErr = 'no renderer'; } catch (e) { it.thumbErr = e.message; }
    save(); st.made++;
    console.log('YouTube live listed', m.name, lang, 'https://youtu.be/' + bc.id);
    return it;
  }

  // priority = likely viewers (stream the biggest-draw matches first), from stream-rank.mjs. The list's own "prio" is only
  // the app's display order (India first, then T20) and must not decide streams: it put an Oman D20 or U19 match ahead of ILT20 / Big Bash.
  const prio = m => drawRank(m);
  const isTest = m => isTestLike(m);
  // only list matches with real, decided teams (skip "TBC / TBD / Team 1" placeholders that never become a real broadcast)
  const named = m => (m.teams || []).length >= 2 && (m.teams || []).every(t => { const x = String(t && t.name || '').trim(); return x && !/\b(tbc|tbd|tba)\b|^team\s*\d|winner of|loser of|qualifier|^q\d|^tbd/i.test(x); });
  // ONE live per match on YouTube, always in Hindi (owner's rule, Dec 12): no English / Telugu copies of the same match,
  // so a match never shows twice on the channel. Only this list decides which languages get a live.
  const LANGS = [STREAM_LANG];

  // Boxes ask the app what to stream. The ordered list of (match, Hindi) jobs, best first:
  // main-market T20/ODI matches (Big Bash, ILT20, SA20, IPL, India...) first; then one main Test; only then the small
  // matches; then one other Test. Each match appears once.
  // So a main match always takes the first box, and a small match is stopped when a main match needs its box.
  function orderedPairs(list) {
    const ms = list.filter(m => m && m.id && !m.ended && m.started && named(m)).sort((a, b) => prio(a) - prio(b) || gmt(a) - gmt(b));
    const quick = ms.filter(m => !isTest(m)), tests = ms.filter(m => isTest(m));
    const mainQ = quick.filter(isMain), minorQ = quick.filter(m => !isMain(m)), mainT = tests.find(isMain);
    const out = [];
    for (const l of LANGS) for (const m of mainQ) out.push([m, l]);
    if (mainT) out.push([mainT, STREAM_LANG]);
    for (const l of LANGS) for (const m of minorQ) out.push([m, l]);
    const t1 = mainT || tests[0];
    if (t1 && !mainT) out.push([t1, STREAM_LANG]);                             // only ONE Test box; more only if nothing else is live
    return out;
  }
  const BOXES = () => { const d = db(); d.ytBoxes = d.ytBoxes || {}; return d.ytBoxes; };
  const aliveBoxes = () => { const B = BOXES(), now = Date.now(); for (const k of Object.keys(B)) if (now - (B[k].ts || 0) > 180000) delete B[k]; return Object.keys(B).sort(); };
  let liveCache = { t: 0, list: [] };
  async function cachedLive() { if (Date.now() - liveCache.t < 20000) return liveCache.list; const d = await liveMatches().catch(() => null); if (d && d.matches) liveCache = { t: Date.now(), list: d.matches }; return liveCache.list; }

  // one box's share of the ordered jobs (a contiguous slice sized to its capacity)
  async function assign(boxId, cap) {
    const B = BOXES(); if (boxId) B[boxId] = { ts: Date.now(), cap: Math.max(1, +cap || 1) };
    const ids = aliveBoxes(), list = await cachedLive(), pairs = orderedPairs(list);
    let start = 0; for (const id of ids) { if (id === boxId) break; start += (B[id] && B[id].cap) || 1; }
    const mine = pairs.slice(start, start + ((B[boxId] && B[boxId].cap) || 1));
    return mine.map(([m, l]) => ({ id: m.id, lang: l }));
  }
  // the union of every box's current jobs = exactly what should have a YouTube live right now
  function assignedKeys(list) {
    const B = BOXES(), ids = aliveBoxes(), pairs = orderedPairs(list), keys = new Set(); let off = 0;
    for (const id of ids) { const cap = (B[id] && B[id].cap) || 1; for (const [m, l] of pairs.slice(off, off + cap)) keys.add(m.id + '|' + l); off += cap; }
    return keys;
  }

  // upcoming main-market matches (Big Bash, ILT20, India...) starting within the planning window: their lives are listed
  // ahead (Hindi) so fans find them, and kept until the grace time after their start. Small matches are never listed ahead.
  const upcomingMain = list => { const t = now(); return list.filter(m => m && m.id && !m.ended && !m.started && named(m) && isMain(m) && gmt(m) && gmt(m) - t < AHEAD && gmt(m) - t > -GRACE).sort((a, b) => prio(a) - prio(b) || gmt(a) - gmt(b)).slice(0, 6); };
  // list exactly what the boxes are streaming now, plus the upcoming main matches
  function wanted(list) {
    const byId = new Map(list.map(m => [String(m.id), m])), out = [];
    for (const k of assignedKeys(list)) { const [id, l] = k.split('|'); const m = byId.get(id); if (m) out.push([m, l]); }
    out.sort((a, b) => (isMain(a[0]) ? 0 : 1) - (isMain(b[0]) ? 0 : 1));   // main matches get their lives first
    for (const m of upcomingMain(list)) if (!out.some(([x]) => x.id === m.id)) out.push([m, STREAM_LANG]);
    return out;
  }
  // may a new live be made for this match now? Main matches: while quota lasts. Small matches: daily count + reserve kept.
  function mayCreate(m) {
    const p = P(), main = isMain(m);
    if (!quotaOk(CREATE_UNITS, main)) return main ? 'YouTube daily quota used up, more after midnight Pacific time' : 'YouTube quota kept for main matches';
    if (!main && p.madeDay === today() && (p.made || 0) >= DAILY) return 'daily YouTube budget for small matches used, more tomorrow';
    return '';
  }

  // a live this match already has in another language (planned before the Hindi-only rule): it is the match's ONE live.
  // Reused as is (the stream itself runs in Hindi), so no second live is made and no quota is spent on it.
  function otherLive(id, lang) {
    const p = P();
    for (const [k, it] of Object.entries(p.items)) if (it && String(it.id) === String(id) && it.lang !== lang && live(it) && !it.ytDeleted && !it.removed && k === it.id + '|' + it.lang) return k;
    return '';
  }

  let lock = Promise.resolve();
  const serial = fn => { const r = lock.then(fn); lock = r.catch(() => {}); return r; };

  // ---------- cleaning the channel ----------
  // Only lives this app made (ref line) that never went on air are ever deleted here, and only when
  //  - another live of the app is already there for the same match + language (duplicate), or
  //  - the match is over, or
  //  - its planned start is more than GRACE ago and no streamer is putting it on air.
  // Lives that went on air (live, finished, with a recording) are never touched. Works for any sport: it reads only the ref line.
  function cleanPlan(upList, list, onAir) {
    const p = P(), t = now(), byId = new Map(list.map(m => [String(m.id), m])), tracked = new Set();
    for (const it of Object.values(p.items)) if (live(it)) tracked.add(it.broadcast);
    const airId = new Set(onAir), airFp = new Set();
    for (const k of onAir) { const [id, l] = k.split('|'); const m = byId.get(id); if (m) airFp.add(matchFp(m) + '|' + l); }
    const ours = upList.filter(b => readRef(b) && neverAired(b))
      .sort((a, b) => (tracked.has(b.id) - tracked.has(a.id)) || String(a.snippet.publishedAt || '').localeCompare(String(b.snippet.publishedAt || '')));
    const seenId = new Set(), seenFp = new Set(), out = [], hasHi = new Set();
    for (const b of ours) { const r = readRef(b); if (r.lang === STREAM_LANG) { hasHi.add(String(r.id)); hasHi.add('fp:' + r.fp); } }
    for (const it of Object.values(p.items)) if (live(it) && !it.ytDeleted && it.lang === STREAM_LANG) hasHi.add(String(it.id));
    for (const b of ours) {
      const r = readRef(b), kid = r.id, kfp = r.fp, m = byId.get(r.id);   // one live per MATCH, whatever its language
      const sched = Date.parse(b.snippet.scheduledStartTime || '') || 0;
      let why = '';
      const onNow = airId.has(kid + '|' + r.lang) || airFp.has(kfp + '|' + r.lang) || airId.has(kid + '|' + STREAM_LANG) || airFp.has(kfp + '|' + STREAM_LANG);
      // an English / Telugu live goes only when the match has its Hindi one; otherwise it IS the match's one live (reused in Hindi)
      if (r.lang !== STREAM_LANG && (hasHi.has(String(kid)) || hasHi.has('fp:' + kfp))) { out.push({ b, why: 'only one Hindi live per match now', key: kid + '|' + r.lang }); continue; }
      if (seenId.has(kid) || seenFp.has(kfp)) why = 'duplicate';
      else if (onNow) why = '';
      else if (m && m.ended) why = 'match over, never on air';
      else if (sched && t > sched + GRACE) why = `not on air ${Math.round(GRACE / 60e3)} min after its start`;
      seenId.add(kid); seenFp.add(kfp);
      if (why) out.push({ b, why, key: kid + '|' + r.lang });
    }
    return out;
  }
  async function clean(list, onAir) {
    const up = await upcoming(true), p = P(); p.gone = p.gone || {};
    st.old = up.list.filter(b => isOldAppLive(b) && neverAired(b)).map(b => ({ id: b.id, title: String(b.snippet.title || ''), start: b.snippet.scheduledStartTime || '' }));
    const todo = cleanPlan(up.list, list, onAir);
    st.ours = todo.map(x => ({ id: x.b.id, title: x.b.snippet.title, why: x.why }));
    let n = 0;
    for (const { b, why, key } of todo) {
      if (n >= 20 || !quotaOk(100, false)) break;   // the rest next round; never into the quota kept for main matches
      try {
        await deleteLive(b); n++;
        console.log(`YouTube live removed (${why})`, b.snippet.title, b.id);
        for (const it of Object.values(p.items)) if (it.broadcast === b.id) it.ytDeleted = true;
        if (why !== 'duplicate') p.gone[key] = now();   // don't list this one as "Upcoming" again; it comes back only when it really streams
      } catch (e) { st.lastError = 'could not remove a live: ' + e.message; }
    }
    // a live the app tracks that YouTube no longer lists as upcoming, and that was never handed to a streamer, was removed
    // in YouTube Studio or by YouTube: never hand it out again
    // (checked one by one: 1 unit each, a few per round)
    if (up.full) {
      const ids = new Set(up.list.map(b => b.id)); let chk = 0;
      for (const [k, it] of Object.entries(p.items)) {
        if (!live(it) || it.aired || ids.has(it.broadcast) || !(Date.parse(it.created || '') < up.t - 5000)) continue;
        if (chk++ >= 10) break;
        try {
          const r = await yt('GET', `liveBroadcasts?part=status&id=${encodeURIComponent(it.broadcast)}`), s = r.items && r.items[0] && r.items[0].status && r.items[0].status.lifeCycleStatus;
          if (!s) { it.ytDeleted = true; p.gone[k] = now(); } else if (/complete|revoked/.test(s)) it.ytDeleted = true;
        } catch (e) { if (/ 404/.test(e.message)) { it.ytDeleted = true; p.gone[k] = now(); } }
      }
    }
    st.lastClean = new Date(now()).toISOString();
    return n;
  }
  // lives left by older app versions (before the ref line): listed for the owner, deleted only when the owner says yes
  async function oldLives() { const up = await upcoming(true); return up.list.filter(b => isOldAppLive(b) && neverAired(b)); }
  async function removeOld(ids) {
    const want = ids === 'all' ? null : new Set((ids || []).map(String)), list = await oldLives();
    let removed = 0, failed = 0;
    for (const b of list) { if (want && !want.has(b.id)) continue; try { await deleteLive(b); removed++; } catch { failed++; } }
    st.old = (await oldLives().catch(() => [])).map(b => ({ id: b.id, title: String(b.snippet.title || ''), start: b.snippet.scheduledStartTime || '' }));
    return { removed, failed, left: st.old.length };
  }

  async function tick() {
    if (st.running) return; st.running = true; st.last = new Date(now()).toISOString();
    try {
      if (!(await accessToken())) { st.lastError = 'YouTube not connected'; return; }
      const d = await liveMatches(), list = (d && d.matches) || [], p = P(); p.gone = p.gone || {};
      const streaming = env.YT_PLAN_ALWAYS === '1' || !!streamerAlive();
      const onAir = streaming ? assignedKeys(list) : new Set();
      st.lastError = '';
      if (!Q().qBlocked) await clean(list, onAir).catch(e => { st.lastError = 'cleanup: ' + e.message; });   // runs even while no streamer is up, so unaired lives never pile up
      if (!streaming) { st.lastError = 'waiting for the streamer server (no lives listed until it runs)'; save(); return; }
      const want = wanted(list), wantSet = new Set(want.map(([m, l]) => m.id + '|' + l)), wantId = new Set(want.map(([m]) => String(m.id)));
      let n = 0;
      for (const [m, l] of want) {
        const k = m.id + '|' + l;
        if (live(p.items[k])) continue;
        if (otherLive(m.id, l)) continue;   // the match already has its one live (older language): reuse it, make none
        if (p.gone[k] && !onAir.has(k)) continue;   // listed once and never aired: comes back only when a streamer takes it
        const why = mayCreate(m); if (why) { st.lastError = why; continue; }
        if (n >= 4) break;   // a few per round
        try { await serial(() => ensure(m, l)); n++; } catch (e) { st.lastError = String(e.message || e); if (Q().qBlocked) break; }
      }
      // tidy: remove lives that are no longer wanted. An entry that never went on air (dead "Upcoming": a lower-priority or
      // placeholder match the boxes will never reach) is deleted from YouTube so the channel shows only lives that truly stream.
      const byId = new Map(list.map(m => [String(m.id), m]));
      for (const [k, it] of Object.entries(p.items)) {
        const m = byId.get(it.id), age = now() - Date.parse(it.start);
        if (age > 3 * 864e5 && (it.ytDeleted || it.aired || it.removed)) { delete p.items[k]; continue; }   // an unaired one stays until YouTube shows it gone
        if (m && m.ended && it.aired) delete p.items[k];       // streamed and the match is over: forget it
      }
      // sweep our own lives that are not wanted right now: check each one's real YouTube state and delete it unless it is
      // actually on air. Catches dead "Upcoming" and wrongly-kept entries alike. Only our own auto-created broadcasts.
      let swept = 0;
      for (const [k, it] of Object.entries(p.items)) {
        if (it.ytDeleted || it.removed || !it.broadcast || wantSet.has(k)) continue;
        if (wantId.has(String(it.id)) && otherLive(it.id, STREAM_LANG) === k) continue;   // the wanted match's one (older-language) live
        const mm = byId.get(it.id); if (mm && isMain(mm) && !mm.ended) continue;   // a main match's live stays listed (the grace rule in clean() removes it if it never airs)
        if (it.aired) continue;   // handed to a streamer: never deleted here
        if (swept >= 8 || !quotaOk(60, false)) break;   // a few per tick, and never out of the quota kept for main matches
        try { const r = await yt('GET', `liveBroadcasts?part=status&id=${it.broadcast}`); const s = r.items?.[0]?.status?.lifeCycleStatus; if (!s) { it.ytDeleted = true; } else if (/created|ready/.test(s)) { await yt('DELETE', `liveBroadcasts?id=${it.broadcast}`); it.ytDeleted = true; } else if (/complete|revoked/.test(s)) { it.ytDeleted = true; } /* live/testing: on air, leave it */ } catch (e) { if (/404/.test(e.message)) it.ytDeleted = true; }
        swept++;
      }
      for (const [k, t] of Object.entries(p.gone)) if (now() - t > 3 * 864e5) delete p.gone[k];
      save(); if (n) st.lastError = '';
    } catch (e) { st.lastError = String(e.message || e); }
    finally { st.running = false; }
  }

  // the streamer asks for the live of one match + language: the planned one, a reused one, or a new one made now
  async function slot(id, lang) {
    lang = STREAM_LANG;   // every box streams the match's one Hindi live, whatever language it asked for
    const p = P(), k = id + '|' + lang;
    if (p.items[k] && p.items[k].ytDeleted) delete p.items[k];   // its YouTube live was tidied away earlier: make a new one
    if (live(p.items[k])) {
      if (p.items[k].aired) {   // already used once (e.g. the home computer handed over): only reuse it if it is not finished
        try { const r = await yt('GET', `liveBroadcasts?part=status&id=${p.items[k].broadcast}`); const s = r.items?.[0]?.status?.lifeCycleStatus; if (!s || /complete|revoked/.test(s)) delete p.items[k]; } catch {}
      }
      if (p.items[k]) { p.items[k].aired = true; save(); return p.items[k]; }
    }
    const ok = otherLive(id, lang);   // no Hindi live yet, but the match already has one in another language: stream on that one
    if (ok && p.items[ok]) {
      const it = p.items[ok];
      if (it.aired) { try { const r = await yt('GET', `liveBroadcasts?part=status&id=${it.broadcast}`); const s = r.items?.[0]?.status?.lifeCycleStatus; if (!s || /complete|revoked/.test(s)) it.ytDeleted = true; } catch {} }
      if (!it.ytDeleted) { it.aired = true; save(); return it; }
    }
    const d = await liveMatches(), m = ((d && d.matches) || []).find(x => String(x.id) === String(id));
    if (!m) throw new Error('match not found');
    if (!named(m)) throw new Error('teams not decided yet');
    const why = mayCreate(m); if (why) throw new Error(why);
    const it = await serial(() => ensure(m, lang));
    if (p.gone) delete p.gone[k];
    it.aired = true; save(); return it;
  }

  function start() { setTimeout(tick, 90e3); setInterval(tick, 10 * 60e3); }
  function status() { const p = P(), q = Q(); return { last: st.last, lastError: st.lastError, madeToday: p.madeDay === today() ? p.made || 0 : 0, daily: DAILY, quota: { day: q.qDay, units: q.units || 0, limit: LIMIT, keptForMain: RESERVE, usedUp: !!q.qBlocked }, cleanup: { graceMin: Math.round(GRACE / 60e3), lastRun: st.lastClean, removedSinceStart: st.deleted, pending: st.ours.length, oldAppLivesWaitingForOwner: st.old.length }, items: Object.values(p.items).map(i => ({ name: i.name, lang: i.lang, start: i.start, url: 'https://youtu.be/' + i.broadcast, thumb: !!i.thumb, tags: !!i.tags, aired: !!i.aired, removed: !!(i.removed || i.ytDeleted), err: i.thumbErr || i.tagErr || '' })) }; }
  // the YouTube video id currently streaming a match (the app shows it instead of rendering the 3D on the phone)
  function watch(id, lang) {
    const p = P(), order = [id + '|' + lang, id + '|hi', id + '|en', id + '|te'];
    for (const k of order) { const it = p.items[k]; if (live(it) && it.aired) return { video: it.broadcast, lang: it.lang }; }
    return { video: null };
  }
  return { start, tick, slot, status, words, svgThumb, thumbnail, assign, watch, orderedPairs, wanted, mayCreate, oldLives, removeOld, cleanPlan };
}
