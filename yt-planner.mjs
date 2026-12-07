// YouTube match planner: as soon as the provider schedule shows a match, its YouTube live is listed on the channel
// (title, description with hashtags, search tags, Sports category, own thumbnail) and scheduled for the match start.
// The streamer (tools/yt-autolive) only takes the planned live (GET /api/yt/slot) and pushes the picture at match time;
// YouTube then starts the live by itself (auto start) and ends it after the result (auto stop).
//
// Lives are only listed while a streamer is running (it checks in through /api/yt/token), so the channel never shows
// "upcoming" lives that nobody will stream. YT_PLAN_ALWAYS=1 lists them anyway.
// Budget: YouTube gives 10,000 API units a day; one planned live costs about 250. YT_PLAN_DAILY (default 24 a day),
// YT_PLAN_AHEAD_H (list matches starting within this many hours, default 24), YT_PRIVACY public|unlisted|private.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONTS = ['Anton_400Regular.ttf', 'Inter_800ExtraBold.ttf'].map(f => path.join(HERE, 'assets/fonts', f));
// Telugu / Hindi labels as ready-shaped outlines (Noto Sans, shaped with HarfBuzz), so the letters are always right
let LABELS = {}; try { LABELS = JSON.parse(fs.readFileSync(path.join(HERE, 'assets/fonts/labels.json'), 'utf8')); } catch {}
const LANG = {
  en: { name: 'English', native: 'ENGLISH COMMENTARY', code: 'en' },
  te: { name: 'Telugu', native: 'తెలుగు కామెంటరీ', code: 'te' },
  hi: { name: 'Hindi', native: 'हिंदी कमेंट्री', code: 'hi' },
};
const FMT = t => ({ t20: 'T20', t10: 'T10', odi: 'ODI', test: 'Test', t20i: 'T20I', odii: 'ODI' }[String(t || '').toLowerCase()] || String(t || 'Cricket').toUpperCase());
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gmt = m => { const s = String(m.dateTimeGMT || ''); const t = Date.parse(s + (/Z|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); return isFinite(t) ? t : 0; };
const ist = t => new Date(t + 5.5 * 36e5);
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const whenIst = t => { if (!t) return ''; const d = ist(t), h = d.getUTCHours(), mi = d.getUTCMinutes(); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} • ${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'} IST`; };
const code = t => String(t.short || t.name || '?').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 5) || '?';
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

export function createYtPlanner({ db, save, env = process.env, accessToken, liveMatches, background, base, streamerAlive }) {
  const PRIV = ['public', 'unlisted', 'private'].includes(env.YT_PRIVACY) ? env.YT_PRIVACY : 'public';
  const DAILY = Math.max(1, +env.YT_PLAN_DAILY || 24), AHEAD = Math.max(1, +env.YT_PLAN_AHEAD_H || 24) * 36e5;
  const st = { last: null, lastError: '', made: 0, running: false };
  const P = () => { const d = db(); d.ytPlan = d.ytPlan || { items: {}, day: '', used: 0 }; return d.ytPlan; };
  const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);

  async function yt(method, url, body, raw) {
    const t = await accessToken(); if (!t) throw new Error('YouTube not connected');
    const r = await fetch(url.startsWith('http') ? url : 'https://www.googleapis.com/youtube/v3/' + url, { method, headers: { authorization: 'Bearer ' + t, ...(raw ? { 'content-type': raw.type } : body ? { 'content-type': 'application/json' } : {}) }, body: raw ? raw.bytes : body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`YouTube ${url.split('?')[0].split('/').pop()} ${r.status}: ${j.error?.message || ''}`);
    return j;
  }

  // ---------- words people search for ----------
  function words(m, lang) {
    const [a, b] = m.teams || [], A = a?.name || 'Team A', B = b?.name || 'Team B', ca = code(a || {}), cb = code(b || {}), f = FMT(m.type), L = LANG[lang];
    const t0 = gmt(m), series = String(m.series || '').replace(/\s+/g, ' ').trim();
    let title = `🔴 LIVE: ${A} vs ${B} | ${f}${lang !== 'en' ? ' | ' + L.name + ' Commentary' : ''} | Live Score`;
    if (lang === 'te') title += ' తెలుగు'; if (lang === 'hi') title += ' हिंदी';
    if (title.length > 100) title = `🔴 LIVE: ${ca} vs ${cb} | ${f} | ${L.name} Commentary | Live Score`.slice(0, 100);
    const hash = [`#${ca}vs${cb}`, `#${A.replace(/[^A-Za-z0-9]/g, '')}vs${B.replace(/[^A-Za-z0-9]/g, '')}`, '#Cricket', '#LiveCricket', '#CricketLive', `#${f.replace(/[^A-Za-z0-9]/g, '')}`, lang === 'te' ? '#TeluguCommentary' : lang === 'hi' ? '#HindiCommentary' : '#CricketCommentary', '#ScoringHeroes'];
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
      '',
      'This is a live score broadcast with graphics and commentary (no camera footage).',
      '',
      hash.join(' '),
    ].filter((x, i, arr) => x !== '' || arr[i - 1] !== '').join('\n').slice(0, 4900);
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
  function svgThumb(m, lang, bg, fa, fb) {
    const [a, b] = m.teams || [{}, {}], ca = code(a || {}), cb = code(b || {}), L = LANG[lang], f = FMT(m.type), t0 = gmt(m);
    const names = `${(a?.name || '').toUpperCase()}  vs  ${(b?.name || '').toUpperCase()}`, ns = names.length > 34 ? Math.max(26, Math.round(44 * 34 / names.length)) : 44;
    const series = String(m.series || '').toUpperCase().slice(0, 62);
    const side = (x, cd, fl, h) => `<g transform="translate(${x},300)"><circle r="128" fill="#0b1630" stroke="url(#gold)" stroke-width="8"/>
      ${fl ? `<clipPath id="c${x}"><circle r="118"/></clipPath><image href="${fl}" x="-160" y="-118" width="320" height="236" preserveAspectRatio="xMidYMid slice" clip-path="url(#c${x})"/>` : `<circle r="118" fill="hsl(${h},70%,38%)"/><text y="34" text-anchor="middle" font-family="Anton" font-size="92" fill="#fff">${esc(cd.slice(0, 3))}</text>`}
      ${fl ? `<text y="212" text-anchor="middle" font-family="Anton" font-size="${cd.length > 4 ? 76 : 92}" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${esc(cd)}</text>` : ''}</g>`;
    const lab = LABELS[lang], lk = lab ? Math.min(44 / lab.upem, 490 / lab.w) : 0;
    const label = lab ? `<path d="${lab.d}" transform="translate(34,644) scale(${lk.toFixed(5)})" fill="#0b1630"/>` : `<text x="34" y="646" font-family="Inter" font-weight="800" font-size="40" fill="#0b1630">${esc(L.native)}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
<defs><linearGradient id="gold" x2="1" y2="1"><stop stop-color="#ffe9a3"/><stop offset=".5" stop-color="#ffc21a"/><stop offset="1" stop-color="#c98a00"/></linearGradient>
<linearGradient id="sh" x2="0" y2="1"><stop stop-color="#020a1f" stop-opacity=".55"/><stop offset=".55" stop-color="#03102e" stop-opacity=".35"/><stop offset="1" stop-color="#020a1f" stop-opacity=".92"/></linearGradient>
<radialGradient id="bgg" cx=".5" cy=".35" r=".8"><stop stop-color="#1b5fb8"/><stop offset=".6" stop-color="#0a2a66"/><stop offset="1" stop-color="#050d26"/></radialGradient>
<linearGradient id="red" x2="1"><stop stop-color="#ff2d2d"/><stop offset="1" stop-color="#c40000"/></linearGradient></defs>
${bg ? `<image href="${bg}" width="1280" height="720" preserveAspectRatio="xMidYMid slice"/>` : `<rect width="1280" height="720" fill="url(#bgg)"/><ellipse cx="640" cy="760" rx="900" ry="300" fill="#1c8a3a" opacity=".55"/>`}
<rect width="1280" height="720" fill="url(#sh)"/>
<rect x="34" y="30" width="170" height="64" rx="12" fill="url(#red)"/><circle cx="68" cy="62" r="11" fill="#fff"/><text x="90" y="80" font-family="Anton" font-size="46" fill="#fff">LIVE</text>
<text x="228" y="78" font-family="Anton" font-size="44" fill="#fff" letter-spacing="2">SCORING <tspan fill="#ffc21a">HEROES</tspan></text>
<rect x="${1246 - 30 * f.length - 30}" y="30" width="${30 * f.length + 30}" height="64" rx="12" fill="url(#gold)"/><text x="${1246 - (30 * f.length + 30) / 2}" y="80" text-anchor="middle" font-family="Anton" font-size="46" fill="#0b1630">${esc(f)}</text>
${side(300, ca, fa, hue(ca))}${side(980, cb, fb, hue(cb))}
<circle cx="640" cy="300" r="74" fill="url(#gold)" stroke="#0b1630" stroke-width="6"/><text x="640" y="330" text-anchor="middle" font-family="Anton" font-size="84" fill="#0b1630">VS</text>
<text x="640" y="560" text-anchor="middle" font-family="Inter" font-weight="800" font-size="${ns}" fill="#fff" stroke="#000" stroke-width="2" paint-order="stroke">${esc(names)}</text>
<rect x="0" y="590" width="1280" height="130" fill="#020a1f" opacity=".85"/>
<rect x="0" y="590" width="560" height="78" fill="url(#gold)"/><path d="M560 590h40l-40 78z" fill="url(#gold)"/>
${label}
<text x="1246" y="646" text-anchor="end" font-family="Anton" font-size="44" fill="#fff">${esc(whenIst(t0))}</text>
<text x="34" y="702" font-family="Inter" font-weight="800" font-size="24" fill="#9fc3ff">${esc(series)}</text>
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
    try { const h = ist(gmt(m) || Date.now()).getUTCHours(); const im = await background(h >= 18 || h < 6 ? 'night-h' : h >= 16 ? 'dusk-h' : 'day-h'); if (im && im.bytes) bg = `data:${im.mime};base64,${im.bytes.toString('base64')}`; } catch {}
    let out = await png(svgThumb(m, lang, bg, fa, fb));
    if (out && out.length > 1950000) out = await png(svgThumb(m, lang, '', fa, fb));   // YouTube takes at most 2 MB
    return out;
  }

  // ---------- one planned live ----------
  async function create(m, lang) {
    const key = m.id + '|' + lang, p = P();
    const w = words(m, lang), t0 = gmt(m);
    const start = new Date(Math.max(Date.now() + 2 * 60e3, t0 || 0)).toISOString();
    const s = await yt('POST', 'liveStreams?part=snippet,cdn,contentDetails', { snippet: { title: w.title.slice(0, 128) }, cdn: { frameRate: '30fps', ingestionType: 'rtmp', resolution: '720p' }, contentDetails: { isReusable: false } });
    const bc = await yt('POST', 'liveBroadcasts?part=snippet,status,contentDetails', { snippet: { title: w.title, description: w.description, scheduledStartTime: start }, status: { privacyStatus: PRIV, selfDeclaredMadeForKids: false }, contentDetails: { enableAutoStart: true, enableAutoStop: true, enableDvr: true, latencyPreference: 'low', monitorStream: { enableMonitorStream: false } } });
    await yt('POST', `liveBroadcasts/bind?id=${bc.id}&part=id&streamId=${s.id}`);
    const ing = s.cdn.ingestionInfo;
    const it = { id: String(m.id), lang, name: m.name, broadcast: bc.id, stream: s.id, target: `${ing.ingestionAddress}/${ing.streamName}`, start, created: new Date().toISOString(), title: w.title };
    p.items[key] = it; p.madeDay === today() ? p.made++ : (p.madeDay = today(), p.made = 1); save();
    try { await yt('PUT', 'videos?part=snippet', { id: bc.id, snippet: { title: w.title, description: w.description, tags: w.tags, categoryId: '17', defaultLanguage: lang, defaultAudioLanguage: lang } }); it.tags = true; } catch (e) { it.tagErr = e.message; }
    try { const img = await thumbnail(m, lang); if (img) { await yt('POST', `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${bc.id}&uploadType=media`, null, { type: 'image/png', bytes: img }); it.thumb = true; } else it.thumbErr = 'no renderer'; } catch (e) { it.thumbErr = e.message; }
    save(); st.made++;
    console.log('YouTube live listed', m.name, lang, 'https://youtu.be/' + bc.id);
    return it;
  }

  const prio = m => { if (m.prio != null) return m.prio; const n = (m.teams || []).map(t => String(t.name || '')); const ind = n.some(x => /^india\b/i.test(x.trim())) ? 0 : 2; return ind * 100 + (/t20|t10/.test(String(m.type)) ? 0 : 5); };
  // the same plan as the streamer: the top match in English, Telugu and Hindi; the next ones in English
  function wanted(list) {
    const now = Date.now();
    const ms = list.filter(m => m && m.id && !m.ended && (m.started || (gmt(m) && gmt(m) - now < AHEAD && gmt(m) - now > -6 * 36e5))).sort((a, b) => prio(a) - prio(b) || gmt(a) - gmt(b));
    const out = [];
    for (const [i, m] of ms.entries()) for (const l of i === 0 || prio(m) < 100 ? ['en', 'te', 'hi'] : ['en']) out.push([m, l]);
    return out;
  }

  let lock = Promise.resolve();
  const serial = fn => { const r = lock.then(fn); lock = r.catch(() => {}); return r; };

  async function tick() {
    if (st.running) return; st.running = true; st.last = new Date().toISOString();
    try {
      if (!(await accessToken())) { st.lastError = 'YouTube not connected'; return; }
      if (!(env.YT_PLAN_ALWAYS === '1' || streamerAlive())) { st.lastError = 'waiting for the streamer server (no lives listed until it runs)'; return; }
      const d = await liveMatches(), list = (d && d.matches) || [], p = P();
      let n = 0;
      for (const [m, l] of wanted(list)) {
        if (p.items[m.id + '|' + l]) continue;
        if (p.madeDay === today() && (p.made || 0) >= DAILY) { st.lastError = 'daily YouTube budget used, more tomorrow'; break; }
        if (n >= 4) break;   // a few per round
        await serial(() => create(m, l)); n++;
      }
      // tidy: forget old entries; delete listed lives whose match ended or vanished and never went on air
      const byId = new Map(list.map(m => [String(m.id), m]));
      for (const [k, it] of Object.entries(p.items)) {
        const age = Date.now() - Date.parse(it.start);
        const m = byId.get(it.id);
        if (age > 3 * 864e5) { delete p.items[k]; continue; }
        if (it.aired || it.removed) continue;
        if ((m && m.ended && age > 0) || (!m && age > 12 * 36e5)) {
          try { const r = await yt('GET', `liveBroadcasts?part=status&id=${it.broadcast}`); const s = r.items?.[0]?.status?.lifeCycleStatus; if (!s) it.removed = true; else if (/created|ready/.test(s)) { await yt('DELETE', `liveBroadcasts?id=${it.broadcast}`); it.removed = true; } else it.aired = true; } catch (e) { if (/404/.test(e.message)) it.removed = true; }
        }
      }
      save(); if (n) st.lastError = '';
    } catch (e) { st.lastError = String(e.message || e); }
    finally { st.running = false; }
  }

  // the streamer asks for the live of one match + language: the planned one, or a new one made now
  async function slot(id, lang) {
    if (!LANG[lang]) lang = 'en';
    const p = P(), k = id + '|' + lang;
    if (p.items[k] && !p.items[k].removed) { p.items[k].aired = true; save(); return p.items[k]; }
    const d = await liveMatches(), m = ((d && d.matches) || []).find(x => String(x.id) === String(id));
    if (!m) throw new Error('match not found');
    const it = await serial(() => p.items[k] && !p.items[k].removed ? p.items[k] : create(m, lang));
    it.aired = true; save(); return it;
  }

  function start() { setTimeout(tick, 90e3); setInterval(tick, 10 * 60e3); }
  function status() { const p = P(); return { last: st.last, lastError: st.lastError, madeToday: p.madeDay === today() ? p.made || 0 : 0, daily: DAILY, items: Object.values(p.items).map(i => ({ name: i.name, lang: i.lang, start: i.start, url: 'https://youtu.be/' + i.broadcast, thumb: !!i.thumb, tags: !!i.tags, aired: !!i.aired, removed: !!i.removed, err: i.thumbErr || i.tagErr || '' })) }; }
  return { start, tick, slot, status, words, svgThumb, thumbnail };
}
