import test from 'node:test';
import assert from 'node:assert/strict';
process.env.YORKER_API_KEY = ' "k" ';
const P = await import('../yorker-provider.mjs');
const T = [{ id: 'ta', name: 'South Africa A', short: 'SA-A' }, { id: 'tb', name: 'England A', short: 'ENG-A' }];
const item = { id: 'mabc123', state: 'live', format: 'One Day', format_group: 'one-day', gender: 'men', series: { name: 'ENG-A tour' }, venue: 'City Oval', start_time: '2026-12-01T07:30:01.000Z', teams: T, status: 'x', innings: [{ number: 1, team_id: 'ta', runs: 282, wickets: 6, overs: '50.0' }, { number: 2, team_id: 'tb', runs: 52, wickets: 2, overs: '9.1' }] };
const pl = id => ({ id, name: 'P ' + id });
const routes = {
  '/matches?limit=80': [item, { ...item, id: 'mold', state: 'finished' }],
  '/matches/mabc123': { ...item, venue: { name: 'City Oval' }, toss: null, squads: [{ team: T[0], players: [{ ...pl('p1'), captain: true, wicketkeeper: false }] }] },
  '/matches/mabc123/scorecard': { innings: [{ number: 1, team: T[0], runs: 282, wickets: 6, overs: '50.0', run_rate: 5.6, extras: { total: 15, byes: 0, leg_byes: 2, wides: 11, no_balls: 2, penalty: 0 },
    batting: [{ player: pl('p1'), runs: 47, balls: 58, fours: 3, sixes: 3, strike_rate: 81, out: true, dismissal: { kind: 'caught', text: 'c X b Y', bowler: pl('p9'), fielders: [pl('p8')] } }],
    bowling: [{ player: pl('p9'), overs: '8.0', maidens: 0, runs: 46, wickets: 1, economy: 5.75 }], fall_of_wickets: [{ wicket: 1, score: 26, over: '3.6', player: pl('p1') }], partnerships: [], did_not_bat: [pl('p7')] }] },
  '/matches/mabc123/commentary?limit=500': { commentary: [{ id: '2.8.6', type: 'ball', innings: 2, over: '8.6', text: 'dot', runs: 0, value: '0', wicket: false, batter: 'B', bowler: 'C' }, { id: '2.8.5', type: 'ball', innings: 2, over: '8.5', text: 'FOUR', runs: 4, value: '4', four: true }, { id: '2.9.0', type: 'over', innings: 2, over: '9.0', text: 'End' }] }
};
routes['/matches/mabc123/squads'] = { teams: [{ team_id: 'ta', team: 'South Africa A', short: 'SA-A', flag: { code: 'za', url: 'https://score.yorker99.com/assets/flag-za.svg' }, squad_listed: true, playing_xi_known: true,
  players: [{ id: 'p1', name: 'Modiri Litheko', role: 'batter', captain: true, keeper: false, playing: true, photo: { url: 'https://img/x.jpg', credit: 'A. Person', license: 'CC BY 4.0', license_url: 'https://cc/by', kind: 'library' }, avatar: { url: '/assets/avatar-batter.svg' } },
    { id: 'p2', name: 'No Photo', role: 'bowler', keeper: false, playing: false, photo: null, avatar: { url: '/assets/avatar-bowler.svg' } }] }] };
routes['/players/p1'] = { id: 'p1', name: 'Modiri Litheko', role: 'batter', born: '1999-01-01', birth_place: 'Durban', nationality: 'South Africa', nationality_flag: { code: 'za', url: '/assets/flag-za.svg' }, batting_style: 'Right-hand bat', photo: null, avatar: { url: '/assets/avatar-batter.svg' }, rankings: [{ format: 'T20', kind: 'batting', rank: 9 }], career: { batting: [{ competition: 'ODI', format: 'ODI', matches: 5, innings: 5, runs: 120, highest: 60, average: 24, strike_rate: 88 }] } };
const f = async u => { const p = String(u).replace('https://score.yorker99.com/v1', ''); assert.ok(routes[p], 'unexpected ' + p); return { ok: true, status: 200, json: async () => ({ ok: true, data: routes[p], meta: { quota: { limit: 1000, used: 3, remaining: 997 } } }) }; };
test('isYk', () => { assert.ok(P.isYk('ykmabc123')); assert.ok(!P.isYk('yk')); assert.ok(!P.isYk('abc')); assert.ok(!P.isYk('yk1;x')); });
test('list: live first, app shape', async () => { const m = await P.liveMatches(f); assert.equal(m[0].id, 'ykmabc123'); assert.equal(m[0].type, 'odi'); assert.equal(m[0].started, true); assert.equal(m[1].ended, true); assert.equal(m[0].score[1].r, 52); assert.equal(m[0].name, 'South Africa A vs England A'); });
test('scorecard full', async () => { const s = await P.scorecard('ykmabc123', f); const i = s.scorecard[0]; assert.equal(i.batting[0]['4s'], 3); assert.equal(i.batting[0].bowler.name, 'P p9'); assert.equal(i.bowling[0].eco, 5.75); assert.equal(i.fow[0].score, 26); assert.equal(i.extras.w, 11); });
test('squad + info', async () => { const q = await P.squad('ykmabc123', f); assert.equal(q[0].players[0].role, 'Captain · Batter'); const i = await P.matchInfo('ykmabc123', f); assert.equal(i.venue, 'City Oval'); });
test('bbb oldest first, balls only', async () => { const b = await P.bbb('ykmabc123', f); assert.equal(b.length, 2); assert.equal(b[0].ball, 5); assert.equal(b[1].over, 8); assert.equal(b[0].four, true); });
test('BUSY (503) is retried once and then answered', async () => {
  let n = 0;
  const f2 = async u => /state=live/.test(u) ? { ok: true, status: 200, json: async () => ({ ok: true, data: [], meta: {} }) } : (++n < 2 ? { ok: false, status: 503, json: async () => ({ ok: false, error: { code: 'BUSY' } }) } : { ok: true, status: 200, json: async () => ({ ok: true, data: [item], meta: {} }) });
  process.env.YORKER_LIST_LIMIT = '81'; const m = await P.liveMatches(f2); assert.equal(m.length, 1); assert.equal(n, 2);
});
test('finished match answers are kept for hours: one call, however many viewers', async () => {
  let calls = 0;
  const f3 = async u => { calls++; const p = String(u).replace('https://score.yorker99.com/v1', ''); return { ok: true, status: 200, json: async () => ({ ok: true, data: p.startsWith('/matches?') ? [{ ...item, id: 'mdone9', state: 'finished' }] : routes['/matches/mabc123/scorecard'], meta: {} }) }; };
  process.env.YORKER_LIST_LIMIT = '82';
  await P.liveMatches(f3);
  const before = calls;
  for (let i = 0; i < 50; i++) await P.scorecard('ykmdone9', f3);
  assert.ok(calls - before <= 2, 'calls after list: ' + (calls - before));   // scorecard + info once each, not 50 times
});

test('squads endpoint: XI flags, photos with credit, avatars, flag as team logo', async () => {
  const q = await P.squad('ykmabc123', f);
  assert.equal(q[0].img, 'https://score.yorker99.com/assets/flag-za.svg'); assert.equal(q[0].playingXiKnown, true);
  assert.equal(q[0].players[0].playerImg, 'https://img/x.jpg'); assert.equal(q[0].players[0].role, 'Captain · Batter'); assert.equal(q[0].players[0].id, 'ykp1');
  assert.equal(q[0].players[1].playing, false); assert.equal(q[0].players[1].playerImg, 'https://score.yorker99.com/assets/avatar-bowler.svg');
  assert.ok(P.photoCredits().some(([n, c]) => n === 'Modiri Litheko' && c.license === 'CC BY 4.0'));
});
test('player profile in the shape the app reads', async () => {
  const p = await P.playerInfo('ykp1', f);
  assert.equal(p.dateOfBirth, '1999-01-01'); assert.equal(p.battingStyle, 'Right-hand bat'); assert.equal(p.country, 'South Africa'); assert.equal(p.rankings[0].rank, 9); assert.equal(p.stats[0].runs, 120);
  assert.equal(p.playerImg, 'https://score.yorker99.com/assets/avatar-batter.svg');
});

test('provider-live matches always appear; India first, then T20, then big competitions', async () => {
  const mk = (id, state, teams, format, series) => ({ id, state, format, series: { name: series }, gender: 'men', venue: { name: 'V' }, start_time: '2026-12-02T05:00:00.000Z', teams: teams.map((n, i) => ({ id: id + i, name: n })), innings: [] });
  const live = [mk('mnew1', 'live', ['Rajasthan', 'Andhra'], 'T20', 'Syed Mushtaq Ali Trophy'), mk('mind1', 'live', ['India', 'Australia'], 'ODI', 'Australia tour of India'), mk('mt20', 'live', ['Sydney Sixers', 'Perth Scorchers'], 'T20', 'Big Bash League'), mk('mtest', 'live', ['Pakistan', 'Sri Lanka'], 'Test', 'Pakistan v Sri Lanka')];
  const list = [mk('mind1', 'upcoming', ['India', 'Australia'], 'ODI', 'Australia tour of India'), mk('mgone', 'live', ['X', 'Y'], 'T20', 'Old cup')];
  const f4 = async u => ({ ok: true, status: 200, json: async () => ({ ok: true, data: /state=live/.test(u) ? live : list, meta: {} }) });
  process.env.YORKER_LIST_LIMIT = '83'; P.resetCache();
  const m = await P.liveMatches(f4);
  const ids = m.map(x => x.id);
  assert.equal(ids[0], 'ykmind1');            // India first even though ODI
  assert.ok(ids.indexOf('ykmt20') < ids.indexOf('ykmtest'));   // T20 before Test
  assert.ok(ids.indexOf('ykmt20') < ids.indexOf('ykmnew1'));   // big league before a domestic cup
  assert.equal(m.find(x => x.id === 'ykmnew1').started, true); // live at provider => live in the app
  assert.equal(m.find(x => x.id === 'ykmgone').ended, false);  // missing from live projection does not prove a result
});
test('scorecard marks striker / non-striker from /live', async () => {
  P.resetCache();
  const R = {
    '/matches/mlive77/scorecard': { innings: [{ number: 1, team: T[0], runs: 40, wickets: 0, overs: '5.0', batting: [{ player: pl('p1'), runs: 20, balls: 12, out: false }, { player: pl('p2'), runs: 20, balls: 14, out: false }], bowling: [] }] },
    '/matches/mlive77': { ...item, id: 'mlive77' },
    '/matches/mlive77/live': { state: 'live', batters: [{ player: { id: 'p1' }, striker: true }, { player: { id: 'p2' }, striker: false }] } };
  const g = async u => { const p = String(u).replace('https://score.yorker99.com/v1', ''); return { ok: true, status: 200, json: async () => ({ ok: true, data: R[p], meta: {} }) }; };
  const sc = await P.scorecard('ykmlive77', g), last = sc.scorecard.at(-1);
  assert.equal(last.batting[0].strike, 'S'); assert.equal(last.batting[0].on, true); assert.equal(last.batting[1].strike, 'N');
  assert.equal(last.striker, 'ykp1'); assert.equal(last.nonstriker, 'ykp2');
});
