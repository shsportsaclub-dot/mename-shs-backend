// Scoring Heroes — sport rules engine (pure functions, no DOM).
// Each sport: init(), actions(st), act(st, id, side) -> event|null, view(st, teams, now), stats(st, teams, now)
// Rules follow the governing bodies' published laws (see RULES text shown in the control panel).

const O = s => (s === 0 ? 1 : 0);              // other side index
const SIDE = { A: 0, B: 1 };
const ov = b => `${Math.floor(b / 6)}.${b % 6}`;
const r2 = n => (isFinite(n) ? n.toFixed(2) : '0.00');

// ---------- shared match clock ----------
export function clockMs(c, now) { if (!c) return 0; return Math.max(0, c.ms + (c.run ? now - c.at : 0)); }
function clockToggle(c, now) { if (c.run) { c.ms = clockMs(c, now); c.run = false; } else { c.at = now; c.run = true; } }
function mmss(ms) { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

// ================= CRICKET (ICC playing conditions) =================
const cricket = {
  label: 'Cricket',
  rules: 'ICC: 6 legal balls per over. Wide and no-ball each add 1 penalty run and are re-bowled (not counted as balls). Limited-overs: the ball after a no-ball is a Free Hit, on which the batter can be out only by run out (or the other no-ball modes of dismissal). Innings ends at 10 wickets, the overs limit, or when the target is passed.',
  init: () => ({ inn: 1, bat: 'A', runs: 0, wkts: 0, balls: 0, fours: 0, sixes: 0, ext: 0, dots: 0, limit: 20, target: 0, fh: false, pR: 0, pB: 0, over: [], done: '' }),
  actions(st) {
    const off = !!st.done;
    const L = (id, label, kind = 'n') => ({ id, label, kind, disabled: off && id !== 'inn' });
    return [
      L('r0', '0 Dot'), L('r1', '1'), L('r2', '2'), L('r3', '3'), L('r4', '4 Four', 'g'), L('r6', '6 Six', 'g'),
      L('wd', 'Wide +1', 'x'), L('nb', 'No-ball +1', 'x'), L('b1', 'Bye 1', 'x'), L('lb1', 'Leg-bye 1', 'x'),
      L('w', st.fh ? 'Run out (Free Hit)' : 'Wicket', 'b'),
      { id: 'inn', label: st.inn === 1 ? 'End innings' : 'New match', kind: 'm', disabled: false },
    ];
  },
  act(st, id) {
    if (id === 'inn') {
      if (st.inn === 1) { const t = st.runs + 1, lim = st.limit; Object.assign(st, cricket.init(), { inn: 2, bat: st.bat === 'A' ? 'B' : 'A', target: t, limit: lim }); return { k: 'inn', t: `INNINGS BREAK • TARGET ${t}` }; }
      const lim = st.limit; Object.assign(st, cricket.init(), { limit: lim }); return { k: 'inn', t: 'NEW MATCH' };
    }
    if (st.done) return null;
    let ev, legal = true, runs = 0, tag;
    if (id[0] === 'r') { runs = +id.slice(1); tag = runs ? String(runs) : '•'; if (runs === 4) st.fours++; if (runs === 6) st.sixes++; if (!runs) st.dots++;
      ev = runs === 4 ? { k: 'four', t: 'FOUR!' } : runs === 6 ? { k: 'six', t: 'SIX!' } : runs ? { k: 'run', t: runs === 1 ? '1 RUN' : `${runs} RUNS` } : { k: 'dot', t: 'DOT BALL' }; }
    else if (id === 'wd') { legal = false; runs = 1; st.ext++; tag = 'wd'; ev = { k: 'extra', t: 'WIDE' }; }
    else if (id === 'nb') { legal = false; runs = 1; st.ext++; tag = 'nb'; ev = { k: 'extra', t: 'NO-BALL • FREE HIT NEXT' }; }
    else if (id === 'b1' || id === 'lb1') { runs = 1; st.ext++; tag = id === 'b1' ? '1b' : '1lb'; ev = { k: 'extra', t: id === 'b1' ? 'BYE' : 'LEG-BYE' }; }
    else if (id === 'w') { if (st.wkts >= 10) return null; st.wkts++; tag = 'W'; ev = { k: 'wicket', t: st.fh ? 'RUN OUT!' : 'WICKET!' }; st.pR = 0; st.pB = -1; }
    else return null;
    st.runs += runs; st.pR += runs;
    if (legal) { st.balls++; st.pB++; }
    st.over.push(tag); if (st.over.length > 24) st.over = st.over.slice(-24);
    if (id === 'nb') st.fh = true; else if (legal) st.fh = false;   // free hit stays through wides
    if (legal && st.balls % 6 === 0) { ev.t += ` • OVER ${st.balls / 6} COMPLETE`; ev.over = true; }
    // innings / match end
    if (st.inn === 2 && st.runs >= st.target) st.done = `${st.bat === 'A' ? 'A' : 'B'} WON by ${10 - st.wkts} wkt${10 - st.wkts === 1 ? '' : 's'}`;
    else if (st.wkts >= 10 || st.balls >= st.limit * 6) st.done = st.inn === 2 ? (st.runs === st.target - 1 ? 'TIE' : `${st.bat === 'A' ? 'B' : 'A'} WON by ${st.target - 1 - st.runs} run${st.target - 1 - st.runs === 1 ? '' : 's'}`) : (st.wkts >= 10 ? 'ALL OUT' : 'INNINGS COMPLETE');
    return ev;
  },
  view(st, T) {
    const bat = T[st.bat], bowl = T[st.bat === 'A' ? 'B' : 'A'];
    const n = st.balls % 6, curOver = [];
    // tags of the current over (legal count n, plus extras inside it)
    const need = n || (st.balls ? 6 : 0); let seen = 0;
    for (let i = st.over.length - 1; i >= 0 && seen < need; i--) { curOver.unshift(st.over[i]); if (!/wd|nb/.test(st.over[i])) seen++; }
    const chips = curOver.slice(-9).map(t => ({ t, hot: t === 'W' ? 'w' : t === '4' || t === '6' ? 'b' : /wd|nb|b/.test(t) ? 'x' : '' }));
    const left = st.limit * 6 - st.balls;
    let sub = st.inn === 2 ? `NEED ${Math.max(0, st.target - st.runs)} OFF ${left}` : `CRR ${r2(st.balls ? st.runs / st.balls * 6 : 0)}`;
    if (st.fh) sub = 'FREE HIT';
    if (st.done) sub = st.done.replace(/^(A|B) WON/, (m, s) => `${T[s].name} WON`);
    return { a: { name: bat.name, col: bat.col, score: `${st.runs}/${st.wkts}` }, b: { name: bowl.name, col: bowl.col, score: st.inn === 2 ? `T ${st.target}` : '' }, center: `${ov(st.balls)} (${st.limit})`, sub, chips };
  },
  stats(st) {
    const crr = st.balls ? st.runs / st.balls * 6 : 0, left = st.limit * 6 - st.balls;
    const c = [
      { t: 'Current run rate', v: `CRR ${r2(crr)}`, s: `${ov(st.balls)} overs bowled` },
      { t: 'Partnership', v: `${st.pR} (${Math.max(0, st.pB)})`, s: 'Runs (balls) since last wicket' },
      { t: 'Boundaries', v: `${st.fours} × 4  •  ${st.sixes} × 6`, s: `${st.fours * 4 + st.sixes * 6} runs in boundaries` },
      { t: 'Extras & dots', v: `Extras ${st.ext}`, s: `${st.dots} dot balls` },
    ];
    if (st.inn === 2) c.splice(1, 0, { t: 'Required rate', v: `RRR ${r2(left > 0 ? (st.target - st.runs) / left * 6 : 0)}`, s: `${Math.max(0, st.target - st.runs)} needed off ${left} balls` });
    else c.splice(1, 0, { t: 'Projected score', v: `${Math.round(st.runs + crr * left / 6)}`, s: `At CRR over ${st.limit} overs • ${left} balls left` });
    return c;
  },
  // Map a live-feed payload (legacy pushLiveCricketUpdate format) onto the state.
  feed(st, p) {
    const n = v => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : null);
    for (const [k, f] of [['runs', 'runs'], ['wickets', 'wkts'], ['balls', 'balls'], ['fours', 'fours'], ['sixes', 'sixes'], ['target', 'target'], ['oversLimit', 'limit']]) { const v = n(p[k]); if (v !== null) st[f] = k === 'wickets' ? Math.min(10, v) : v; }
    if (st.target > 0 && st.inn === 1 && n(p.target)) st.inn = 2;
    const raw = typeof p.eventKey === 'string' ? p.eventKey.trim().toLowerCase() : p.wicketEvent === true ? 'wicket' : '';
    const aliases = { '1': 'runs', '2': 'runs', '3': 'runs', single: 'runs', double: 'runs', triple: 'runs', run: 'runs', wd: 'wide', wideball: 'wide', nb: 'noball', 'no-ball': 'noball', no_ball: 'noball', out: 'wicket', bowled: 'wicket', caught: 'wicket', lbw: 'wicket' };
    const k = aliases[raw] || raw;
    const rawRuns = /^[123]$/.test(raw) ? Number(raw) : raw === 'single' ? 1 : raw === 'double' ? 2 : raw === 'triple' ? 3 : null;
    const runs = rawRuns ?? n(p.eventRuns) ?? 1;
    const tag = { four: '4', six: '6', wicket: 'W', dot: '•', runs: String(runs), wide: 'wd', noball: 'nb' }[k];
    if (tag) { st.over.push(tag); st.over = st.over.slice(-12); }
    const map = { four: ['four', 'FOUR!'], six: ['six', 'SIX!'], wicket: ['wicket', 'WICKET!'], dot: ['dot', 'DOT BALL'], runs: ['run', `${runs} RUN${runs === 1 ? '' : 'S'}`], wide: ['extra', 'WIDE'], noball: ['extra', 'NO-BALL'] };
    return map[k] ? { k: map[k][0], t: map[k][1] } : null;
  },
};

// ================= FOOTBALL (IFAB Laws of the Game) =================
const football = {
  label: 'Football',
  rules: 'IFAB Laws: two halves of 45 minutes (added time allowed). A goal counts 1. A second yellow card in the same match means a red card (sending-off). Shots on target include goals.',
  init: () => ({ g: [0, 0], sh: [0, 0], sot: [0, 0], co: [0, 0], y: [0, 0], r: [0, 0], half: 1, clk: { ms: 0, at: 0, run: false } }),
  actions(st) {
    const a = [];
    for (const s of ['A', 'B']) a.push(
      { id: 'goal', side: s, label: 'GOAL', kind: 'g' }, { id: 'sot', side: s, label: 'Shot on target' }, { id: 'shot', side: s, label: 'Shot off target' },
      { id: 'corner', side: s, label: 'Corner' }, { id: 'yellow', side: s, label: 'Yellow card', kind: 'x' }, { id: 'red', side: s, label: 'Red card', kind: 'b' });
    a.push({ id: 'clock', label: st.clk.run ? 'Pause clock' : 'Start clock', kind: 'm' }, { id: 'half', label: st.half === 1 ? '2nd half' : 'Full time', kind: 'm', disabled: st.half > 2 });
    return a;
  },
  act(st, id, side, now) {
    const i = SIDE[side];
    if (id === 'clock') { clockToggle(st.clk, now); return { k: 'info', t: st.clk.run ? 'KICK-OFF' : 'CLOCK PAUSED', quiet: true }; }
    if (id === 'half') { if (st.half === 1) { st.half = 2; st.clk = { ms: 45 * 60000, at: now, run: false }; return { k: 'info', t: 'HALF-TIME' }; } st.half = 3; st.clk.ms = clockMs(st.clk, now); st.clk.run = false; return { k: 'info', t: 'FULL-TIME' }; }
    if (i === undefined) return null;
    if (id === 'goal') { st.g[i]++; st.sh[i]++; st.sot[i]++; return { k: 'goal', t: 'GOAL!', side }; }
    if (id === 'sot') { st.sh[i]++; st.sot[i]++; return { k: 'info', t: 'SHOT ON TARGET', side }; }
    if (id === 'shot') { st.sh[i]++; return { k: 'info', t: 'SHOT OFF TARGET', side }; }
    if (id === 'corner') { st.co[i]++; return { k: 'info', t: 'CORNER', side }; }
    if (id === 'yellow') { st.y[i]++; return { k: 'card', t: 'YELLOW CARD', side, col: '#facc15' }; }
    if (id === 'red') { st.r[i]++; return { k: 'card', t: 'RED CARD', side, col: '#dc2626' }; }
    return null;
  },
  view(st, T, now) {
    const ms = clockMs(st.clk, now), base = st.half === 2 ? 45 : 0, cap = (base + 45) * 60000;
    const m = Math.floor(ms / 60000), over = ms > cap ? `+${Math.ceil((ms - cap) / 60000)}` : '';
    const clock = st.half > 2 ? 'FT' : over ? `${base + 45}'${over}` : `${mmss(Math.min(ms, cap))}`;
    const chips = [];
    for (const [s, i] of [['A', 0], ['B', 1]]) { for (let k = 0; k < st.y[i]; k++) chips.push({ t: T[s].short || T[s].name.slice(0, 3), hot: 'y' }); for (let k = 0; k < st.r[i]; k++) chips.push({ t: T[s].short || T[s].name.slice(0, 3), hot: 'w' }); }
    return { a: { name: T.A.name, col: T.A.col, score: String(st.g[0]) }, b: { name: T.B.name, col: T.B.col, score: String(st.g[1]) }, center: clock, sub: st.half > 2 ? 'FULL TIME' : st.half === 2 ? '2ND HALF' : '1ST HALF', chips: chips.slice(0, 8), m };
  },
  stats(st, T) {
    return [
      { t: 'Shots (on target)', v: `${st.sh[0]} (${st.sot[0]})  –  ${st.sh[1]} (${st.sot[1]})`, s: `${T.A.name} v ${T.B.name}` },
      { t: 'Corners', v: `${st.co[0]}  –  ${st.co[1]}`, s: 'Corner kicks' },
      { t: 'Cards', v: `🟨 ${st.y[0]} 🟥 ${st.r[0]}  –  🟨 ${st.y[1]} 🟥 ${st.r[1]}`, s: 'Disciplinary' },
      { t: 'Conversion', v: `${st.sot[0] ? Math.round(st.g[0] / st.sot[0] * 100) : 0}%  –  ${st.sot[1] ? Math.round(st.g[1] / st.sot[1] * 100) : 0}%`, s: 'Goals per shot on target' },
    ];
  },
  feed(st, p) { const n = v => (typeof v === 'number' && v >= 0 ? Math.floor(v) : null); const a = n(p.scoreA ?? p.goalsA), b = n(p.scoreB ?? p.goalsB); if (a !== null) st.g[0] = a; if (b !== null) st.g[1] = b; return p.eventKey === 'goal' ? { k: 'goal', t: 'GOAL!' } : null; },
};

// ================= KABADDI (Pro Kabaddi / AKFI) =================
const kabaddi = {
  label: 'Kabaddi',
  rules: 'PKL: 7 players on the mat. Each touch point = 1 and revives one own player. Bonus point = 1, only when the defence has 6 or more on the mat, and does not revive. Tackle = 1; with 3 or fewer defenders it is a Super Tackle = 2 (one revival). All Out = 2 extra points and the whole team is revived. Two halves of 20 minutes.',
  init: () => ({ p: [0, 0], mat: [7, 7], raid: [0, 0], tack: [0, 0], bon: [0, 0], ao: [0, 0], st: [0, 0], half: 1, clk: { ms: 0, at: 0, run: false } }),
  actions(st) {
    const a = [];
    for (const s of ['A', 'B']) { const i = SIDE[s];
      a.push({ id: 'touch', side: s, label: 'Raid touch +1', kind: 'g' }, { id: 'bonus', side: s, label: 'Bonus +1', disabled: st.mat[O(i)] < 6 },
        { id: 'tackle', side: s, label: st.mat[i] <= 3 ? 'SUPER TACKLE +2' : 'Tackle +1', kind: st.mat[i] <= 3 ? 'g' : 'n' }, { id: 'tech', side: s, label: 'Technical +1', kind: 'x' }); }
    a.push({ id: 'clock', label: st.clk.run ? 'Pause clock' : 'Start clock', kind: 'm' }, { id: 'half', label: st.half === 1 ? '2nd half' : 'Full time', kind: 'm', disabled: st.half > 2 });
    return a;
  },
  act(st, id, side, now) {
    if (id === 'clock') { clockToggle(st.clk, now); return { k: 'info', t: st.clk.run ? 'PLAY ON' : 'CLOCK PAUSED', quiet: true }; }
    if (id === 'half') { st.half = Math.min(3, st.half + 1); st.clk = { ms: 0, at: now, run: false }; return { k: 'info', t: st.half === 2 ? 'HALF-TIME' : 'FULL-TIME' }; }
    const i = SIDE[side]; if (i === undefined) return null; const o = O(i);
    let ev;
    if (id === 'touch') { if (st.mat[o] === 0) return null; st.p[i]++; st.raid[i]++; st.mat[o]--; st.mat[i] = Math.min(7, st.mat[i] + 1); ev = { k: 'point', t: 'RAID POINT', side }; }
    else if (id === 'bonus') { if (st.mat[o] < 6) return null; st.p[i]++; st.bon[i]++; ev = { k: 'point', t: 'BONUS POINT', side }; }
    else if (id === 'tackle') { const sup = st.mat[i] <= 3; st.p[i] += sup ? 2 : 1; st.tack[i]++; if (sup) st.st[i]++; st.mat[o] = Math.max(0, st.mat[o] - 1); st.mat[i] = Math.min(7, st.mat[i] + 1); ev = sup ? { k: 'big', t: 'SUPER TACKLE!', side } : { k: 'point', t: 'TACKLE POINT', side }; }
    else if (id === 'tech') { st.p[i]++; ev = { k: 'point', t: 'TECHNICAL POINT', side }; }
    else return null;
    if (st.mat[o] === 0) { st.p[i] += 2; st.ao[i]++; st.mat[o] = 7; ev = { k: 'big', t: 'ALL OUT! +2', side }; }
    return ev;
  },
  view(st, T, now) {
    const ms = clockMs(st.clk, now), left = Math.max(0, 20 * 60000 - ms);
    const dots = i => Array.from({ length: 7 }, (_, k) => ({ t: '', hot: k < st.mat[i] ? 'on' : 'off', dot: true }));
    return { a: { name: T.A.name, col: T.A.col, score: String(st.p[0]) }, b: { name: T.B.name, col: T.B.col, score: String(st.p[1]) }, center: st.half > 2 ? 'FT' : mmss(left), sub: st.half > 2 ? 'FULL TIME' : `HALF ${st.half} • ON MAT ${st.mat[0]}–${st.mat[1]}`, chips: [...dots(0), { t: '|', hot: 'sep' }, ...dots(1)] };
  },
  stats(st) {
    return [
      { t: 'Raid points', v: `${st.raid[0]}  –  ${st.raid[1]}`, s: 'Touch points' },
      { t: 'Tackle points', v: `${st.tack[0]}  –  ${st.tack[1]}`, s: `Super tackles ${st.st[0]} – ${st.st[1]}` },
      { t: 'All outs', v: `${st.ao[0]}  –  ${st.ao[1]}`, s: `Bonus points ${st.bon[0]} – ${st.bon[1]}` },
      { t: 'Players on mat', v: `${st.mat[0]}  –  ${st.mat[1]}`, s: 'Bonus line live at 6+ defenders' },
    ];
  },
  feed(st, p) { const n = v => (typeof v === 'number' && v >= 0 ? Math.floor(v) : null); const a = n(p.scoreA), b = n(p.scoreB); if (a !== null) st.p[0] = a; if (b !== null) st.p[1] = b; return null; },
};

// ================= rally sports: VOLLEYBALL (FIVB) & BADMINTON (BWF) =================
function rally(cfg) {
  const target = (st) => cfg.target(st);
  return {
    label: cfg.label, rules: cfg.rules,
    init: () => ({ sets: [[0, 0]], won: [0, 0], to: [0, 0], int: false, done: '' }),
    actions(st) {
      const a = [];
      for (const s of ['A', 'B']) { a.push({ id: 'pt', side: s, label: 'Point', kind: 'g', disabled: !!st.done }); if (cfg.timeouts) a.push({ id: 'to', side: s, label: `Time-out (${st.to[SIDE[s]]}/${cfg.timeouts})`, disabled: !!st.done || st.to[SIDE[s]] >= cfg.timeouts }); }
      a.push({ id: 'new', label: 'New match', kind: 'm' });
      return a;
    },
    act(st, id, side) {
      if (id === 'new') { Object.assign(st, this.init()); return { k: 'info', t: 'NEW MATCH' }; }
      if (st.done) return null; const i = SIDE[side]; if (i === undefined) return null; const o = O(i);
      if (id === 'to') { if (st.to[i] >= cfg.timeouts) return null; st.to[i]++; return { k: 'info', t: 'TIME-OUT', side }; }
      const cur = st.sets[st.sets.length - 1]; cur[i]++;
      const T = target(st);
      if (cfg.wins(cur[i], cur[o], T)) {
        st.won[i]++;
        if (st.won[i] === cfg.need) { st.done = side; return { k: 'big', t: `${cfg.unit.toUpperCase()} & MATCH!`, side }; }
        st.sets.push([0, 0]); st.to = [0, 0]; st.int = false;
        return { k: 'big', t: `${cfg.unit.toUpperCase()} ${st.sets.length - 1} WON`, side };
      }
      if (cfg.interval && !st.int && cur[i] === cfg.interval && cur[o] < cfg.interval) { st.int = true; return { k: 'point', t: `POINT • INTERVAL (${cfg.interval})`, side }; }
      const sp = cfg.wins(cur[i] + 1, cur[o], T) ? (st.won[i] + 1 === cfg.need ? 'MATCH POINT' : `${cfg.unit.toUpperCase()} POINT`) : '';
      return { k: 'point', t: sp ? `POINT • ${sp}` : 'POINT', side };
    },
    view(st, T) {
      const cur = st.sets[st.sets.length - 1];
      const chips = st.sets.slice(0, st.done ? undefined : -1).map(s => ({ t: `${s[0]}-${s[1]}`, hot: s[0] > s[1] ? 'a' : 'bb' }));
      const sub = st.done ? `${T[st.done].name} WIN ${st.won[SIDE[st.done]]}-${st.won[O(SIDE[st.done])]}` : `${cfg.unit.toUpperCase()} ${st.sets.length} • TO ${target(st)}`;
      return { a: { name: T.A.name, col: T.A.col, score: String(cur[0]), sets: st.won[0] }, b: { name: T.B.name, col: T.B.col, score: String(cur[1]), sets: st.won[1] }, center: `${st.won[0]} – ${st.won[1]}`, sub, chips };
    },
    stats(st, T) {
      const tot = st.sets.reduce((a, s) => [a[0] + s[0], a[1] + s[1]], [0, 0]);
      return [
        { t: `${cfg.unit}s won`, v: `${st.won[0]}  –  ${st.won[1]}`, s: `Best of ${cfg.need * 2 - 1}` },
        { t: 'Total points', v: `${tot[0]}  –  ${tot[1]}`, s: 'All rallies so far' },
        { t: `${cfg.unit} scores`, v: st.sets.map(s => `${s[0]}-${s[1]}`).join('  ') || '0-0', s: `${T.A.name} first` },
        { t: 'Rule', v: `To ${target(st)}, win by 2`, s: cfg.capNote },
      ];
    },
    feed(st, p) { const n = v => (typeof v === 'number' && v >= 0 ? Math.floor(v) : null); const cur = st.sets[st.sets.length - 1]; const a = n(p.scoreA), b = n(p.scoreB); if (a !== null) cur[0] = a; if (b !== null) cur[1] = b; return null; },
  };
}
const volleyball = rally({ label: 'Volleyball', unit: 'Set', need: 3, timeouts: 2,
  rules: 'FIVB: best of 5 sets. Sets 1–4 to 25 points, the deciding 5th set to 15. A set needs a 2-point lead and has no points cap. 2 time-outs per team per set.',
  target: st => (st.sets.length === 5 ? 15 : 25), wins: (a, b, T) => a >= T && a - b >= 2, capNote: 'No cap (FIVB)' });
const badminton = rally({ label: 'Badminton', unit: 'Game', need: 2, timeouts: 0, interval: 11,
  rules: 'BWF Law 7: best of 3 games to 21 points. At 20-all a side must lead by 2; at 29-all the side scoring the 30th point wins. 60-second interval when the leading score reaches 11.',
  target: () => 21, wins: (a, b) => (a >= 21 && a - b >= 2) || a === 30, capNote: 'Capped at 30 (BWF)' });

// ================= BASKETBALL (FIBA) =================
const basketball = {
  label: 'Basketball',
  rules: 'FIBA: 4 quarters of 10 minutes, overtime periods of 5 minutes. Field goals 2 or 3 points, free throw 1. A team is in the team-foul penalty after 4 team fouls in a quarter (team fouls reset each quarter).',
  init: () => ({ p: [0, 0], f: [0, 0], q: 1, made: [[0, 0, 0], [0, 0, 0]], clk: { ms: 0, at: 0, run: false } }),
  actions(st) {
    const a = [];
    for (const s of ['A', 'B']) a.push({ id: 'p1', side: s, label: '+1 FT' }, { id: 'p2', side: s, label: '+2', kind: 'g' }, { id: 'p3', side: s, label: '+3', kind: 'g' }, { id: 'foul', side: s, label: `Foul (${st.f[SIDE[s]]})`, kind: 'x' });
    a.push({ id: 'clock', label: st.clk.run ? 'Pause clock' : 'Start clock', kind: 'm' }, { id: 'q', label: st.q < 4 ? `Quarter ${st.q + 1}` : 'Overtime', kind: 'm' });
    return a;
  },
  act(st, id, side, now) {
    if (id === 'clock') { clockToggle(st.clk, now); return { k: 'info', t: st.clk.run ? 'TIP-OFF' : 'CLOCK STOPPED', quiet: true }; }
    if (id === 'q') { st.q++; st.f = [0, 0]; st.clk = { ms: 0, at: now, run: false }; return { k: 'info', t: st.q > 4 ? `OVERTIME ${st.q - 4}` : `QUARTER ${st.q}` }; }
    const i = SIDE[side]; if (i === undefined) return null;
    if (id[0] === 'p') { const v = +id[1]; st.p[i] += v; st.made[i][v - 1]++; return { k: v === 3 ? 'big' : 'point', t: v === 3 ? 'THREE!' : v === 2 ? '2 POINTS' : 'FREE THROW', side }; }
    if (id === 'foul') { st.f[i]++; return { k: 'card', t: st.f[i] >= 4 ? `TEAM FOUL ${st.f[i]} • PENALTY` : `TEAM FOUL ${st.f[i]}`, side, col: '#f97316' }; }
    return null;
  },
  view(st, T, now) {
    const len = (st.q > 4 ? 5 : 10) * 60000, left = Math.max(0, len - clockMs(st.clk, now));
    const chips = [{ t: `F ${st.f[0]}`, hot: st.f[0] >= 4 ? 'w' : '' }, { t: `F ${st.f[1]}`, hot: st.f[1] >= 4 ? 'w' : '' }];
    return { a: { name: T.A.name, col: T.A.col, score: String(st.p[0]) }, b: { name: T.B.name, col: T.B.col, score: String(st.p[1]) }, center: mmss(left), sub: st.q > 4 ? `OT ${st.q - 4}` : `Q${st.q}`, chips };
  },
  stats(st) {
    const m = st.made;
    return [
      { t: '3-pointers', v: `${m[0][2]}  –  ${m[1][2]}`, s: 'Made' },
      { t: '2-pointers', v: `${m[0][1]}  –  ${m[1][1]}`, s: 'Made' },
      { t: 'Free throws', v: `${m[0][0]}  –  ${m[1][0]}`, s: 'Made' },
      { t: 'Team fouls (quarter)', v: `${st.f[0]}  –  ${st.f[1]}`, s: 'Penalty from 4 team fouls' },
    ];
  },
  feed(st, p) { const n = v => (typeof v === 'number' && v >= 0 ? Math.floor(v) : null); const a = n(p.scoreA), b = n(p.scoreB); if (a !== null) st.p[0] = a; if (b !== null) st.p[1] = b; return null; },
};

export const SPORTS = { cricket, football, kabaddi, volleyball, basketball, badminton };
export const SPORT_IDS = Object.keys(SPORTS);
