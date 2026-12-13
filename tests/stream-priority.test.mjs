// Main-market matches (Big Bash, ILT20, India...) must go live on YouTube ahead of small matches, and the YouTube
// daily quota must never be used up by small matches before a main match needs its live.
// Rows below are the real live list of 12 Dec 2026 (ILT20 Desert Vipers v Abu Dhabi Knight Riders live, Oman D20 live,
// Big Bash opener earlier in the day), trimmed to the fields the planner reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawRank, isMain, baseRank } from '../stream-rank.mjs';
import { createYtPlanner } from '../yt-planner.mjs';
import { priority } from '../yorker-provider.mjs';

const T = (a, b) => [{ name: a }, { name: b }];
const now = Date.now(), iso = d => new Date(now + d).toISOString().slice(0, 19);
const LIVE = [
  { id: 'saw-indw', name: 'South Africa Women vs India Women', series: 'India Women tour of South Africa 2026', type: 'test', started: true, ended: false, women: true, teams: T('South Africa Women', 'India Women'), dateTimeGMT: iso(-3 * 864e5), prio: 21 },
  { id: 'ilt20', name: 'Desert Vipers vs Abu Dhabi Knight Riders', series: 'International League T20 2026', type: 't20', started: true, ended: false, teams: T('Desert Vipers', 'Abu Dhabi Knight Riders'), dateTimeGMT: iso(-20 * 6e4), prio: 200 },
  { id: 'oman', name: 'Mustafa Fragrance Strikers vs Royal Oman Stallions', series: 'Oman D20 League 2026', type: 't20', started: true, ended: false, teams: T('Mustafa Fragrance Strikers', 'Royal Oman Stallions'), dateTimeGMT: iso(-5 * 6e4), prio: 202 },
  { id: 'u19w', name: 'Bangladesh U19-Women vs Sri Lanka U19-Women', series: 'Women s U19 Asia Cup 2026', type: 't20', started: true, ended: false, teams: T('Bangladesh U19-Women', 'Sri Lanka U19-Women'), dateTimeGMT: iso(-60 * 6e4), prio: 200 },
  { id: 'gelephu', name: 'Nepal A vs Bhutan', series: "Gelephu Men's T20I Series 2026", type: 't20', started: true, ended: false, teams: T('Nepal A', 'Bhutan'), dateTimeGMT: iso(-30 * 6e4), prio: 200 },
  { id: 'ausnz', name: 'Australia vs New Zealand', series: 'New Zealand tour of Australia 2026-27', type: 'test', started: true, ended: false, teams: T('Australia', 'New Zealand'), dateTimeGMT: iso(-3 * 864e5), prio: 221 },
  { id: 'ea-saa', name: 'England A vs South Africa A', series: 'England A tour of South Africa 2026', type: 'test', started: true, ended: false, teams: T('England A', 'South Africa A'), dateTimeGMT: iso(-2 * 864e5), prio: 221 },
];
const BBL = { id: 'bbl', name: 'Melbourne Renegades vs Perth Scorchers', series: 'Big Bash League 2026-27', type: 't20', started: true, ended: false, teams: T('Melbourne Renegades', 'Perth Scorchers'), dateTimeGMT: iso(-10 * 6e4), prio: 201 };
const UPCOMING = [
  { id: 'up-ilt', name: 'Dubai Capitals vs MI Emirates', series: 'International League T20 2026', type: 't20', started: false, ended: false, teams: T('Dubai Capitals', 'MI Emirates'), dateTimeGMT: iso(19 * 36e5) },
  { id: 'up-indsl', name: 'India vs Sri Lanka', series: 'Sri Lanka tour of India 2026', type: 'odi', started: false, ended: false, teams: T('India', 'Sri Lanka'), dateTimeGMT: iso(18 * 36e5) },
  { id: 'up-small', name: 'Indonesia vs Cambodia', series: 'Cambodia tour of Indonesia 2026', type: 't20', started: false, ended: false, teams: T('Indonesia', 'Cambodia'), dateTimeGMT: iso(2 * 36e5) },
  { id: 'up-tbc', name: 'Team 1 (TBC) vs Team 2 (TBC)', series: "Gelephu Men's T20I Series 2026", type: 't20', started: false, ended: false, teams: T('Team 1 (TBC)', 'Team 2 (TBC)'), dateTimeGMT: iso(3 * 36e5) },
];

test('draw rank: famous leagues and big nations ahead of associate, youth and A-team cricket', () => {
  const r = Object.fromEntries([...LIVE, BBL].map(m => [m.id, drawRank(m)]));
  assert.ok(r.ilt20 < r.oman && r.ilt20 < r.gelephu && r.ilt20 < r.u19w, 'ILT20 ahead of Oman D20 / Gelephu / U19');
  assert.ok(r.bbl < r.u19w && r.bbl < r.oman, 'Big Bash ahead of U19 Asia Cup and Oman D20');
  for (const id of ['ilt20', 'ausnz', 'saw-indw']) assert.equal(isMain([...LIVE, BBL].find(m => m.id === id)), true, id + ' is a main match');
  assert.equal(isMain(BBL), true);
  for (const id of ['oman', 'u19w', 'gelephu', 'ea-saa']) assert.equal(isMain(LIVE.find(m => m.id === id)), false, id + ' is a small match');
  // ICC qualifiers between associates are not ICC main events
  assert.equal(isMain({ teams: T('Uganda', 'Kuwait'), series: 'Men s Cricket World Cup Qualifier Playoff 2026', type: 'odi' }), false);
  assert.equal(isMain({ teams: T('India', 'Pakistan'), series: 'ICC Champions Trophy 2027', type: 'odi' }), true);
  assert.equal(baseRank({ teams: T('Mumbai Indians', 'Chennai Super Kings'), series: 'Indian Premier League 2027' }) <= 8, true);
});

test('app list order: a generic "T20" or "Asia Cup" in the name no longer lifts a small match above Big Bash / ILT20', () => {
  const p = m => priority({ ...m, format: m.type, series: { name: m.series } });
  assert.ok(p(LIVE[1]) < p(LIVE[2]), 'ILT20 before Oman D20');
  assert.ok(p(LIVE[1]) < p(LIVE[4]), 'ILT20 before Gelephu T20I');
  assert.ok(p(BBL) < p(LIVE[3]), 'Big Bash before Women U19 Asia Cup');
  assert.ok(p(UPCOMING[1]) < p(LIVE[1]), 'India still first');
});

function planner({ list, units = 0, made = 0, boxes = { b1: 1 } } = {}) {
  const calls = [];
  const db = { ytPlan: { items: {}, qDay: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }), units, madeDay: new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10), made }, ytBoxes: {} };
  for (const [k, cap] of Object.entries(boxes)) db.ytBoxes[k] = { ts: Date.now(), cap };
  let n = 0;
  globalThis.fetch = async (url, o = {}) => {
    calls.push([o.method || 'GET', String(url)]);
    const id = 'x' + (++n), u = String(url);
    const body = /liveStreams/.test(u) ? { id, cdn: { ingestionInfo: { ingestionAddress: 'rtmp://a', streamName: 'k' + id } } } : /liveBroadcasts\?part=status/.test(u) ? { items: [{ status: { lifeCycleStatus: 'ready' } }] } : { id };
    return { ok: true, status: 200, json: async () => body };
  };
  const P = createYtPlanner({ db: () => db, save() {}, env: {}, accessToken: async () => 'tok', liveMatches: async () => ({ matches: list }), streamerAlive: () => true, base: 'https://example.invalid' });
  return { P, db, calls };
}

test('the first box streams the main match: ILT20 now, Big Bash ahead of the U19 match', async () => {
  let { P } = planner({ list: LIVE });
  let pairs = P.orderedPairs(LIVE).map(([m, l]) => m.id + '|' + l);
  assert.equal(pairs[0], 'ilt20|hi');
  assert.ok(pairs.every(k => k.endsWith('|hi')), 'every live is Hindi: ' + pairs.join(' '));
  assert.equal(new Set(pairs.map(k => k.split('|')[0])).size, pairs.length, 'each match only once');
  assert.ok(pairs.indexOf('ilt20|hi') < pairs.indexOf('oman|hi'), 'main match before small matches');
  assert.ok(pairs.indexOf('ausnz|hi') < pairs.indexOf('oman|hi'), 'a main Test before small T20s');
  assert.equal((await P.assign('b1', 1))[0].id, 'ilt20');
  const day = [...LIVE.filter(m => m.id !== 'ilt20'), BBL];
  ({ P } = planner({ list: day }));
  assert.equal(P.orderedPairs(day)[0][0].id, 'bbl');
});

test('upcoming lives are listed ahead only for main matches (never small or TBC matches)', () => {
  const list = [...LIVE, ...UPCOMING];
  const { P } = planner({ list });
  const ids = P.wanted(list).map(([m]) => m.id);
  assert.ok(ids.includes('up-ilt') && ids.includes('up-indsl'));
  assert.ok(!ids.includes('up-small') && !ids.includes('up-tbc'));
});

test('quota: small matches stop at the reserve, a main match still gets its live', async () => {
  const list = [...LIVE];
  const { P } = planner({ list, units: 10000 - 3000 - 100 });   // just under the reserve kept for main matches
  assert.match(P.mayCreate(LIVE[2]), /kept for main matches/);
  assert.equal(P.mayCreate(LIVE[1]), '');
  await assert.rejects(P.slot('oman', 'hi'), /kept for main matches/);
  const it = await P.slot('ilt20', 'hi');
  assert.ok(it.broadcast && it.target);
  const again = await P.slot('ilt20', 'en');   // an old box asking for English gets the same Hindi live, never a second one
  assert.equal(again.broadcast, it.broadcast); assert.equal(again.lang, 'hi');
  // small-match daily count does not block a main match
  const q = planner({ list, made: 99 });
  assert.match(q.P.mayCreate(LIVE[2]), /small matches/);
  assert.equal(q.P.mayCreate(LIVE[1]), '');
});

test('quota used up: a 403 stops further calls until the new Pacific day', async () => {
  const { P, db } = planner({ list: LIVE });
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'User requests exceed the rate limit.', errors: [{ reason: 'rateLimitExceeded' }] } }) });
  await assert.rejects(P.slot('ilt20', 'hi'), /403/);
  assert.equal(db.ytPlan.qBlocked, true);
  assert.match(P.mayCreate(LIVE[1]), /used up/);
  assert.equal(P.status().quota.usedUp, true);
});

test('a planned live that was tidied away is made again, not handed to the streamer dead', async () => {
  const { P, db } = planner({ list: LIVE });
  db.ytPlan.items['ilt20|hi'] = { id: 'ilt20', lang: 'hi', broadcast: 'old', target: 'rtmp://dead', start: new Date().toISOString(), ytDeleted: true };
  const it = await P.slot('ilt20', 'hi');
  assert.notEqual(it.broadcast, 'old');
});

test('tidy never deletes a main match live that is still to come, and units are counted', async () => {
  const list = [...LIVE, ...UPCOMING];
  const { P, db, calls } = planner({ list, boxes: {} });
  db.ytPlan.items['up-ilt|hi'] = { id: 'up-ilt', lang: 'hi', broadcast: 'keep', start: new Date(Date.now() + 19 * 36e5).toISOString() };
  db.ytPlan.items['up-small|en'] = { id: 'up-small', lang: 'en', broadcast: 'drop', start: new Date(Date.now() + 2 * 36e5).toISOString() };
  await P.tick();
  assert.ok(!calls.some(([m, u]) => m === 'DELETE' && /id=keep/.test(u)), 'main match live kept');
  assert.ok(calls.some(([m, u]) => m === 'DELETE' && /id=drop/.test(u)), 'small match live tidied');
  assert.ok(db.ytPlan.units > 0);
});

test('a league match sent with only team names (no series) still counts as a main match', () => {
  const bbl = { teams: [{ name: 'Brisbane Heat' }, { name: 'Sydney Sixers' }], type: 't20' };
  const ilt = { teams: [{ name: 'Dubai Capitals' }, { name: 'MI Emirates' }], type: 't20' };
  const club = { teams: [{ name: 'Brisbane Heat' }, { name: 'Oman' }], type: 't20' };
  assert.equal(baseRank(bbl), 16); assert.ok(isMain(bbl));
  assert.equal(baseRank(ilt), 16); assert.ok(isMain(ilt));
  assert.equal(baseRank(club), 40); assert.ok(!isMain(club));
});

test('quota used up: a match that already has an English live streams on it (in Hindi), no new live is needed', async () => {
  const { P, db, calls } = planner({ list: LIVE, units: 10000 });
  db.ytPlan.qBlocked = true;   // YouTube quota used up for the day (13 Dec 2026, West Indies Women v Pakistan Women)
  db.ytPlan.items['oman|en'] = { id: 'oman', lang: 'en', broadcast: 'enlive', target: 'rtmp://a/en', start: new Date().toISOString() };
  const it = await P.slot('oman', 'hi');
  assert.equal(it.broadcast, 'enlive', 'the planned English live is reused');
  assert.equal(it.aired, true);
  assert.ok(!calls.some(([m, u]) => m === 'POST' && /liveBroadcasts\?/.test(u)), 'no new live made');
  // the planner never makes a second (Hindi) live for that match, and never sweeps the reused one away
  db.ytPlan.qBlocked = false; db.ytPlan.units = 0; calls.length = 0;
  db.ytPlan.items['ilt20|en'] = { id: 'ilt20', lang: 'en', broadcast: 'ilt-en', target: 'rtmp://a/ilt', start: new Date().toISOString() };
  await P.tick();
  assert.ok(!db.ytPlan.items['ilt20|hi'], 'no Hindi copy made for a match that has its one live');
  assert.ok(!calls.some(([m, u]) => m === 'DELETE' && /id=ilt-en/.test(u)), 'the English live of a wanted match stays');
  assert.equal((await P.slot('ilt20', 'hi')).broadcast, 'ilt-en');
});
