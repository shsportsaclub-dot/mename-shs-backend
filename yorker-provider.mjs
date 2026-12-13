import { baseRank, MAIN_RANK } from './stream-rank.mjs';
// Cricket Score API (score.yorker99.com/v1, cricket only, no betting data) as a match provider.
// Returns the same shapes the app already reads from CricketData/Sportmonks. Key stays in YORKER_API_KEY.
// Every answer is cached so the daily call allowance (1,000 on the trial plan) is spent only on what viewers open.
const base = () => (process.env.YORKER_BASE_URL || 'https://score.yorker99.com/v1').replace(/\/+$/, '');
const key = () => String(process.env.YORKER_API_KEY || '').replace(/[\s"']+/g, '');
const num = x => (isFinite(+x) ? +x : 0);
const TTL = { list: 10 * 60e3, liveList: 90e3, live: 8e3, commentary: 8e3, scorecard: 25e3, info: 120e3 };
const cache = new Map(), inflight = new Map(), finished = new Set();
const DONE_TTL = 6 * 3600e3;   // a finished match never changes: ask the feed once, keep the answer for hours
const ttlFor = (path, kind) => { const m = /^\/matches\/([a-z0-9]+)/i.exec(path); return m && finished.has(m[1]) && kind !== 'list' ? DONE_TTL : TTL[kind]; };
let quota = null;
export const isYk = id => /^yk[a-z0-9]{3,40}$/i.test(String(id || ''));
const raw = id => String(id).replace(/^yk/i, '');
export const quotaLeft = () => quota;
const credits = new Map();   // photo credits seen so far (name -> {credit, license, url, page}); shown on /photo-credits
export const photoCredits = () => [...credits.entries()];
const absUrl = u => !u ? '' : /^https?:\/\//i.test(u) ? u : base().replace(/\/v1$/, '') + (u.startsWith('/') ? '' : '/') + u;
const imgOf = p => {   // real photo when the feed has one (credit kept), else its default avatar for the role
  const ph = p?.photo?.url ? p.photo : null;
  if (ph && p.name) credits.set(p.name, { credit: ph.credit || '', license: ph.license || '', licenseUrl: ph.license_url || '', page: ph.page_url || '' });
  return ph ? absUrl(ph.url) : absUrl(p?.avatar?.url);
};
const flagOf = t => absUrl(t?.flag?.url || t?.badge?.url);   // national teams have a flag; clubs and state sides have a generated badge
export const resetCache = () => cache.clear();
export const isFinished = id => finished.has(raw(id));

async function call(path, kind, fetchImpl = fetch) {
  if (!key()) throw new Error('NOT_CONFIGURED');
  const hit = cache.get(path);
  if (hit && Date.now() - hit.t < ttlFor(path, kind)) return hit.d;
  if (quota && quota.remaining != null && quota.remaining < 25) { if (hit) return hit.d; throw new Error('DAILY_LIMIT_NEARLY_REACHED'); }
  if (inflight.has(path)) return inflight.get(path);
  const p = (async () => {
    let r, j;
    for (let n = 0; n < 3; n++) {   // the feed says BUSY / DATA_PAUSED for a second now and then: wait a moment and ask again
      try { r = await fetchImpl(base() + path, { headers: { 'X-API-Key': key(), Accept: 'application/json', 'User-Agent': 'SH-Scoring-Heroes/1.0' }, signal: AbortSignal.timeout(10000) }); j = await r.json().catch(() => ({})); }
      catch { if (hit) return hit.d; throw new Error('FEED_UNAVAILABLE'); }
      if (r.status !== 503 || n === 2) break;
      await new Promise(z => setTimeout(z, 900 + n * 700));
    }
    if (!r.ok || !j.ok) { if (hit && r.status >= 500) return hit.d; throw new Error(j?.error?.code || 'UPSTREAM_' + r.status); }
    if (j.meta?.quota) quota = j.meta.quota;
    cache.set(path, { t: Date.now(), d: j.data });
    if (cache.size > 300) cache.clear();
    return j.data;
  })().finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}

const typeOf = m => { const f = String(m.format || '').toLowerCase(), g = m.format_group; return /t20/.test(f) ? 't20' : /odi|one day/.test(f) || g === 'one-day' ? 'odi' : /test/.test(f) ? 'test' : /first class|multi/.test(f) || g === 'multi-day' ? 'test' : f || ''; };
function scoreRows(m) {
  const name = id => (m.teams || []).find(t => t.id === id)?.name || '';
  const rows = [];
  for (const i of m.innings || []) rows.push({ n: num(i.number), inning: `${i.team || name(i.team_id) || 'Team'} Inning ${num(i.number) || 1}`, r: num(i.runs), w: num(i.wickets), o: num(i.overs) });
  for (const t of m.teams || []) for (const i of t.innings || []) if (!rows.some(x => x.n === num(i.number))) rows.push({ n: num(i.number), inning: `${t.name} Inning ${num(i.number)}`, r: num(i.runs), w: num(i.wickets), o: num(i.overs) });
  return rows.sort((a, b) => a.n - b.n).map(({ n, ...x }) => x);
}
function row(m) {
  const t = m.teams || [], st = m.state;
  return {
    id: 'yk' + m.id, name: `${t[0]?.name || 'Home'} vs ${t[1]?.name || 'Away'}`, type: typeOf(m), series: m.series?.name || '', seriesId: m.series?.id || '',
    status: m.status || m.result?.text || (st === 'live' ? 'Live' : st === 'upcoming' ? 'Match not started' : 'Match ended'), venue: m.venue?.name || m.venue || '',
    date: String(m.start_time || '').slice(0, 10), time: String(m.start_time || '').slice(0, 19), dateTimeGMT: String(m.start_time || '').slice(0, 19),
    started: st === 'live' || st === 'finished', ended: st === 'finished', women: m.gender === 'women',
    teams: t.map(x => ({ name: x.name || '', short: x.short || String(x.name || '').slice(0, 3).toUpperCase(), img: flagOf(x) })), score: scoreRows(m)
  };
}

// All matches the feed knows (live, upcoming, finished within 30 days) in ONE call.
// Market-based priority (lower = shown first): India first, then T20 formats, then the most-followed competitions.
// The competition tier comes from stream-rank.mjs: IPL/ICC events/big-nation series, then the famous leagues (Big Bash, ILT20,
// SA20, PSL...), then other senior cricket, then youth/A-team/minor (a generic "T20" or "Asia Cup" in a name no longer lifts a small match).
export function priority(m) {
  const names = (m.teams || []).map(t => String(t.name || '')), series = String(m.series?.name || m.series || '');
  const india = names.some(n => /^india( women)?$/i.test(n.trim())), indiaAny = names.some(n => /^india\b/i.test(n.trim()));
  const f = String(m.format || m.type || '').toLowerCase(), t20 = /t20|t10/.test(f), odi = /odi|one day/.test(f);
  const br = baseRank({ teams: m.teams, series, women: m.gender === 'women' || m.women });
  const tier = br <= 12 ? 0 : br <= MAIN_RANK ? 1 : br <= 40 ? 2 : 3;
  return (india ? 0 : indiaAny ? 1 : 2) * 100 + (t20 ? 0 : odi ? 1 : 2) * 10 + tier;
}
export async function liveMatches(fetchImpl) {
  const lim = Math.min(300, Math.max(10, Number(process.env.YORKER_LIST_LIMIT || 80)));
  const as = x => (Array.isArray(x) ? x : x?.matches || []);
  // matches that are live right now come from their own short-cache call, so a match that just started always appears
  const [liveRaw, listRaw] = await Promise.all([call('/matches?state=live&limit=100', 'liveList', fetchImpl).catch(() => null), call(`/matches?limit=${lim}`, 'list', fetchImpl)]);
  const live = as(liveRaw).filter(m => m?.id), liveIds = new Set(live.map(m => m.id)), byId = new Map();
  for (const m of as(listRaw)) if (m?.id) byId.set(m.id, m);
  for (const m of live) byId.set(m.id, { ...(byId.get(m.id) || {}), ...m, state: 'live' });
  let flipped = false;
  for (const m of byId.values()) if (liveRaw && m.state === 'live' && !liveIds.has(m.id)) { m.state = 'finished'; flipped = true; } // old cached "live" that has ended
  if (flipped) cache.delete(`/matches?limit=${lim}`);   // fetch the real final scores on the next refresh
  for (const m of byId.values()) if (m.state === 'finished') finished.add(m.id);
  const ord = { live: 0, upcoming: 1, finished: 2 };
  return [...byId.values()].filter(m => (m.teams || []).length >= 2)
    .sort((a, b) => (ord[a.state] ?? 3) - (ord[b.state] ?? 3)
      // live: priority only; upcoming: today first then later days; finished: latest day first (then priority inside a day)
      || (a.state === 'live' ? 0 : a.state === 'finished' ? String(b.start_time).slice(0, 10).localeCompare(String(a.start_time).slice(0, 10)) : String(a.start_time).slice(0, 10).localeCompare(String(b.start_time).slice(0, 10)))
      || priority(a) - priority(b)
      || (a.state === 'finished' ? String(b.start_time).localeCompare(String(a.start_time)) : String(a.start_time).localeCompare(String(b.start_time))))
    .map(m => ({ ...row(m), prio: priority(m) }));
}
export async function matchInfo(id, fetchImpl) {
  const d = await call(`/matches/${raw(id)}`, 'info', fetchImpl);
  const t = d.toss, tw = typeof t === 'string' ? /^(.*?),\s*elected to (bat|bowl)/i.exec(t) : null, r = row(d);
  return { id: r.id, name: r.name, matchType: r.type, status: r.status, venue: r.venue, date: r.date, dateTimeGMT: r.dateTimeGMT, series: r.series, seriesId: r.seriesId,
    tossWinner: tw ? tw[1] : (t?.winner || t?.team || ''), tossChoice: tw ? tw[2].toLowerCase() : (t?.decision || t?.elected || ''),
    matchWinner: d.result?.winner_team_id ? ((d.teams || []).find(x => x.id === d.result.winner_team_id)?.name || '') : '', note: d.result?.text || d.status || '',
    playerOfMatch: d.player_of_the_match?.name || d.player_of_the_match?.player?.name || '', score: r.score,
    officials: d.officials || null, pointsTable: d.points_table || null };
}
const balls = o => { const [a, b] = String(o || 0).split('.').map(Number); return (a || 0) * 6 + (b || 0); };
export async function scorecard(id, fetchImpl) {
  const [d, info, live] = await Promise.all([call(`/matches/${raw(id)}/scorecard`, 'scorecard', fetchImpl), call(`/matches/${raw(id)}`, 'info', fetchImpl).catch(() => null),
    finished.has(raw(id)) ? null : call(`/matches/${raw(id)}/live`, 'live', fetchImpl).catch(() => null)]);   // /live says who is on strike
  const pn = p => ({ id: p?.id ? 'yk' + p.id : '', name: p?.name || '', img: imgOf(p) });
  const out = {
    score: scoreRows({ ...d, innings: (d.innings || []).map(i => ({ number: i.number, team: i.team?.name, runs: i.runs, wickets: i.wickets, overs: i.overs })) }),
    scorecard: (d.innings || []).map(i => ({
      inning: `${i.team?.name || 'Team'} Inning ${i.number}`, totals: { r: num(i.runs), w: num(i.wickets), o: num(i.overs), rr: num(i.run_rate) },
      extras: i.extras ? { total: num(i.extras.total), b: num(i.extras.byes), lb: num(i.extras.leg_byes), w: num(i.extras.wides), nb: num(i.extras.no_balls), p: num(i.extras.penalty) } : null,
      batting: (i.batting || []).map(b => ({ batsman: pn(b.player), r: num(b.runs), b: num(b.balls), '4s': num(b.fours), '6s': num(b.sixes), sr: num(b.strike_rate),
        'dismissal-text': b.out ? (b.dismissal?.text || b.dismissal?.kind || 'out') : 'not out', dismissal: b.dismissal?.kind || '', bowler: pn(b.dismissal?.bowler), fielder: pn(b.dismissal?.fielders?.[0]) })),
      bowling: (i.bowling || []).map(b => ({ bowler: pn(b.player), o: num(b.overs), m: num(b.maidens), r: num(b.runs), w: num(b.wickets), eco: num(b.economy) || (balls(b.overs) ? +(num(b.runs) * 6 / balls(b.overs)).toFixed(2) : 0) })),
      fow: (i.fall_of_wickets || []).map(f => ({ wicket: num(f.wicket), score: num(f.score), over: f.over, batsman: f.player?.name || '' })),
      partnerships: (i.partnerships || []).map(p => ({ wicket: num(p.wicket), runs: num(p.runs), balls: num(p.balls), batters: (p.batters || []).map(b => ({ name: b.player?.name || '', runs: num(b.runs), balls: num(b.balls) })) })),
      didNotBat: (i.did_not_bat || []).map(pn)
    })),
    status: info ? row(info).status : '',
    live: matchState(live)
  };
  // strike marks: striker = 'S', the other batter at the crease = 'N' (innings in progress only)
  try {
    const bt = Array.isArray(live?.batters) ? live.batters : [], last = out.scorecard[out.scorecard.length - 1];
    if (last && bt.length && live?.state !== 'finished') {
      for (const b of bt) {
        const pid = b.player?.id ? 'yk' + b.player.id : '', row2 = last.batting.find(r => r.batsman?.id === pid);
        if (!row2) continue;
        row2.strike = b.striker ? 'S' : 'N'; if (b.striker) { row2.on = true; last.striker = pid; } else last.nonstriker = pid;
      }
    }
  } catch { /* strike marks are optional */ }
  return out;
}
export async function squad(id, fetchImpl) {
  let d;
  try { d = await call(`/matches/${raw(id)}/squads`, 'info', fetchImpl); } catch { d = null; }
  const teams = d && (Array.isArray(d.teams) ? d.teams : Array.isArray(d) ? d : null);
  if (teams && teams.length) return teams.map(t => ({
    teamName: t.team || t.name || '', shortname: t.short || String(t.team || '').slice(0, 3).toUpperCase(), img: flagOf(t), squadListed: t.squad_listed !== false, playingXiKnown: !!t.playing_xi_known,
    players: (t.players || []).map(p => ({ id: p.id ? 'yk' + p.id : '', name: p.name || 'Player', playerImg: imgOf(p), playing: p.playing !== false,
      role: [p.captain ? 'Captain' : '', p.vice_captain ? 'Vice-captain' : '', p.keeper ? 'Wicketkeeper' : '', ({ batter: 'Batter', bowler: 'Bowler', 'all-rounder': 'All-rounder', allrounder: 'All-rounder' })[p.role] || ''].filter(Boolean).join(' · '),
      overseas: !!p.overseas })) }));
  const m = await call(`/matches/${raw(id)}`, 'info', fetchImpl);
  return (m.squads || []).map(s2 => ({ teamName: s2.team?.name || '', shortname: s2.team?.short || String(s2.team?.name || '').slice(0, 3).toUpperCase(), img: flagOf(s2.team), squadListed: true, playingXiKnown: false,
    players: (s2.players || []).map(p => ({ id: p.id ? 'yk' + p.id : '', name: p.name || 'Player', role: (p.captain ? 'Captain' : '') + (p.wicketkeeper ? (p.captain ? ' · ' : '') + 'Wicketkeeper' : ''), playerImg: imgOf(p), playing: true })) }));
}
// Player profile (born, styles, photo, nationality flag, rankings, career) in the shape the player page already reads.
export async function playerInfo(id, fetchImpl) {
  const p = await call(`/players/${raw(id)}`, 'info', fetchImpl);
  const lines = (a, f) => (Array.isArray(a) ? a : []).slice(0, 12).map(f);
  return { id: 'yk' + p.id, name: p.name || '', role: ({ batter: 'Batter', bowler: 'Bowler', 'all-rounder': 'All-rounder', keeper: 'Wicketkeeper' })[p.role] || p.role || '', battingStyle: p.batting_style || '', bowlingStyle: p.bowling_style || '',
    dateOfBirth: p.born || '', placeOfBirth: p.birth_place || '', country: p.nationality || '', countryFlag: flagOf({ flag: p.nationality_flag }), playerImg: imgOf(p), age: p.age ?? null, height: p.height || '',
    teams: p.teams || [], rankings: lines(p.rankings, r => ({ format: r.format, kind: r.kind, rank: r.rank })),
    stats: [...lines(p.career?.batting, c => ({ fn: 'batting', matchtype: c.format, competition: c.competition, matches: c.matches, innings: c.innings, runs: c.runs, hs: c.highest, avg: c.average, sr: c.strike_rate, hundreds: c['hundreds'], fifties: c['fifties'] })),
      ...lines(p.career?.bowling, c => ({ fn: 'bowling', matchtype: c.format, competition: c.competition, matches: c.matches, innings: c.innings, wickets: c.wickets, avg: c.average, econ: c.economy, best: c.best }))] };
}
// who took the catch / made the stumping or run out, from the provider's scorecard line when its fielder field is empty:
// "c S Hetmyer b H Nawaz", "c †J Inglis b A Zampa", "c & b R Khan", "st †Q de Kock b K Maharaj", "run out (D Miller)"
export function fielderOf(line, bowler) {
  const t = String(line || '').trim();
  if (/^c\s*&\s*b\b/i.test(t)) return String(bowler || t.replace(/^c\s*&\s*b\s*/i, '')).trim();
  const m = t.match(/^(?:c|st)\s+†?\s*(.+?)\s+b\s+/i) || t.match(/^run\s*out\s*\(([^)/]+)/i);
  return m ? m[1].replace(/^†/, '').trim() : '';
}
// what is happening in the match now, from the provider's /live: innings break, review, drinks, timeout, rain, lunch, tea, stumps...
// (none of this is in the ball-by-ball, so the broadcast reads it from here). Same shape for every sport the app adds later.
export function matchState(live) {
  if (!live || typeof live !== 'object') return null;
  const bs = live.ball_status && typeof live.ball_status === 'object' ? live.ball_status : {}, now = live.now && typeof live.now === 'object' ? live.now : {};
  const clip = (v, n = 80) => String(v == null ? '' : v).slice(0, n);
  return { state: clip(live.state, 30), code: clip(bs.code, 40), text: clip(bs.text), brk: !!bs.break, pause: clip(live.pause), event: clip(live.last_ball?.event, 40), status: clip(live.status, 120),
    innings: num(now.innings) || null, team: clip(now.team?.name || now.team, 40), target: num(now.target) || null, need: now.runs_needed != null ? num(now.runs_needed) : null, ballsLeft: now.balls_left != null ? num(now.balls_left) : null };
}
export async function bbb(id, fetchImpl) {
  const d = await call(`/matches/${raw(id)}/commentary?limit=500`, 'commentary', fetchImpl);
  const rows = [];
  for (const l of d.commentary || []) {
    if (l.type !== 'ball') continue;
    const [o, b] = String(l.over || '').split('.').map(Number); if (!isFinite(o) || !isFinite(b) || !l.innings) continue;
    const v = String(l.value || ''), wide = /wd/i.test(v) || l.extra === 'wide', nb = /nb/i.test(v) || l.extra === 'no_ball', xt = /lb/i.test(v) ? 'lb' : /^[0-9]*b$/i.test(v) ? 'b' : '';
    rows.push({ id: l.id, inning: l.innings, over: o, ball: b, runs: num(l.runs), ...(wide ? {} : { bruns: xt || nb ? 0 : num(l.runs) }), wide, noball: nb, ...(xt ? { xtype: xt } : {}),
      wicket: !!l.wicket, ...(l.wicket ? { out: l.dismissal?.batter?.name || l.dismissal?.batter || l.batter || '', kind: l.dismissal?.kind || l.dismissal?.how || '', fielder: l.dismissal?.fielder?.name || l.dismissal?.fielder || fielderOf(l.dismissal?.scorecard, l.bowler), dtext: String(l.dismissal?.scorecard || '').slice(0, 80) } : {}),
      four: !!l.four, six: !!l.six, batsman: l.batter || '', bowler: l.bowler || '', commentary: '', event: l.text || '', score: l.score || '', ...(l.team ? { team: l.team } : {}) });
  }
  return rows.reverse();   // feed is newest first; the app wants oldest first
}

// Read-only pass-through of provider tables (rankings, series, points tables) so the app can show them in its own style. Whitelisted paths only.
const OPEN = /^(\/(rankings|series)(\/[a-z0-9_-]{1,60}){0,3}|\/matches\/m[a-z0-9]{3,40}\/(live|scorecard|commentary))(\?[a-z0-9=&_,.-]{0,120})?$/i;
// every match of one series (live, upcoming and finished), in the same shape as the main list: feeds fixtures, results and the computed table
export async function seriesMatches(id, fetchImpl) {
  if (!/^s[a-z0-9]{3,40}$/i.test(String(id || ''))) throw new Error('BAD_PATH');
  const r = await call(`/series/${id}/matches`, 'list', fetchImpl);
  return (Array.isArray(r) ? r : r?.matches || []).filter(m => m?.id && (m.teams || []).length >= 2).map(m => row(m));
}
export const isOpenPath = p => OPEN.test(String(p || ''));
export async function openData(p, fetchImpl) { if (!isOpenPath(p)) throw new Error('BAD_PATH'); return call(p, 'info', fetchImpl); }
