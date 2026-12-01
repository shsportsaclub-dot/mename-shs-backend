// Cricket Score API as a match provider for the app (same shapes the app reads from CricketData/Sportmonks).
// Honest limits of the TEST key: live score, batters, bowler and ball-by-ball commentary only. Full scorecard,
// squads/playing XI, fixtures and player profiles are not available here, so those return nothing instead of guesses.
import { yorker } from './yorker-score.mjs';
const ids = () => String(process.env.YORKER_MATCH_IDS || '36377690').split(',').map(s => s.trim()).filter(x => /^[0-9]{1,20}$/.test(x));
const num = x => (isFinite(+x) ? +x : 0);
export const isYk = id => /^yk[0-9]{1,20}$/.test(String(id || ''));
const raw = id => String(id).replace(/^yk/, '');
function scoreRows(d) {
  const rows = [];
  for (const t of d.teams || []) for (const i of t.innings || []) {
    const [r, w] = String(i.score || '').split('/');
    rows.push({ n: num(i.number) || rows.length + 1, inning: `${t.name} Inning ${num(i.number) || 1}`, r: num(r), w: w === undefined ? 10 : num(w), o: num(i.overs) });
  }
  return rows.sort((a, b) => a.n - b.n).map(({ n, ...x }) => x);
}
function row(d, id) {
  const t = d.teams || [], live = d.state === 'live', fin = d.state === 'final';
  return {
    id: 'yk' + id, name: `${t[0]?.name || 'Home'} vs ${t[1]?.name || 'Away'}`, type: String(d.format || '').toLowerCase(),
    status: d.status || (live ? 'Live' : ''), venue: '', date: String(d.updated_at || '').slice(0, 10), time: String(d.updated_at || '').slice(0, 19),
    started: live || fin, ended: fin, teams: t.map(x => ({ name: x.name || '', short: x.short || String(x.name || '').slice(0, 3).toUpperCase(), img: '' })), score: scoreRows(d)
  };
}
export async function liveMatches(fetchImpl) {
  const out = [];
  for (const id of ids()) { const [s, d] = await yorker('score', id, fetchImpl); if (s === 200 && d.teams?.length >= 2) out.push(row(d, id)); }
  return out;
}
export async function matchInfo(id, fetchImpl) {
  const [s, d] = await yorker('score', raw(id), fetchImpl); if (s !== 200) throw new Error(d.error || 'No score');
  const m = /^(.*?),\s*elected to (bat|bowl)/i.exec(d.toss || ''), win = (d.teams || []).find(t => t.winner);
  const r = row(d, raw(id));
  return { id: r.id, name: r.name, matchType: r.type, status: r.status, venue: '', dateTimeGMT: r.time, tossWinner: m ? m[1] : '', tossChoice: m ? m[2].toLowerCase() : '', matchWinner: win ? win.name : '', note: d.status || '', score: r.score };
}
// Only the two batters at the crease and the current bowler are known on the test key; the page must not show them as a full card.
export async function scorecard(id, fetchImpl) {
  const [s, d] = await yorker('score', raw(id), fetchImpl); if (s !== 200) throw new Error(d.error || 'No score');
  const bat = (d.teams || []).find(t => t.batting) || (d.teams || [])[0] || {}, n = (bat.innings || []).at(-1)?.number || 1;
  return {
    score: scoreRows(d), partial: true, note: 'Live board only: the full scorecard needs the full data plan',
    scorecard: [{ inning: `${bat.name} Inning ${n}`,
      batting: (d.batters || []).map(b => ({ batsman: { id: '', name: b.name }, r: num(b.runs), b: num(b.balls), '4s': 0, '6s': 0, sr: num(b.balls) ? +(num(b.runs) * 100 / num(b.balls)).toFixed(2) : 0, 'dismissal-text': 'batting' })),
      bowling: d.bowler?.name ? [{ bowler: { id: '', name: d.bowler.name }, o: num(d.bowler.overs), m: num(d.bowler.maidens), r: num(d.bowler.runs), w: num(d.bowler.wickets), eco: (() => { const [a, c] = String(d.bowler.overs || 0).split('.').map(Number); const balls = (a || 0) * 6 + (c || 0); return balls ? +(num(d.bowler.runs) * 6 / balls).toFixed(2) : 0; })() }] : [] }]
  };
}
export const squad = async () => [];
export async function bbb(id, fetchImpl) {
  const [s, d] = await yorker('commentary', raw(id), fetchImpl); if (s !== 200) throw new Error(d.error || 'No commentary');
  const rows = [];
  for (const l of d.lines || []) {
    if (l.type !== 'ball') continue;
    const [o, b] = String(l.over || '').split('.').map(Number); if (!isFinite(o) || !isFinite(b) || !l.innings) continue;
    const v = String(l.value || ''), wide = /wd/i.test(v), nb = /nb/i.test(v), xt = /lb/i.test(v) ? 'lb' : /^[0-9]*b$/i.test(v) ? 'b' : '';
    rows.push({ id: l.id, inning: l.innings, over: o, ball: b, runs: num(l.runs), ...(wide ? {} : { bruns: xt || nb ? 0 : num(l.runs) }), wide, noball: nb, ...(xt ? { xtype: xt } : {}),
      wicket: !!l.wicket, ...(l.wicket ? { out: l.dismissal?.batter || l.batter || '', kind: l.dismissal?.how || '', fielder: l.dismissal?.fielder || '' } : {}),
      batsman: l.batter || '', bowler: l.bowler || '', commentary: l.text || '', event: l.text || '' });
  }
  return rows.reverse();   // oldest first, like the other providers
}
