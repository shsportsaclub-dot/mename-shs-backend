// Provider events reach the broadcast: innings break / DRS review / drinks / timeout / rain from the provider's /live,
// and each kind of wicket (caught, caught behind, c&b, lbw, stumped, run out, bowled, hit wicket) reaches the cards and the 3D.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
process.env.YORKER_API_KEY = 'k';
const P = await import('../yorker-provider.mjs');
const T = [{ id: 'ta', name: 'Desert Vipers', short: 'DV' }, { id: 'tb', name: 'Abu Dhabi Knight Riders', short: 'ADKR' }];
const pl = id => ({ id, name: 'P ' + id });

test('ball-by-ball keeps the provider dismissal line and finds the fielder when its field is empty', async () => {
  P.resetCache();
  const ball = (id, over, how, sc, bowler = 'H Nawaz') => ({ id, type: 'ball', innings: 2, over, value: 'W', runs: 0, wicket: true, batter: 'A Batter', bowler, text: 'out', dismissal: { batter: 'A Batter', how, bowler, fielder: null, scorecard: sc } });
  const R = { '/matches/mev1/commentary?limit=500': { commentary: [
    ball('2.19.1', '19.1', 'caught', 'c S Hetmyer b H Nawaz'), ball('2.18.5', '18.5', 'caught', 'c †J Inglis b A Zampa'), ball('2.18.4', '18.4', 'caught', 'c & b R Khan', 'R Khan'),
    ball('2.18.3', '18.3', 'stumped', 'st †Q de Kock b K Maharaj'), ball('2.18.2', '18.2', 'run out', 'run out (D Miller)'), ball('2.18.1', '18.1', 'lbw', 'lbw J Holder'),
    { id: '2.18', type: 'over', innings: 2, over: '18' }] } };
  const g = async u => { const p = String(u).replace('https://score.yorker99.com/v1', ''); return { ok: true, status: 200, json: async () => ({ ok: true, data: R[p], meta: {} }) }; };
  const b = await P.bbb('ykmev1', g);
  assert.equal(b.length, 6, 'over summaries are not balls');
  assert.deepEqual(b.map(x => x.fielder), ['', 'D Miller', 'Q de Kock', 'R Khan', 'J Inglis', 'S Hetmyer']);
  assert.equal(b.at(-1).dtext, 'c S Hetmyer b H Nawaz');
  assert.equal(b[0].kind, 'lbw');
});

test('scorecard carries the provider match state (innings break, review, stumps...) for the broadcast', async () => {
  P.resetCache();
  const R = { '/matches/mev2/scorecard': { innings: [{ number: 1, team: T[0], runs: 179, wickets: 6, overs: '20.0', batting: [], bowling: [] }] }, '/matches/mev2': { id: 'mev2', state: 'live', teams: T, start_time: '2026-12-12T10:00:00Z' },
    '/matches/mev2/live': { state: 'live', pause: 'Innings break', ball_status: { code: 'innings_break', text: 'Innings break', break: true }, last_ball: { event: 'end_of_innings' }, now: { innings: 2, team: { name: 'Abu Dhabi Knight Riders' }, target: 180, runs_needed: 180, balls_left: 120 } } };
  const g = async u => { const p = String(u).replace('https://score.yorker99.com/v1', ''); return { ok: true, status: 200, json: async () => ({ ok: true, data: R[p], meta: {} }) }; };
  const sc = await P.scorecard('ykmev2', g);
  assert.equal(sc.live.code, 'innings_break'); assert.equal(sc.live.brk, true); assert.equal(sc.live.target, 180); assert.equal(sc.live.team, 'Abu Dhabi Knight Riders');
  assert.equal(P.matchState(null), null);
});

// the broadcast page's own helpers, run as they are in the page
const html = fs.readFileSync(new URL('../public/virtual-live.html', import.meta.url), 'utf8');
const grab = (start, end) => { const i = html.indexOf(start), j = html.indexOf(end, i); assert.ok(i >= 0 && j > i, 'missing ' + start); return html.slice(i, j); };
function page(lang) {
  const src = grab('function howOf(b)', 'const outKind=') + grab('const ST_KIND=', 'function stateCard(');
  const ctx = { LANG: lang, inn: () => null, first: n => String(n || '').trim().split(/\s+/).slice(-1)[0] };
  vm.createContext(ctx); vm.runInContext(src + ';this.howOf=howOf;this.howLab=howLab;this.stateKind=stateKind;this.HOW_FX=HOW_FX;this.ST_TXT=ST_TXT', ctx); return ctx;
}
test('every kind of out is told apart (kind word or scorecard line)', () => {
  const v = page('hi');
  const cases = [[{ kind: 'caught', dtext: 'c S Hetmyer b H Nawaz' }, 'caught'], [{ kind: 'caught', dtext: 'c †J Inglis b A Zampa' }, 'caught-keeper'], [{ kind: 'caught', dtext: 'c & b R Khan' }, 'caught-bowler'],
    [{ kind: 'lbw' }, 'lbw'], [{ kind: 'stumped' }, 'stumped'], [{ kind: '', dtext: 'st †Q de Kock b K Maharaj' }, 'stumped'], [{ kind: 'run out' }, 'run-out'], [{ kind: 'bowled' }, 'bowled'], [{ kind: '', dtext: 'b M Starc' }, 'bowled'],
    [{ kind: 'hit wicket' }, 'hit-wicket'], [{ kind: 'caught and bowled' }, 'caught-bowler'], [{ kind: '' }, '']];
  for (const [b, h] of cases) assert.equal(v.howOf(b), h, JSON.stringify(b));
  assert.equal(v.howLab('stumped'), 'स्टंप आउट'); assert.equal(v.HOW_FX['run-out'], 'RUN OUT');
  assert.equal(page('te').howLab('caught'), 'క్యాచ్ అవుట్'); assert.equal(page('en').howLab('caught-keeper'), 'Caught behind');
});
test('provider live status becomes the right card', () => {
  const v = page('hi');
  const k = L => v.stateKind(L);
  assert.equal(k({ state: 'live', code: 'innings_break', text: 'Innings break', brk: true }), 'innings');
  assert.equal(k({ state: 'live', code: 'review', text: 'DRS: Review by Desert Vipers' }), 'review');
  assert.equal(k({ state: 'live', event: 'third_umpire' }), 'review');
  assert.equal(k({ state: 'live', code: 'drinks', text: 'Drinks', brk: true }), 'drinks');
  assert.equal(k({ state: 'live', code: 'strategic_timeout', brk: true }), 'timeout');
  assert.equal(k({ state: 'live', pause: 'Rain stops play', brk: true }), 'rain');
  assert.equal(k({ state: 'live', code: 'stumps', text: 'Stumps', brk: true }), 'stumps');
  assert.equal(k({ state: 'live', code: 'lunch', brk: true }), 'lunch');
  assert.equal(k({ state: 'live', code: 'x_unknown', text: 'Play held up', brk: true }), 'brk');
  assert.equal(k({ state: 'live', code: 'in_play' }), '');
  assert.equal(k({ state: 'finished', code: 'stumps' }), '', 'a finished match shows its result, not a break');
  // seen live on 13 Dec 2026 (Pakistan Women v West Indies Women): code players_in after the break, list status "Innings Break - ..."
  assert.equal(k({ state: 'live', code: 'players_in', text: 'Players coming out' }), 'players');
  assert.equal(k({ state: 'live', code: 'in_play', mstatus: 'Innings Break - West Indies Women need 129' }), 'innings');
  for (const key of Object.keys(v.ST_TXT.en)) for (const l of ['hi', 'te']) assert.ok(v.ST_TXT[l][key], l + ' ' + key);
});
test('the broadcast sends the kind of out to the 3D, flashes it and shows it on the wicket card', () => {
  assert.match(html, /shb3d:'ball',k:b\.wicket\?'W'[^\n]*how:howOf\(b\)/);
  assert.match(html, /flash\('wkt',HOW_FX\[howOf\(b\)\]\|\|'OUT'\)/);
  assert.match(html, /const lv=FS_PREVIEW\?fsPreview\(\):sc&&sc\.ok&&sc\.data&&sc\.data\.live;stateCard\(/);
});

// the 3D frame (game-link.js embed mode): each kind of out picks its own delivery/stroke and tells the 3D how he is out
test('3D link plays each kind of out its own way', async () => {
  let src = fs.readFileSync(new URL('../public/shb/js/game-link.js', import.meta.url), 'utf8').replace(/^import .*$/mg, '');
  const i = src.indexOf('function embed(CRK)'); src = src.slice(i);
  const calls = [], listeners = [], timers = [];
  const CRK = { audio: { set() {} }, setVoice() {}, replay: {}, teams: { A: {}, B: {} }, applyTeams() {}, state: () => ({ phase: 'idle' }),
    setDelivery: d => calls.push(['del', d]), setShot: s => calls.push(['shot', s]), setLofted: l => calls.push(['loft', l]), target: k => calls.push(['target', k]), wantHow: h => calls.push(['how', h]), bowl: () => calls.push(['bowl']) };
  const win = { parent: { postMessage() {} } };
  const ctx = { document: { body: { classList: { add() {} } } }, window: win, location: { origin: 'x' }, console, Math, String, Object, setInterval: f => timers.push(f), addEventListener: (t, f) => listeners.push(f), chennaiTeamKits: () => null };
  win.parent = win.parent; vm.createContext(ctx); vm.runInContext(src + ';embed(CRK_)', Object.assign(ctx, { CRK_: CRK }));
  const send = d => listeners.forEach(f => f({ source: win.parent, data: d, origin: 'x' }));
  const run = () => timers.forEach(f => f());
  ctx.window.parent = win.parent;
  for (const [how, del, shot] of [['caught-keeper', 'shortwide', 'cut'], ['lbw', 'pads', 'leave'], ['stumped', 'shortwide', 'leave'], ['caught-bowler', 'good', 'straight']]) {
    calls.length = 0; send({ shb3d: 'ball', k: 'W', how }); run();
    const at = calls.findIndex(c => c[0] === 'how');
    assert.deepEqual(calls[at], ['how', how], how);
    assert.ok(calls.some(c => c[0] === 'target' && c[1] === 'W'));
    const d = calls.find(c => c[0] === 'del')[1], s = calls.find(c => c[0] === 'shot')[1];
    if (how !== 'caught-keeper') { assert.equal(d, del, how); assert.equal(s, shot, how); } else assert.ok(['shortwide', 'good'].includes(d));
  }
  calls.length = 0; send({ shb3d: 'ball', k: '4' }); run();
  assert.deepEqual(calls.find(c => c[0] === 'how'), ['how', ''], 'a four carries no out');
  calls.length = 0; send({ shb3d: 'ball', k: 'W', how: '<script>' }); run();
  assert.deepEqual(calls.find(c => c[0] === 'how'), ['how', ''], 'unknown kinds are ignored');
});
test('the 3D game calls the out the data gives and steers a catch to a fielder', () => {
  const g = fs.readFileSync(new URL('../public/shb/game.html', import.meta.url), 'utf8');
  assert.match(g, /function catchSteer\(az,loft,spd\)/);
  assert.match(g, /wantHow:v=>\{wantHow=HOW_TXT\[v\]\?String\(v\):''[;}]/);
  assert.match(g, /if\(dataOut&&HOW_TXT\[how\]&&!\(r\.w&&HOW_RX\[how\]\.test/);
  assert.match(g, /chase\.catchOk=true/);
});
test('catch steering lands the ball, in the air, on the chosen fielder', () => {
  const g = fs.readFileSync(new URL('../public/shb/game.html', import.meta.url), 'utf8');
  const i = g.indexOf('function catchSteer('), j = g.indexOf('function flight(', i), src = g.slice(i, j);
  const V3 = (x, y, z) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, multiplyScalar(k) { this.x *= k; this.y *= k; this.z *= k; return this; } });
  const ctx = { Math, D2R: Math.PI / 180, BOUNDARY: 65, ball: { p: V3(-0.46, 0.8, -1.3) },
    cloneBall: b => ({ p: V3(b.p.x, b.p.y, b.p.z), v: V3(0, 0, 0) }), stepBall: (s, h) => { s.v.y -= 9.81 * h; s.p.x += s.v.x * h; s.p.y += s.v.y * h; s.p.z += s.v.z * h; if (s.p.y <= 0) s.grounded = true; },
    fielders: [{ kind: 'k', pos: V3(0, 0, 12) }, { kind: 'c', pos: V3(-2, 0, 13) }, { kind: '', pos: V3(30, 0, -30) }, { kind: '', pos: V3(-35, 0, 10) }], bowler: { pos: V3(0.5, 0, -18) }, wantHow: '' };
  vm.createContext(ctx); vm.runInContext(src + ';this.cs=catchSteer;this.set=h=>{wantHow=h}', ctx);
  const land = ([a, l, sp]) => { const s = ctx.cloneBall(ctx.ball), ca = Math.cos(l * ctx.D2R); s.v.set(Math.sin(a * ctx.D2R) * ca, Math.sin(l * ctx.D2R), -Math.cos(a * ctx.D2R) * ca).multiplyScalar(sp);
    for (let t = 0; t < 9; t += 1 / 120) { ctx.stepBall(s, 1 / 120); if (s.v.y < 0 && s.p.y <= 1.3) break; } return s.p; };
  for (const [how, az, f] of [['caught', 45, ctx.fielders[2]], ['caught', -70, ctx.fielders[3]], ['caught-keeper', 170, ctx.fielders[0]], ['caught-bowler', 0, ctx.bowler]]) {
    ctx.set(how); const p = land(ctx.cs(az, 10, 20));
    assert.ok(Math.hypot(p.x - f.pos.x, p.z - f.pos.z) < 1.2, how + ' lands ' + JSON.stringify([p.x.toFixed(1), p.z.toFixed(1)]) + ' fielder ' + JSON.stringify([f.pos.x, f.pos.z]));
    assert.ok(p.y > 0.4, how + ' still in the air');
  }
});

// full-screen packages: innings break, players walking out, timeout, and the third-umpire flow with its verdict from the data
function stage(lang) {
  const src = grab('const ST_KIND=', '\nconst nm=x=>');
  const els = {}, said = [], flashes = [], timers = [];
  const el = id => els[id] || (els[id] = { id, className: '', innerHTML: '', classList: { contains: c => (' ' + els[id].className + ' ').includes(' ' + c + ' ') } });
  const body = { cls: new Set(), classList: { add: c => body.cls.add(c), remove: c => body.cls.delete(c) } };
  const I1 = { inning: 'Pakistan Women Inning 1', totals: { r: 128, w: 9, o: 20 }, batting: [{ batsman: { name: 'Sidra Amin' }, r: 41, b: 38 }, { batsman: { name: 'Muneeba Ali' }, r: 22, b: 19 }, { batsman: { name: 'Aliya Riaz' }, r: 30, b: 25 }, { batsman: { name: 'Nida Dar' }, r: 3, b: 6 }],
    bowling: [{ bowler: { name: 'Hayley Matthews' }, w: 3, r: 21, o: 4 }, { bowler: { name: 'Afy Fletcher' }, w: 2, r: 18, o: 4 }, { bowler: { name: 'Chinelle Henry' }, w: 2, r: 30, o: 4 }, { bowler: { name: 'Shamilia Connell' }, w: 1, r: 25, o: 4 }] };
  const I2 = { inning: 'West Indies Women Inning 2', totals: { r: 0, w: 0, o: 0 }, batting: [], bowling: [] };
  const ctx = { LANG: lang, DELAY: 0, Date, String, Number, Math, Object, JSON, isNaN, document: { body }, $: el, esc: x => String(x == null ? '' : x).replace(/[&<>"]/g, ''),
    S: { sc: { scorecard: [I1, I2] }, balls: [] }, inn: () => ctx.S.sc.scorecard[ctx.S.sc.scorecard.length - 1], curInn: () => ctx.S.sc.scorecard.length,
    ovToB: o => { const x = +o || 0, w = Math.floor(x); return w * 6 + Math.round((x - w) * 10); },
    say: t => said.push(t), flash: (c, t) => flashes.push(c + ':' + t), holdBoard: () => {}, setTimeout: (f, ms) => { timers.push([f, ms || 0]); return timers.length; }, clearTimeout() {}, setInterval: () => 0, clearInterval() {} };
  vm.createContext(ctx); vm.runInContext(src + ';this.stateCard=stateCard;this.FS=FS;this.tuKind=tuKind;', ctx);
  const flush = () => { let n = 0; while (timers.length && n++ < 50) { const [f, ms] = timers.shift(); if (ms < 7000) f(); } };   // the 8 s clean-up after a verdict is left out so the verdict can be read
  return { ctx, els, body, said, flashes, flush };
}
test('innings break fills the screen with the summary, then "players walking out" with the chase; the score bar stays', () => {
  const t = stage('hi');
  t.ctx.stateCard({ state: 'live', code: 'innings_break', text: 'Innings break', brk: true, innings: 2, team: 'West Indies Women', target: 129, need: 129, ballsLeft: 120 }); t.flush();
  const h = t.els.fs.innerHTML;
  assert.match(t.els.fs.className, /on fs-innings/); assert.ok(t.body.cls.has('fson'));
  assert.match(h, /पारी का ब्रेक/); assert.match(h, /Pakistan Women 128\/9 \(20/); assert.match(h, /Sidra Amin<\/span><b>41 \(38\)/); assert.match(h, /Hayley Matthews<\/span><b>3-21 \(4\)/);
  assert.ok(!/Nida Dar/.test(h), 'only the top three'); assert.match(h, /लक्ष्य 129/); assert.match(h, /6\.45/);
  assert.match(t.said[0], /9 विकेट पर 128 रन/); assert.ok(!/\//.test(t.said[0]), 'no slash in the spoken line');
  t.ctx.stateCard({ state: 'live', code: 'players_in', text: 'Players coming out', innings: 2, team: 'West Indies Women', target: 129, need: 129, ballsLeft: 120 }); t.flush();
  assert.match(t.els.fs.className, /fs-players/); assert.match(t.els.fs.innerHTML, /खिलाड़ी मैदान पर आ रहे हैं/); assert.match(t.els.fs.innerHTML, /class="big">129</);
  t.ctx.stateCard({ state: 'live', code: 'in_play', innings: 2 }); t.flush();
  assert.equal(t.els.fs.className, ''); assert.ok(!t.body.cls.has('fson'), 'play resumes: the full screen goes');
  assert.match(html, /#fs\{position:absolute;left:0;right:0;top:0;bottom:112px;z-index:9;background:/, 'the package sits above the player cards, ribbon and match poster, on a dark backdrop, and stops above the score bar');
  for (const id of ['pcs', 'poster', 'meters', 'lr', 'rr', 'cap', 'cu', 'win']) assert.match(html, new RegExp('body\\.fson #' + id + '[,{]'), '#' + id + ' is hidden while a full screen is up');
  assert.ok(!/body\.fson #bar/.test(html), 'the score bar is never hidden');
});
test('a full screen that stays up refreshes its numbers (the first score read can be old), and the walk-out works without balls left from the provider', () => {
  const t = stage('en'); vm.runInContext('this.quota=()=>20;this.S.m={teams:[{name:"Pakistan Women"},{name:"West Indies Women"}]}', t.ctx);
  t.ctx.S.sc.scorecard[1].totals = { r: 39, w: 0, o: 6 };
  t.ctx.stateCard({ state: 'live', code: 'strategic_timeout', brk: true, innings: 2 }); t.flush();
  assert.match(t.els.fs.innerHTML, /39\/0/);
  t.ctx.S.sc.scorecard[1].totals = { r: 89, w: 1, o: 12 };
  t.ctx.stateCard({ state: 'live', code: 'strategic_timeout', brk: true, innings: 2 }); t.flush();
  assert.match(t.els.fs.innerHTML, /89\/1/, 'new score shows at once, not after 90 seconds'); assert.match(t.els.fs.className, /still/, 'a refresh does not replay the entry');
  const w = stage('en'); vm.runInContext('this.quota=()=>20;this.S.m={teams:[{name:"Pakistan Women"},{name:"West Indies Women"}]}', w.ctx);
  w.ctx.stateCard({ state: 'live', code: 'players_in', text: 'Players coming out', innings: 2, at: 1 }); w.flush();
  const h = w.els.fs.innerHTML;
  assert.match(h, /West Indies Women/, 'the chasing side comes from the teams'); assert.match(h, /class="big">129</); assert.match(h, />120</, 'balls left = the format\'s overs x 6'); assert.ok(!/>-</.test(h));
});
test('strategic timeout shows the side panel with run rate, partnership, last 5 overs and the required rate', () => {
  const t = stage('en');
  t.ctx.S.sc.scorecard[1].totals = { r: 61, w: 2, o: 8 };
  t.ctx.S.balls = [{ inning: 2, over: 5, runs: 4, wicket: true }, { inning: 2, over: 6, runs: 6 }, { inning: 2, over: 7, runs: 1 }, { inning: 2, over: 7, runs: 2 }];
  t.ctx.stateCard({ state: 'live', code: 'strategic_timeout', brk: true, innings: 2, need: 68, ballsLeft: 72 }); t.flush();
  const h = t.els.fs.innerHTML;
  assert.match(h, /Strategic timeout/); assert.match(h, /7\.63/); assert.match(h, /9 \(3\)/); assert.match(h, /Required rate<\/small><b>5\.67/);
});
test('third umpire: the check steps for the kind of review, then OUT or NOT OUT from the data', () => {
  assert.equal(stage('en').ctx.tuKind('Review: LBW'), 'lbw'); assert.equal(stage('en').ctx.tuKind('Third umpire: run out'), 'run');
  assert.equal(stage('en').ctx.tuKind('stumping referred'), 'stump'); assert.equal(stage('en').ctx.tuKind('DRS caught behind'), 'caught'); assert.equal(stage('en').ctx.tuKind('DRS'), 'gen');
  let t = stage('hi');
  t.ctx.stateCard({ state: 'live', code: 'review', text: 'DRS: LBW review by West Indies Women', innings: 2 }); t.flush();
  assert.match(t.els.fs.className, /fs-rev/); assert.match(t.els.fs.innerHTML, /थर्ड अंपायर/); assert.match(t.els.fs.innerHTML, /LBW रिव्यू/); assert.match(t.els.fs.innerHTML, /बॉल ट्रैकिंग: इम्पैक्ट/);
  assert.match(t.els.fs.innerHTML, /dec wait/); assert.ok(t.flashes.includes('rev:DRS'));
  t.ctx.S.sc.scorecard[1].totals.w = 1;   // the provider shows a new wicket: the decision was OUT
  t.ctx.stateCard({ state: 'live', code: 'in_play', innings: 2 }); t.flush();
  assert.match(t.els.fs.innerHTML, /dec out/); assert.match(t.els.fs.innerHTML, />आउट</); assert.ok(t.flashes.includes('wkt:आउट'));
  t = stage('te');
  t.ctx.stateCard({ state: 'live', code: 'review', text: 'Umpire review: run out', innings: 2 }); t.flush();
  assert.match(t.els.fs.innerHTML, /అంపైర్ రివ్యూ/); assert.match(t.els.fs.innerHTML, /రనౌట్ చెక్/);
  t.ctx.stateCard({ state: 'live', code: 'in_play', innings: 2 }); t.flush();   // no new wicket
  assert.match(t.els.fs.innerHTML, /dec nout/); assert.match(t.els.fs.innerHTML, /నాటౌట్/);
  for (const l of ['hi', 'te']) { const X = stage(l).ctx; vm.runInContext('this.T=FS_TXT', X); for (const k of Object.keys(X.T.en.step)) assert.ok(X.T[l].step[k], l + ' step ' + k); }
});

test('?fs= preview shows each break and third-umpire screen on real match data, so it can be checked any time', () => {
  const src = grab('// ?fs=innings|walk', "decision stays'}}") + "decision stays'}}";
  assert.ok(src.includes('function fsPreview'), 'preview code is on the page');
  const run = (fs, dec, ago) => { const c = { Q: new URLSearchParams('fs=' + fs + (dec ? '&fsdec=' + dec : '')), Date: { now: () => 1e6 + (ago || 0) }, String };
    vm.createContext(c); vm.runInContext(src.replace('Date.now()-FS_T0', '(Date.now()-FS_T0)').replace('FS_T0=Date.now()', 'FS_T0=1e6') + ';this.f=fsPreview;', c); return c.f(); };
  const t = stage('en');
  assert.equal(run('innings').code, 'innings_break');
  assert.equal(run('walk').code, 'players_in');
  assert.equal(run('timeout').code, 'strategic_timeout');
  assert.match(run('review-lbw').text, /DRS player review for LBW/);
  assert.equal(run('innings').at, 1); assert.equal(run('walk').at, 1);
  assert.equal(t.ctx.tuKind(run('review-run').text), 'run');
  assert.equal(t.ctx.tuKind(run('review-stump').text), 'stump');
  assert.match(run('review-lbw', 'out', 30000).text, /given out/);
  assert.match(run('review-lbw', '', 30000).text, /Not out/);
  assert.equal(run('nothing'), null);
});
