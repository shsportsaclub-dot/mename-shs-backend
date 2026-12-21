// YouTube lives: one per match, reused after a restart, and the app's own lives that never went on air are deleted
// after the grace time. Runs against a fake YouTube Data API (no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createYtPlanner, refLine, readRef, matchFp, isOldAppLive, neverAired } from '../yt-planner.mjs';

const T0 = Date.parse('2026-12-12T12:00:00Z');

function fakeYouTube(clock) {
  const yt = { b: new Map(), s: new Map(), n: 0, calls: [], failBind: false };
  yt.fetch = async (url, opt = {}) => {
    const u = new URL(url), p = u.pathname.replace('/youtube/v3/', '').replace('/upload', ''), q = u.searchParams, m = opt.method || 'GET';
    yt.calls.push(m + ' ' + p);
    const ok = j => new Response(JSON.stringify(j), { status: 200, headers: { 'content-type': 'application/json' } });
    const no = (c, msg) => new Response(JSON.stringify({ error: { message: msg } }), { status: c });
    const body = opt.body && typeof opt.body === 'string' ? JSON.parse(opt.body) : {};
    if (p === 'liveStreams' && m === 'POST') { const id = 'S' + (++yt.n); const s = { id, cdn: { ingestionInfo: { ingestionAddress: 'rtmp://a.rtmp.youtube.com/live2', streamName: 'key-' + id } } }; yt.s.set(id, s); return ok(s); }
    if (p === 'liveStreams' && m === 'GET') return ok({ items: [yt.s.get(q.get('id'))].filter(Boolean) });
    if (p === 'liveStreams' && m === 'DELETE') { yt.s.delete(q.get('id')); return new Response(null, { status: 204 }); }
    if (p === 'liveBroadcasts' && m === 'POST') { const id = 'B' + String(++yt.n).padStart(9, '0'); const b = { id, snippet: { ...body.snippet, publishedAt: new Date(clock()).toISOString() }, status: { lifeCycleStatus: 'created', recordingStatus: 'notRecording' }, contentDetails: {} }; yt.b.set(id, b); return ok(b); }
    if (p === 'liveBroadcasts/bind') { if (yt.failBind) return no(500, 'bind failed'); const b = yt.b.get(q.get('id')); b.contentDetails.boundStreamId = q.get('streamId'); b.status.lifeCycleStatus = 'ready'; return ok({ id: b.id }); }
    if (p === 'liveBroadcasts' && m === 'DELETE') { const b = yt.b.get(q.get('id')); if (!b) return no(404, 'not found'); if (!/created|ready/.test(b.status.lifeCycleStatus)) return no(403, 'liveBroadcastDeletionNotAllowed'); yt.b.delete(b.id); return new Response(null, { status: 204 }); }
    if (p === 'liveBroadcasts' && m === 'GET') {
      if (q.get('id')) return ok({ items: [yt.b.get(q.get('id'))].filter(Boolean) });
      assert.equal(q.get('broadcastStatus'), 'upcoming');
      assert.equal(q.get('mine'), null, 'exactly one filter per request');
      const all = [...yt.b.values()].filter(b => /created|ready|testing/.test(b.status.lifeCycleStatus));
      const from = +(q.get('pageToken') || 0), size = +q.get('maxResults');
      assert.ok(size <= 50);
      return ok({ items: all.slice(from, from + size), nextPageToken: from + size < all.length ? String(from + size) : undefined });
    }
    if (p === 'videos' && m === 'PUT') return ok({});
    if (p === 'thumbnails/set') return ok({});
    return no(400, 'unexpected ' + m + ' ' + p);
  };
  return yt;
}

const match = (id, a, b, start, extra = {}) => ({ id, name: `${a} vs ${b}`, teams: [{ name: a }, { name: b }], dateTimeGMT: new Date(start).toISOString().slice(0, 19), type: 't20', series: 'Test Series', ...extra });

function planner({ yt, clock, db = { v: {} }, matches, alive = () => true, env = {} }) {
  return createYtPlanner({ db: () => db.v, save: () => {}, env: { YT_PRIVACY: 'public', ...env }, accessToken: async () => 'tok', liveMatches: async () => ({ matches: matches() }),
    background: async () => null, art: async () => null, base: 'https://app.example', streamerAlive: alive, fetchImpl: yt.fetch, now: clock });
}
const upcomingIds = yt => [...yt.b.values()].filter(b => /created|ready/.test(b.status.lifeCycleStatus)).map(b => b.id);

test('one live per match: a restart (lost database) reuses the live instead of listing the match again', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  const ms = [match('m1', 'India Women', 'Australia Women', T0 + 3 * 36e5)];   // a main match: listed ahead
  await planner({ yt, clock, matches: () => ms }).tick();
  assert.equal(upcomingIds(yt).length, 1);
  const b = yt.b.values().next().value;
  assert.deepEqual(readRef(b), { id: 'm1', fp: matchFp(ms[0]), lang: 'hi' });
  for (let i = 0; i < 4; i++) { now += 10 * 60e3; await planner({ yt, clock, db: { v: {} }, matches: () => ms }).tick(); }   // 4 restarts, each with an empty database
  assert.equal(upcomingIds(yt).length, 1, 'still exactly one live for the match');
});

test('same match back from the provider under a new id is not listed twice', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  let ms = [match('old-7', 'Sydney Sixers', 'Perth Scorchers', T0 + 2 * 36e5)];
  await planner({ yt, clock, matches: () => ms }).tick();
  ms = [match('new-99', 'Sydney Sixers', 'Perth Scorchers', T0 + 2 * 36e5)];
  const db = { v: {} }; await planner({ yt, clock, db, matches: () => ms }).tick();
  assert.equal(upcomingIds(yt).length, 1);
  assert.equal(db.v.ytPlan.items['new-99|hi'].adopted, true);
});

test('the app\'s own live that never went on air is deleted after the grace time, and not listed again', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock), db = { v: {} };
  const ms = [match('m2', 'India', 'Australia', T0 + 30 * 60e3)];
  const P = planner({ yt, clock, db, matches: () => ms });
  await P.tick(); assert.equal(upcomingIds(yt).length, 1);
  now = T0 + 30 * 60e3 + 59 * 60e3; await P.tick();
  assert.equal(upcomingIds(yt).length, 1, 'kept inside the 60 minute grace');
  now = T0 + 30 * 60e3 + 61 * 60e3; await P.tick();
  assert.equal(upcomingIds(yt).length, 0, 'deleted after the grace');
  assert.equal(yt.s.size, 0, 'its private stream key is deleted too');
  now += 10 * 60e3; await P.tick(); now += 10 * 60e3; await P.tick();
  assert.equal(yt.b.size, 0, 'not listed again while it is not streaming');
});

test('a match that ends without going on air loses its live straight away; a grace setting below 15 min is not allowed', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock), db = { v: {} };
  const ms = [match('m3', 'England', 'South Africa', T0 + 20 * 60e3)];
  await planner({ yt, clock, db, matches: () => ms, env: { YT_UNAIRED_GRACE_MIN: '1' } }).tick();
  now = T0 + 25 * 60e3; await planner({ yt, clock, db, matches: () => ms, env: { YT_UNAIRED_GRACE_MIN: '1' } }).tick();
  assert.equal(upcomingIds(yt).length, 1, 'grace is at least 15 minutes');
  ms[0].ended = true; await planner({ yt, clock, db, matches: () => ms }).tick();
  assert.equal(upcomingIds(yt).length, 0);
});

test('duplicates already on YouTube are reduced to one; lives that aired are never touched', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  const m = match('m4', 'UAE Women', 'Nepal Women', T0 + 5 * 36e5);
  const mk = (life, extra = {}) => { const id = 'B' + String(++yt.n).padStart(9, '0'); yt.b.set(id, { id, snippet: { title: 'LIVE: UAE Women vs Nepal Women', description: 'x\n\n' + refLine(m, 'hi'), scheduledStartTime: new Date(T0 - 2 * 36e5).toISOString(), publishedAt: new Date(T0 - 3 * 36e5 + yt.n).toISOString(), ...extra }, status: { lifeCycleStatus: life, recordingStatus: life === 'live' ? 'recording' : 'notRecording' }, contentDetails: { boundStreamId: 'none' } }); return id; };
  const on = mk('live', { actualStartTime: new Date(T0 - 36e5).toISOString() });
  const testing = mk('testing');
  for (let i = 0; i < 4; i++) mk('ready');   // the same match listed 4 more times, start long past
  await planner({ yt, clock, matches: () => [m], alive: () => false }).tick();   // also runs while no streamer is up
  assert.ok(yt.b.has(on), 'live one stays');
  assert.ok(yt.b.has(testing), 'one in testing stays');
  assert.equal([...yt.b.values()].filter(b => b.status.lifeCycleStatus === 'ready').length, 0, 'all past, unaired copies removed');
});

test('future duplicates: the oldest stays, the copies go', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  const m = match('m5', 'Pakistan', 'Sri Lanka', T0 + 8 * 36e5);
  for (let i = 0; i < 3; i++) { const id = 'B' + String(++yt.n).padStart(9, '0'); yt.b.set(id, { id, snippet: { title: 't', description: refLine(m, 'hi'), scheduledStartTime: new Date(T0 + 8 * 36e5).toISOString(), publishedAt: new Date(T0 - 1000 + i).toISOString() }, status: { lifeCycleStatus: 'ready', recordingStatus: 'notRecording' }, contentDetails: {} }); }
  await planner({ yt, clock, matches: () => [m], alive: () => false }).tick();
  assert.deepEqual(upcomingIds(yt), ['B000000001']);
});

test('one live per match: never-aired English / Telugu copies go, the Hindi live stays', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  const m = match('m6', 'Desert Vipers', 'Abu Dhabi Knight Riders', T0 + 8 * 36e5);
  const add = (lang, i) => { const id = 'B' + String(++yt.n).padStart(9, '0'); yt.b.set(id, { id, snippet: { title: 't', description: refLine(m, lang), scheduledStartTime: new Date(T0 + 8 * 36e5).toISOString(), publishedAt: new Date(T0 - 1000 + i).toISOString() }, status: { lifeCycleStatus: 'ready', recordingStatus: 'notRecording' }, contentDetails: {} }); return id; };
  add('en', 0); add('te', 1); const hi = add('hi', 2);   // the Hindi one is the newest, it still stays
  await planner({ yt, clock, matches: () => [m], alive: () => false }).tick();
  assert.deepEqual(upcomingIds(yt), [hi]);
});

test('one live per match: with no Hindi live yet, the oldest English live stays as the match\'s one live', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  const m = match('m6b', 'West Indies Women', 'Pakistan Women', T0 + 8 * 36e5);
  const add = (lang, i) => { const id = 'B' + String(++yt.n).padStart(9, '0'); yt.b.set(id, { id, snippet: { title: 't', description: refLine(m, lang), scheduledStartTime: new Date(T0 + 8 * 36e5).toISOString(), publishedAt: new Date(T0 - 1000 + i).toISOString() }, status: { lifeCycleStatus: 'ready', recordingStatus: 'notRecording' }, contentDetails: {} }); return id; };
  const en = add('en', 0); add('te', 1);
  await planner({ yt, clock, matches: () => [m], alive: () => false }).tick();
  assert.deepEqual(upcomingIds(yt), [en]);
});

test('lives from older app versions are only listed, and deleted only on the owner\'s yes', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  const add = (desc, life = 'ready') => { const id = 'B' + String(++yt.n).padStart(9, '0'); yt.b.set(id, { id, snippet: { title: 'old', description: desc, scheduledStartTime: new Date(T0 - 864e5).toISOString() }, status: { lifeCycleStatus: life, recordingStatus: 'notRecording' }, contentDetails: { boundStreamId: 'S1' } }); return id; };
  const a = add('Watch ball-by-ball ... live from Scoring Heroes.\n📲 Live score in the app: https://x');
  const b = add('Live score ... by Scoring Heroes.\nFollow the match in the app: https://x\n#cricket #livescore #ScoringHeroes');
  const mine = add('My own practice match, streamed by me');   // the owner's own live: never touched
  const P = planner({ yt, clock, matches: () => [], alive: () => false });
  await P.tick();
  assert.equal(yt.b.size, 3, 'nothing old deleted automatically');
  assert.deepEqual((await P.oldLives()).map(x => x.id).sort(), [a, b].sort());
  assert.equal(P.status().cleanup.oldAppLivesWaitingForOwner, 2);
  const r = await P.removeOld([a, b, mine]);
  assert.deepEqual(r, { removed: 2, failed: 0, left: 0 });
  assert.ok(yt.b.has(mine), 'a live without the app\'s wording is never deleted, even if its id is sent');
});

test('a half-made live (bind failed) is removed at once', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  yt.failBind = true;
  await planner({ yt, clock, matches: () => [match('m6', 'India', 'Pakistan', T0 + 36e5)] }).tick();
  assert.equal(yt.b.size, 0); assert.equal(yt.s.size, 0);
});

test('streamer slot reuses the listed live and never hands out a deleted one', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock), db = { v: {} };
  const ms = [match('m7', 'New Zealand', 'West Indies', T0 + 30 * 60e3)];
  const P = planner({ yt, clock, db, matches: () => ms });
  await P.tick(); const first = upcomingIds(yt)[0];
  const s1 = await P.slot('m7', 'hi'); assert.equal(s1.broadcast, first);
  yt.b.delete(first);   // deleted in YouTube Studio
  db.v.ytPlan.items['m7|hi'].aired = false; now += 60e3; await P.tick();
  assert.equal(db.v.ytPlan.items['m7|hi'].ytDeleted, true, 'a live deleted in Studio is not handed out again');
  assert.equal(yt.b.size, 0, 'and not listed again as Upcoming');
  const s2 = await P.slot('m7', 'hi'); assert.notEqual(s2.broadcast, first);
  assert.equal(upcomingIds(yt).length, 1);
});

test('works for any sport: the ref line needs only teams and start time', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock);
  const fb = { id: 'sm-55', name: 'Arsenal vs Chelsea', teams: [{ name: 'Arsenal' }, { name: 'Chelsea' }], dateTimeGMT: '2026-12-12T15:00:00Z' };
  assert.equal(refLine(fb, 'en'), 'SH ref: sm-55 arsenal-chelsea@2026-12-12 en');
  assert.equal(readRef({ snippet: { description: 'text\n\n' + refLine(fb, 'te') } }).fp, 'arsenal-chelsea@2026-12-12');
  assert.equal(neverAired({ snippet: {}, status: { lifeCycleStatus: 'live' } }), false);
  assert.equal(isOldAppLive({ snippet: { description: refLine(fb, 'en') + ' Scoring Heroes #ScoringHeroes' } }), false);
});

test('quota: every call is counted in the daily ledger (reads 1 unit, writes counted as 50 to stay safe)', async () => {
  let now = T0; const clock = () => now, yt = fakeYouTube(clock), db = { v: {} };
  await planner({ yt, clock, db, matches: () => [match('m8', 'India', 'England', T0 + 36e5)] }).tick();
  // 1 upcoming list page + stream + broadcast + bind + video update + thumbnail (only when the renderer is installed)
  assert.ok([201, 251].includes(db.v.ytPlan.units), 'units ' + db.v.ytPlan.units);
  // cleanup stops before it would touch the quota kept for main matches
  db.v.ytPlan.units = 9990; const before = yt.calls.length;
  now = T0 + 36e5 + 61 * 60e3; await planner({ yt, clock, db, matches: () => [match('m8', 'India', 'England', T0 + 36e5)] }).tick();
  assert.equal(yt.calls.slice(before).filter(c => c.startsWith('DELETE')).length, 0, 'no deletes when the day is used up');
});

test('the streamer box (standalone file) writes the same ref line as the app', async () => {
  const src = fs.readFileSync(new URL('../tools/yt-autolive/autolive.mjs', import.meta.url), 'utf8');
  const code = src.split('\n').filter(l => /^const (refGmt|refTeam|refLine) =/.test(l)).join('\n');
  const boxRef = new Function(code + '\nreturn refLine;')();
  for (const m of [match('a1', 'UAE Women', 'Nepal Women', T0 + 36e5), { id: 'x 2', name: 'TBD', teams: [] }, match('z', 'Men Team', "St. John's", T0 - 7 * 36e5)])
    for (const l of ['en', 'hi', 'te']) assert.equal(boxRef(m, l), refLine(m, l));
  assert.match(src, /refLine\(m, lang\)/, 'fallback lives carry the ref line');
});

// After a copyright claim (Dec 2026): every stream says it is our own 3D animation, and no league, board or team logo goes on the picture
test('stream title and description say it is a 3D animation, not broadcast footage; old lives are retitled; no logos on thumbnails', async () => {
  const { TITLE_PREFIX, NOT_FOOTAGE } = await import('../yt-planner.mjs');
  let now = T0; const clock = () => now, yt = fakeYouTube(clock), db = { v: {} };
  const ms = [match('m7', 'Gulf Giants', 'Desert Vipers', T0 + 2 * 36e5, { series: 'International League T20, 2026' })];
  await planner({ yt, clock, db, matches: () => ms }).tick();
  const b = [...yt.b.values()][0];
  assert.ok(b.snippet.title.startsWith('3D Animated Live Score: Gulf Giants vs Desert Vipers'), b.snippet.title);
  assert.ok(!/🔴|^LIVE/.test(b.snippet.title));
  assert.ok(b.snippet.description.startsWith(NOT_FOOTAGE + '\n'), 'note is the first thing in the description');
  assert.match(NOT_FOOTAGE, /does not contain any official TV or OTT broadcast footage/);
  assert.deepEqual(readRef(b), { id: 'm7', fp: matchFp(ms[0]), lang: 'hi' }, 'the hidden ref line still works');
  assert.ok(b.snippet.title.length <= 100);
  // a live listed by the older version (old title, no note) is reused and gets the new title and note
  const yt2 = fakeYouTube(clock), sid = 'S900'; yt2.s.set(sid, { id: sid, cdn: { ingestionInfo: { ingestionAddress: 'rtmp://a.rtmp.youtube.com/live2', streamName: 'k' } } });
  yt2.b.set('B000000900', { id: 'B000000900', snippet: { title: '🔴 LIVE: Gulf Giants vs Desert Vipers | T20 | Hindi', description: 'old words\n\n' + refLine(ms[0], 'hi'), scheduledStartTime: new Date(T0 + 2 * 36e5).toISOString(), publishedAt: new Date(T0 - 36e5).toISOString() }, status: { lifeCycleStatus: 'ready', recordingStatus: 'notRecording' }, contentDetails: { boundStreamId: sid } });
  const db2 = { v: {} }; await planner({ yt: yt2, clock, db: db2, matches: () => ms }).tick();
  const it = db2.v.ytPlan.items['m7|hi'];
  assert.equal(it.adopted, true); assert.equal(it.retitled, true); assert.ok(it.title.startsWith(TITLE_PREFIX));
  assert.ok(yt2.calls.includes('PUT videos'), 'the old live was renamed on YouTube');
  assert.equal(yt2.b.size, 1, 'reused, not listed again');
  // thumbnails: league, board and team logos passed in by the asset finder never reach the picture
  const P = createYtPlanner({ db: () => ({}), save: () => {}, env: {}, accessToken: async () => 'tok', liveMatches: async () => ({ matches: [] }), background: async () => null, base: 'https://app.example', streamerAlive: () => true, fetchImpl: yt.fetch, now: clock,
    assets: async () => ({ league: 'data:image/png;base64,LEAGUELOGO', logos: ['data:image/png;base64,TEAMLOGOA', 'data:image/png;base64,TEAMLOGOB'], stars: [{ name: 'Star One', img: 'data:image/jpeg;base64,PLAYERPHOTO1' }, { name: 'Star Two', img: 'data:image/jpeg;base64,PLAYERPHOTO2' }] }) });
  for (const v of [0, 1, 2]) { const svg = await P.thumbSvgFor({ ...ms[0], __tv: v }, 'hi'); assert.ok(!/LEAGUELOGO|TEAMLOGO|PLAYERPHOTO/.test(svg), 'design ' + v + ' has no logos and no player photos'); assert.match(svg, /GULF GIANTS/); }
});

test('the streamed 3D video frame (auto=1) shows no league, board or team logos', () => {
  const html = fs.readFileSync(new URL('../public/virtual-live.html', import.meta.url), 'utf8');
  assert.match(html, /const NOLOGO=Q\.get\('auto'\)==='1'/);
  assert.match(html, /const teamLogo=t=>NOLOGO\?'':/);
});
