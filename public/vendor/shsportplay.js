// Scoring Heroes sports play: how the players of each sport move between and during scoring moments, by the sport's own rules.
// Pure game logic (no Three.js, no DOM), so it can be tested in node. The universal game stream (app-index section 142) asks
// createBrain(sport) for a brain, and the 3D humans layer draws what it decides with the actions in shsportlife.js.
//
// Game coordinates (as the stream uses them): length along x (-L/2..L/2), width along z. Side 0 plays from the x < 0 end.
// Rules behind the positions (checked Dec 20, 2026):
//   Football (IFAB Laws of the Game): pitch 105 x 68, goal 7.32 x 2.44, penalty mark 11 m, kick-off from the centre by the team
//     that conceded, every player in his own half at kick-off; at a penalty only the keeper (on his line) and the taker are in the area.
//   Kabaddi (World Kabaddi Federation / PKL): 7 a side, baulk line 3.75 m from the mid line, bonus line 1 m beyond it, 1 m lobbies;
//     the raider starts his chant in his own court, must cross the baulk line, and touched players sit out in the sitting block.
//   Volleyball (FIVB): 18 x 9, attack line 3 m from the centre line, net 2.43 m, positions 1-6 (1 = back right, server),
//     the team that wins a rally it did not serve rotates one place clockwise before it serves.
//   Badminton (BWF Laws): 13.4 x 6.1 (singles 5.18 wide), short service line 1.98 m from the net; the server serves from the right
//     service court when his score is even and the left when it is odd, the receiver stands diagonally opposite.

export const SPORTS = ['football', 'kabaddi', 'vb', 'vbb', 'bd', 'bd15'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* small seeded random so a match always plays out the same way for the same score (fair for replays and tests) */
export function rng(seed) { let s = (seed >>> 0) || 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export function createBrain(key, sp, opt) {
  if (!SPORTS.includes(key)) return null;
  opt = opt || {};
  const L = sp.L, W = sp.W, R = rng(opt.seed || 20261220), pick = a => a[Math.floor(R() * a.length)];
  let clock = 0; const timers = [];
  const wait = s => new Promise(res => timers.push({ t: clock + s, res }));
  const B = { key, sp, busy: 0, say: () => {}, big: () => {}, sfx: () => {}, fx: () => {}, kit: 'court' };
  const sgn = sd => sd ? 1 : -1;            /* side 0 owns the x < 0 half */
  let E = null;

  /* ---------- players ---------- */
  function P(sd, i, x, z) { return { sd, i, x, z, tx: x, tz: z, v: 0, vmax: 3, act: null, at: 0, rate: 1, base: null, face: null, look: null, off: 0, sit: 0, role: '' }; }
  const act = (p, name, dur, base) => { p.act = name; p.at = 0; p.rate = 1 / (dur || 1); if (base !== undefined) p.base = base; };
  const go = (p, x, z, vmax) => { p.tx = x; p.tz = z; if (vmax) p.vmax = vmax; };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const arrived = (p, r) => Math.hypot(p.x - p.tx, p.z - p.tz) < (r || .25);
  async function until(fn, max) { const t0 = clock; while (!fn() && clock - t0 < (max || 6)) await wait(1 / 30); }
  function move(p, dt) {
    const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
    const want = d < .05 ? 0 : Math.min(p.vmax, d * 2.4);
    p.v += clamp(want - p.v, -9 * dt, 6 * dt);            /* real players speed up and slow down, they do not teleport */
    const st = Math.min(d, Math.max(0, p.v) * dt); if (d > 1e-4) { p.x += dx / d * st; p.z += dz / d * st; }
    if (p.act) { p.at += dt * p.rate; const loop = LOOP.has(p.act); if (!loop && p.at >= 1) { p.act = p.base; p.at = 0; p.rate = 1 / 1.6; } }
    else if (p.base) { p.act = p.base; p.at = 0; p.rate = 1 / 1.6; }
  }
  const LOOP = new Set(['ready', 'hips', 'dejected', 'rest', 'cheer', 'clap', 'airplane', 'card', 'gkready', 'cant', 'def', 'sit', 'bready']);

  /* ---------- ball ---------- */
  const ball = () => E.ball;
  let flight = null, dribbler = null;
  function fly(to, dur, apex, mode) {
    const b = ball(); b.hidden = 0; dribbler = null;
    flight = { fx: b.x, fy: b.y, fz: b.z, tx: to[0], ty: to[1] == null ? .11 : to[1], tz: to[2], t: 0, dur, apex: apex || 0, mode: mode || 'arc' };
    return wait(dur);
  }
  function ballStep(dt) {
    const b = ball(); if (!b) return;
    if (flight) { flight.t += dt; const k = Math.min(1, flight.t / flight.dur), f = flight;
      /* a shuttle slows fast and drops steeply; a ground pass rolls and slows; everything else is a plain arc */
      const h = f.mode === 'shuttle' ? 1 - Math.pow(1 - k, 1.9) : f.mode === 'roll' ? 1 - Math.pow(1 - k, 1.6) : k;
      b.x = lerp(f.fx, f.tx, h); b.z = lerp(f.fz, f.tz, h);
      const yk = f.mode === 'shuttle' ? Math.sin(Math.min(1, k * 1.15) * Math.PI) * (k < .87 ? 1 : 1) : 4 * k * (1 - k);
      b.y = lerp(f.fy, f.ty, f.mode === 'shuttle' ? Math.pow(k, 2.2) : k) + f.apex * yk;
      if (k >= 1) flight = null; }
    else if (dribbler) { const p = dribbler, a = Math.atan2(p.tz - p.z, p.tx - p.x), mv = p.v > .3; const lead = mv ? .55 + .2 * Math.abs(Math.sin(clock * 6)) : .35;
      const dir = mv ? a : (p.sd ? Math.PI : 0); b.x = p.x + Math.cos(dir) * lead; b.z = p.z + Math.sin(dir) * lead; b.y = .11; }
  }

  /* ---------- the referee (football) ---------- */
  const extras = [];

  /* =================================================== FOOTBALL =================================================== */
  const FB = {
    /* 4-4-2 kick-off shape, fractions of the own half (u: 0 = halfway line, -1 = own goal line), v: across */
    rows: [[-.96, [0]], [-.62, [-.68, -.23, .23, .68]], [-.3, [-.68, -.23, .23, .68]], [-.06, [-.26, .26]]],
    roles: ['GK', 'RB', 'CB', 'CB', 'LB', 'RM', 'CM', 'CM', 'LM', 'ST', 'ST'],
  };
  function fbSpot(sd, i, phase) {   /* where a player wants to be: his formation place, moved up when his team has the ball, slid toward the ball */
    let k = i, u = -.5, v = 0; for (const [uu, vs] of FB.rows) { if (k < vs.length) { u = uu; v = vs[k]; break; } k -= vs.length; }
    const b = ball(), own = sgn(sd), att = E.poss === sd;
    if (i === 0) return [own * (L / 2 - .6), clamp(b.z * .12, -2.5, 2.5)];      /* keeper: on his line, a step toward the ball's side */
    let x = own * Math.abs(u) * L / 2;   /* u < 0: toward his own goal */
    if (phase !== 'ko') { const push = att ? 14 : -4; x += -own * push + clamp(b.x - x, -18, 18) * .45; x = clamp(x, -L / 2 + 3, L / 2 - 3); }
    let z = v * W / 2 * .92; if (phase !== 'ko') z = lerp(z, b.z, .22);
    return [x, z];
  }
  async function fbPass(from, to, kind) {
    const b = ball(); dribbler = null; act(from, kind === 'shot' ? 'shot' : 'kick', kind === 'shot' ? .62 : .55);
    from.face = [to.x, to.z]; await wait(kind === 'shot' ? .3 : .28);
    const d = Math.hypot(to.x - b.x, to.z - b.z), lofted = kind === 'long';
    const tgt = to.isPt ? to : { x: to.tx != null ? lerp(to.x, to.tx, .5) : to.x, z: to.tz != null ? lerp(to.z, to.tz, .5) : to.z };
    from.face = null;
    await fly([tgt.x, to.y == null ? .11 : to.y, tgt.z], kind === 'shot' ? clamp(d / 30, .32, .7) : clamp(d / (lofted ? 20 : 15), .35, 1.8), lofted ? clamp(d * .12, 2, 9) : kind === 'shot' ? .3 : .05, lofted ? 'arc' : 'roll');
  }
  let fbIdle = 0, fbChain = 0;
  async function fbPlay() {          /* open play between goals: passing, dribbling, pressing, turnovers */
    if (fbIdle || B.busy) return; fbIdle = 1;
    try {
      const sd = E.poss, mine = E.pl[sd], opp = E.pl[1 - sd], own = sgn(sd);
      let car = mine[E.car] || mine[6]; if (car.off) car = mine.find(p => !p.off && p.i);
      dribbler = car; const fwd = -own;
      go(car, clamp(car.x + fwd * (4 + R() * 6), -L / 2 + 8, L / 2 - 8), clamp(car.z + (R() - .5) * 8, -W / 2 + 4, W / 2 - 4), 4.2);
      await wait(.9 + R() * 1.1); if (B.busy) return;
      const near = opp.filter(p => !p.off && p.i).sort((a, b) => dist(a, car) - dist(b, car))[0];
      fbChain++;
      const deep = fwd * car.x > L / 2 - 26;
      if (deep || fbChain > 4 + Math.floor(R() * 3)) {   /* attack breaks down: a defender wins it */
        fbChain = 0; const t = near || opp[2]; go(t, car.x, car.z, 5.5); await until(() => dist(t, car) < 1.6, 1.6); if (B.busy) return;
        act(t, 'trap', .6); dribbler = t; E.poss = 1 - sd; E.car = t.i; return;
      }
      const opts = mine.filter(p => !p.off && p !== car && p.i && fwd * (p.x - car.x) > -12).sort(() => R() - .5);
      const to = opts[0] || mine[1]; const lead = { x: clamp(to.x + fwd * 4, -L / 2 + 5, L / 2 - 5), z: to.z, isPt: 1 };
      go(to, lead.x, lead.z, 5);
      await fbPass(car, lead, dist(car, to) > 28 ? 'long' : 'pass'); if (B.busy) return;
      act(to, 'trap', .5); dribbler = to; E.car = to.i;
    } finally { fbIdle = 0; }
  }
  function fbTick(dt) {
    const b = ball();
    for (const sd of [0, 1]) E.pl[sd].forEach((p, i) => { if (B.busy || p.off) return; const s = fbSpot(sd, i);
      const presser = E.poss !== sd && i && E.pl[sd].filter(q => q.i && !q.off).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0] === p;
      if (p === dribbler || (flight && Math.hypot(p.tx - flight.tx, p.tz - flight.tz) < 1)) return;
      if (presser) go(p, b.x + sgn(sd) * 1.6, b.z, 4.6); else go(p, s[0], s[1], Math.hypot(s[0] - p.x, s[1] - p.z) > 6 ? 4.5 : 2.2);
      p.base = i === 0 ? 'gkready' : null; p.look = [b.x, b.z]; });
    const r = extras[0]; if (r) { go(r, clamp(b.x - 9, -L / 2 + 6, L / 2 - 6), clamp(b.z * .4 - 9, -W / 2 + 3, W / 2 - 3), 4); r.look = [b.x, b.z]; }
    if (!B.busy) fbPlay();
  }
  async function fbKickoff(conceding) {   /* Law 8: every player in his own half, the team that conceded kicks off from the centre */
    for (const sd of [0, 1]) E.pl[sd].forEach((p, i) => { if (p.off) return; const s = fbSpot(sd, i, 'ko'); go(p, s[0], s[1], 2.4); p.act = null; p.base = i ? null : 'gkready'; });
    const t = E.pl[conceding][9], t2 = E.pl[conceding][10]; go(t, sgn(conceding) * .4, 0, 2.4); go(t2, sgn(conceding) * 1.2, 3, 2.4);
    ball().x = 0; ball().z = 0; ball().y = .11; flight = null; dribbler = null;
    await wait(2.6); E.poss = conceding; E.car = 9; dribbler = t; fbChain = 0;
  }
  async function fbGoal(ev) {
    const s = ev.side, att = -sgn(s), mine = E.pl[s], opp = E.pl[1 - s], gx = att * L / 2;
    const pen = ev.ty === 'pen', og = ev.ty === 'og';
    E.poss = s; flight = null;
    const st = mine[9 + Math.floor(R() * 2)], wing = mine[pick([5, 8])], gk = opp[0];
    if (ev.scorer) st.name = ev.scorer;
    if (pen) {   /* Law 14: ball on the penalty mark, keeper on his line, everyone else outside the area and behind the ball */
      const spotX = gx - att * 11; B.say(ev.pre || 'Penalty!');
      for (const sd of [0, 1]) E.pl[sd].forEach(p => { if (p === st || p === gk || p.off) return; go(p, gx - att * (18.5 + R() * 6), (R() - .5) * 30, 3); });
      go(gk, gx - att * .3, 0, 2.5); gk.base = 'gkready'; dribbler = null; Object.assign(ball(), { x: spotX, z: 0, y: .11 });
      go(st, spotX - att * 5, -1.5, 2); await wait(2.6); st.face = [gx, 0]; go(st, spotX - att * .5, -.3, 4.5); await wait(1.0);
      const z = pick([-2.7, 2.7]), y = .5 + R() * 1.4; act(gk, 'dive', 1.0); gk.dir = z > 0 ? -1 : 1; gk.diveZ = -z * .6;
      await fbPass(st, { x: gx + att * .8, z, y, isPt: 1 }, 'shot');
    } else {
      /* build-up: midfield to the wing, the wing beats his man, cut-back or cross, first-time finish */
      const mid = mine[6 + Math.floor(R() * 2)]; Object.assign(ball(), { x: gx - att * 52, z: (R() - .5) * 10, y: .11 }); flight = null;
      mid.x = ball().x - att * .6; mid.z = ball().z; mid.tx = mid.x; mid.tz = mid.z; dribbler = mid; B.busy = 1;
      for (const p of mine) if (p.i > 4) go(p, gx - att * (22 + R() * 14), (R() - .5) * W * .7, 5.2);
      const wz = (wing.i === 5 ? -1 : 1) * W * .36; go(wing, gx - att * 30, wz, 5.5); go(mid, mid.x + att * 6, mid.z, 4); await wait(1.1);
      await fbPass(mid, { x: gx - att * 28, z: wz, isPt: 1 }, 'long'); act(wing, 'trap', .5); dribbler = wing;
      const back = opp[wing.i === 5 ? 4 : 1]; go(back, gx - att * 20, wz * .9, 5);
      go(wing, gx - att * 12, wz * .82, 6.2); go(st, gx - att * 14, -wz * .12, 5.8); await wait(1.5);
      const shooter = og ? opp[2] : st; const sx = gx - att * (og ? 4 : 11 + R() * 4), sz = og ? 1 : (R() - .5) * 6;
      go(st, sx, sz, 6.5); if (og) go(shooter, sx + att * .5, sz, 6);
      await fbPass(wing, { x: sx, z: sz, isPt: 1 }, 'pass'); dribbler = null;
      const z = (R() < .5 ? -1 : 1) * (1.2 + R() * 2.2), y = .25 + R() * 1.6;
      gk.base = 'gkready'; setTimeout0(() => { act(gk, 'dive', 1.0); gk.dir = z > 0 ? -1 : 1; }, .12);
      await fbPass(shooter, { x: gx + att * .9, z, y, isPt: 1 }, 'shot');
    }
    /* in the net */
    const b = ball(); B.fx('goal', { sg: att, z: b.z, y: b.y, col: E.cols[s] }); B.big(ev.word || 'GOAL!', true); B.sfx('cheer2');
    fly([gx + att * 1.85, .12, b.z * .9], .5, .05, 'arc');
    /* celebration: the scorer runs to the corner flag arms out and knee-slides, team-mates chase him, the other side drops */
    const hero = og ? st : st, cz = (hero.z >= 0 ? 1 : -1) * (W / 2 - 2.5), cx = gx - att * 3;
    hero.face = null; act(hero, 'airplane', 1.2, 'airplane'); go(hero, cx, cz, 6.4);
    mine.forEach((p, i) => { if (p !== hero && i && !p.off) { p.base = null; go(p, cx - att * (2 + R() * 3), cz - Math.sign(cz) * (1 + R() * 3), 5 + R()); } });
    opp.forEach((p, i) => { if (p.off) return; p.base = i ? pick(['hips', 'dejected', 'hips']) : 'rest'; act(p, p.base, 2); go(p, p.x + att * 2, p.z, 1.2); });
    E.camFocus = hero;
    await until(() => Math.hypot(hero.x - cx, hero.z - cz) < 3, 4.5);
    act(hero, 'slide', 1.1, null); go(hero, cx + att * 1.2, cz, 3); await wait(1.4);
    hero.base = 'cheer'; mine.forEach((p, i) => { if (i && !p.off) { p.base = 'cheer'; act(p, 'cheer', 1.4); } });
    await wait(2.4);
    E.camFocus = null; mine.forEach(p => { p.base = null; p.act = null; }); opp.forEach(p => { p.base = null; p.act = null; });
    await fbKickoff(1 - s);
  }
  /* timers inside the brain clock */
  function setTimeout0(fn, s) { wait(s).then(fn); }
  async function fbCard(ev) {
    const team = E.pl[ev.side], p = team.find(q => q.name && ev.pl && q.name === ev.pl) || team[1 + Math.floor(R() * 9)], r = extras[0];
    if (ev.pl) p.name = ev.pl; dribbler = null; flight = null;
    go(p, p.x, p.z, .1); p.base = 'hips'; act(p, 'hips', 1); go(r, p.x + 2, p.z - 1.2, 5.5); r.look = [p.x, p.z];
    await until(() => arrived(r, .6), 4); r.face = [p.x, p.z]; r.card = ev.red ? 'r' : 'y'; act(r, 'card', 3, 'card'); B.big(ev.word, ev.red); B.say(ev.text);
    await wait(2.4); r.card = null; r.base = null; r.act = null; r.face = null;
    if (ev.red) { p.base = 'dejected'; act(p, 'dejected', 1); go(p, p.x, -(W / 2 + 3), 1.4); await wait(3.5); p.off = 1; }
    p.base = null; p.act = null;
  }
  async function fbShootout(ev) {
    const s = ev.side, att = 1, mine = E.pl[s], opp = E.pl[1 - s], gx = L / 2, spotX = gx - 11, st = mine[1 + Math.floor(R() * 10)], gk = opp[0];
    if (ev.pl) st.name = ev.pl;
    for (const sd of [0, 1]) E.pl[sd].forEach(p => { if (p === st || p === gk || p.off) return; go(p, 0, (sd ? 1 : -1) * 2 + (p.i - 5) * .9, 2.2); p.base = 'hips'; });
    go(gk, gx - .3, 0, 3); gk.base = 'gkready'; dribbler = null; flight = null; Object.assign(ball(), { x: spotX, z: 0, y: .11 });
    go(st, spotX - 5, -1.5, 3); await wait(2.4); go(st, spotX - .5, -.3, 4.5); await wait(.95);
    const z = pick([-2.6, 2.6]); act(gk, 'dive', 1); gk.dir = ev.ok ? (z > 0 ? 1 : -1) : (z > 0 ? -1 : 1);
    await fbPass(st, { x: ev.ok ? gx + .9 : gx - .2, z: ev.ok ? z : z * .6, y: ev.ok ? 1 : .6, isPt: 1 }, 'shot');
    if (ev.ok) { B.fx('goal', { sg: att, z, y: 1, col: E.cols[s] }); B.big('SCORED', false); act(st, 'fist', 1.2); }
    else { B.fx('penaltyMiss', { x: gx - .3, z: z * .6 }); B.big('SAVED', false); fly([gx - 6, .11, z * 1.5], .6, .4); act(st, 'dejected', 2, null); act(gk, 'fist', 1.2); }
    await wait(2.2); mine.concat(opp).forEach(p => { p.base = null; p.act = null; });
  }

  /* =================================================== KABADDI =================================================== */
  const KB = { slotX: [5.6, 5.15, 4.95, 4.85, 4.95, 5.15, 5.6], slotZ: [-3.55, -2.4, -1.2, 0, 1.2, 2.4, 3.55], raider: [0, 0] };
  const kbMat = sd => E.pl[sd].filter(p => !p.sit && !p.off);
  function kbSeat(p) { const sd = p.sd, list = E.pl[sd].filter(q => q.sit); const k = list.indexOf(p); return [sgn(sd) * (L / 2 + 1.75), -1.8 + k * .6]; }
  function kbForm(sd, defending, raider) {
    const on = kbMat(sd).filter(p => p !== raider), n = on.length;
    on.forEach((p, j) => { if (p.busy) return;
      const slot = n >= 7 ? j : Math.round(j * 6 / Math.max(1, n - 1)) , s = n === 1 ? 3 : slot;
      if (defending) { const rz = KB.rz || 0; go(p, sgn(sd) * KB.slotX[s], KB.slotZ[s] * (n < 5 ? 1.05 : 1) + rz * .25, 2.6); p.base = 'def'; p.look = raider ? [raider.x, raider.z] : [0, 0]; }
      else { go(p, sgn(sd) * (2.3 + (j % 2) * 1.0), (j - (n - 1) / 2) * 1.15, 1.6); p.base = j % 3 === 0 ? 'clap' : j % 3 === 1 ? 'hips' : null; p.look = raider ? [raider.x, raider.z] : [0, 0]; }
      p.face = [0, p.tz]; });
    E.pl[sd].filter(p => p.sit).forEach(p => { const s = kbSeat(p); go(p, s[0], s[1], 1.8); p.face = [0, s[1]]; if (arrived(p, .4)) p.base = 'sit'; });
  }
  function kbTick() { const r = KB.cur; for (const sd of [0, 1]) kbForm(sd, r ? r.sd !== sd : sd !== E.nxt, r); }
  function kbSendOut(p) { p.sit = 1; p.base = null; p.act = null; p.look = null; }
  function kbRevive(sd, n) { const out = E.pl[sd].filter(p => p.sit); for (let k = 0; k < n && k < out.length; k++) { out[k].sit = 0; out[k].base = null; } }
  async function kbRaid(ev) {
    const r = ev.tm, d = 1 - r, own = sgn(r), opp = -own; const cands = kbMat(r); if (!cands.length) return;
    const raider = cands[(KB.raider[r]++) % cands.length]; KB.cur = raider; if (ev.raider) raider.name = ev.raider;
    raider.busy = 1; raider.base = null;
    /* walk up to the mid line in his own court, slap the thigh, start the chant */
    go(raider, own * .7, 0, 2); await until(() => arrived(raider, .3), 4); raider.face = [opp * 4, 0];
    act(raider, 'thigh', .55); await wait(.6); act(raider, 'cant', .7, 'cant'); B.say(ev.pre || 'Raid on. Kabaddi, kabaddi, kabaddi...');
    go(raider, opp * .6, 0, 2.2); await until(() => raider.x * opp > 0, 3); B.fx('midline', {});
    /* must cross the baulk line */
    go(raider, opp * 3.95, (R() - .5) * 2, 2.2); await until(() => arrived(raider, .35), 4); KB.rz = raider.z;
    for (let k = 0; k < 2; k++) { const z = clamp(raider.z + (R() < .5 ? -1 : 1) * (1 + R()), -3, 3); go(raider, opp * (3.8 + R() * .5), z, 1.8); KB.rz = z; await wait(.75); }
    const defs = kbMat(d), touched = [];
    if (ev.ty === 'raid') {
      for (let k = 0; k < ev.n; k++) { const v = defs.filter(p => !touched.includes(p)).sort((a, b) => dist(a, raider) - dist(b, raider))[0]; if (!v) break;
        const ang = Math.atan2(v.z - raider.z, v.x - raider.x), tx = v.x - Math.cos(ang) * 1.05, tz = v.z - Math.sin(ang) * 1.05;
        go(raider, tx, tz, 3.2); await until(() => arrived(raider, .3), 2.2); raider.face = [v.x, v.z];
        act(raider, k % 2 ? 'toe' : 'touch', .55); await wait(.28); B.fx('touch', { x: v.x, z: v.z }); act(v, 'fall', .9); v.busy = 1; touched.push(v); await wait(.35); }
      if (ev.b) { go(raider, opp * 4.85, raider.z, 2.6); await until(() => arrived(raider, .3), 2.5); act(raider, 'bonus', .8); await wait(.4); B.fx('bonus', { sx: opp, x: raider.x, z: raider.z }); await wait(.45); }
    } else if (ev.ty === 'tackle') {
      const v = defs.sort((a, b) => dist(a, raider) - dist(b, raider))[0]; if (v) { go(raider, (v.x + raider.x) / 2, (v.z + raider.z) / 2, 2.6); await wait(.4); act(raider, 'touch', .55); }
    }
    raider.face = null;
    if (ev.ty === 'tackle') {
      /* the defence closes: the nearest dives for the ankle, the next two wrap him; he goes down in their half */
      const cl = defs.sort((a, b) => dist(a, raider) - dist(b, raider)).slice(0, Math.min(3, defs.length)); go(raider, opp * 2.6, raider.z, 4);
      cl.forEach((p, j) => { p.busy = 1; p.base = null; go(p, raider.x + opp * (.7 + j * .4), raider.z + (j - 1) * .6, 5.5); });
      await wait(.35); if (cl[0]) { act(cl[0], 'ankle', .9); cl[0].face = [raider.x, raider.z]; }
      await wait(.4); act(raider, 'fall', .9); go(raider, raider.x, raider.z, .1); B.fx(ev.sup ? 'superTackle' : 'tackle', { x: raider.x, z: raider.z }); B.big(ev.word, ev.sup); B.sfx(ev.sup ? 'cheer2' : 'cheer');
      cl.slice(1).forEach(p => { act(p, 'def', .6); p.face = [raider.x, raider.z]; });
      await wait(1.6); cl.forEach(p => { p.busy = 0; p.act = null; p.face = null; });
      raider.busy = 0; raider.act = null; kbSendOut(raider);
    } else {
      /* back to his own court: two defenders chase, one dives for the ankle and misses */
      go(raider, own * 1.3, raider.z * .5, 6); const ch = defs.filter(p => !touched.includes(p)).sort((a, b) => dist(a, raider) - dist(b, raider)).slice(0, ev.ty === 'empty' ? 1 : 2);
      ch.forEach(p => { p.busy = 1; go(p, opp * .4, raider.z, 5.2); }); if (ch[0] && ev.ty === 'raid') wait(.35).then(() => { act(ch[0], 'ankle', .9); });
      await until(() => raider.x * own > .2, 3); B.fx('midline', {});
      if (ev.ty === 'raid') { const sr = ev.n >= 3 || (ev.n >= 2 && ev.b); if (sr) B.fx('superRaid', { sx: opp }); B.big(ev.word, sr || ev.n >= 2); B.sfx(sr ? 'cheer2' : 'cheer'); act(raider, sr ? 'cheer' : 'fist', 1.2); }
      else if (ev.ty === 'dod') { B.big(ev.word, false); act(raider, 'dejected', 1.6); }
      else { act(raider, 'hips', 1.2); B.say(ev.text); }
      await wait(1.3); ch.forEach(p => { p.busy = 0; p.act = null; });
      touched.forEach(p => { p.busy = 0; p.act = null; kbSendOut(p); });
      raider.busy = 0; raider.act = null; if (ev.ty === 'dod') kbSendOut(raider);
    }
    KB.cur = null; KB.rz = 0;
    if (ev.allOut != null) { const lost = ev.allOut; B.fx('allOut', { sx: sgn(lost) }); B.big('ALL OUT', true); B.sfx('cheer2'); await wait(1.6); kbRevive(lost, 7); }
    kbReconcile(ev.out);
    await wait(1.2);
  }
  function kbReconcile(out) {   /* keep the people on the mat equal to the scorer's numbers */
    if (!out) return; for (const sd of [0, 1]) { const want = out[sd], have = E.pl[sd].filter(p => p.sit).length;
      if (have > want) kbRevive(sd, have - want); else if (have < want) kbMat(sd).slice(-(want - have)).forEach(kbSendOut); }
  }

  /* =================================================== VOLLEYBALL =================================================== */
  /* FIVB positions for the side at x<0 facing +x: front row 4 3 2 (left to right), back row 5 6 1. Side 1 is the mirror. */
  const VBPOS = { 1: [-6.6, 3], 2: [-1.9, 3], 3: [-1.9, 0], 4: [-1.9, -3], 5: [-6.6, -3], 6: [-6.6, 0] };
  const vbRot = [0, 0];
  const beach = key === 'vbb';
  function vbSlot(sd, i) { const n = sp.n; if (beach) { const z = i ? 2 : -2; return { pos: i ? 1 : 5, xy: [sgn(sd) * 5, z * (sd ? -1 : 1)] }; }
    const pos = ((i + vbRot[sd]) % 6) + 1, b = VBPOS[pos]; return { pos, xy: [b[0] * (sd ? -1 : 1), b[1] * (sd ? -1 : 1)] }; }
  const vbAt = (sd, pos) => E.pl[sd].find((p, i) => vbSlot(sd, i).pos === pos) || E.pl[sd][0];
  function vbBase(sd, receiving) { E.pl[sd].forEach((p, i) => { if (p.busy) return; const s = vbSlot(sd, i); let [x, z] = s.xy;
      if (receiving && !beach && s.pos !== 3 && s.pos !== 2) x = sgn(sd) * 5.6;   /* W-shaped reception: passers drop back */
      go(p, x, z, 2.6); p.base = 'ready'; p.face = [0, p.tz]; p.look = [ball().x, ball().z]; }); }
  function vbTick() { if (!B.busy) { vbBase(0, E.srv !== 0); vbBase(1, E.srv !== 1); } }
  function vbServerPlace(sd) { return [sgn(sd) * (L / 2 + 1.6), (sd ? -1 : 1) * 2.4]; }
  async function vbHit(p, kind, to, dur, apex) { /* move under the ball, play it */
    const pre = { dig: .28, set: .4, spike: .58, serveV: .62, block: .45 }[kind] || .3, ad = { dig: .7, set: .7, spike: 1.05, serveV: 1.25, block: 1.0 }[kind] || .7;
    act(p, kind, ad); await wait(ad * pre); await fly(to, dur, apex, 'arc');
  }
  async function vbRally(ev) {
    const win = ev.side, srv = E.srv, rcv = 1 - srv; B.busy = 1;
    const server = beach ? E.pl[srv][E.bsrv = ((E.bsrv || 0) + (ev.sideOut ? 1 : 0)) % 2] : vbAt(srv, 1);
    vbBase(rcv, true); vbBase(srv, false); server.busy = 1; const sp0 = vbServerPlace(srv); go(server, sp0[0], sp0[1], 2.4);
    await until(() => arrived(server, .3), 3.5); server.face = [0, 0]; Object.assign(ball(), { x: server.x - sgn(srv) * .4, y: 1.2, z: server.z, hidden: 0 }); flight = null;
    await wait(.5); B.fx('serve', { x: server.x, z: server.z });
    /* the serve */
    const rp = beach ? E.pl[rcv][R() < .5 ? 0 : 1] : vbAt(rcv, pick([5, 6, 1])); let land = [sgn(rcv) * (3.5 + R() * 4), .9, (R() - .5) * 6];
    const ace = win === srv && R() < .3; if (!ace) { go(rp, land[0], land[2], 4); } else land = [sgn(rcv) * (5 + R() * 3), .12, (R() < .5 ? -1 : 1) * (2.5 + R() * 1.5)];
    act(server, 'serveV', 1.25); await wait(.55); ball().y = 3.1; await wait(.22);
    B.fx('spikeTrail', { dur: .5 }); await fly(land, .95, 1.6, 'arc'); server.busy = 0; server.face = null;
    if (ace) { act(rp, 'dig', .7); go(rp, rp.x, rp.z + (land[2] - rp.z) * .6, 4); B.fx('ace', { sx: sgn(rcv), x: land[0], z: land[2] }); B.big(ev.word || 'ACE!', true); return vbAfter(ev); }
    /* attack ladder: whoever has the ball passes, sets, spikes; the other side blocks. Rally length 1..3 attacks */
    let side = rcv, n = win === rcv ? pick([1, 1, 3]) : pick([2, 2]);
    for (let k = 0; k < n; k++) {
      const s = side, o = 1 - s, isLast = k === n - 1;
      const passer = k === 0 ? rp : (beach ? E.pl[s][0] : vbAt(s, pick([5, 6, 1])));
      const setter = beach ? E.pl[s].find(p => p !== passer) : vbAt(s, 2), hitter = beach ? passer : vbAt(s, pick([4, 3, 2].filter(x => vbAt(s, x) !== setter)));
      go(setter, sgn(s) * 1.2, (s ? -1 : 1) * .8, 4.5); go(hitter, sgn(s) * 4.2, hitter.z, 3.5);
      if (k > 0) { go(passer, ball().x, ball().z, 4.5); await wait(.2); }
      await vbHit(passer, 'dig', [setter.tx, 2.2, setter.tz], .9, 1.8);
      go(hitter, sgn(s) * 1.6, setter.tz + (s ? 1 : -1) * 1.4 * (beach ? 0 : 1), 3.6); hitter.face = [0, hitter.tz];
      await vbHit(setter, 'set', [sgn(s) * 1.1, 3.1, hitter.tz], .85, 1.2);
      /* block: front-row opponents jump at the net in front of the hitter */
      const blockers = beach ? [E.pl[o][0]] : [vbAt(o, 2), vbAt(o, 3), vbAt(o, 4)].filter(p => Math.abs(p.z - hitter.z) < 3.2).slice(0, 2);
      blockers.forEach(b => { b.busy = 1; go(b, sgn(o) * .45, hitter.z + (b.z > hitter.z ? .4 : -.4), 4); b.face = [0, b.tz]; });
      const stuff = isLast && win === o && R() < .5;
      wait(.35).then(() => blockers.forEach(b => act(b, 'block', 1.0)));
      act(hitter, 'spike', 1.05); await wait(.6); B.fx('spikeTrail', { dur: .4 });
      if (isLast && win === s) { const lx = sgn(o) * (2 + R() * 6), lz = (R() - .5) * 7; await fly([lx, .12, lz], .38, .1); B.fx('kill', { x: lx, z: lz }); B.big(ev.word || 'KILL!', true); break; }
      if (stuff) { await fly([sgn(o) * .3, 2.9, hitter.z], .12, 0); B.fx('blockWall', { x: 0, z: hitter.z }); const lx = sgn(s) * (1 + R() * 2.5); await fly([lx, .12, hitter.z + (R() - .5) * 2], .4, .3); B.fx('kill', { x: lx, z: hitter.z }); B.big('BLOCK!', true); break; }
      /* dug: the ball goes over and the other side plays it */
      const dz = (R() - .5) * 6, dx = sgn(o) * (4 + R() * 3); const dg = beach ? E.pl[o][1] : vbAt(o, pick([5, 6, 1])); go(dg, dx, dz, 4.5);
      await fly([dx, .9, dz], .45, .2); blockers.forEach(b => { b.busy = 0; }); side = o;
      if (k === n - 1) { /* safety: the rally must end with the winner's point */ const lx = sgn(1 - win) * 4, lz = 0; await fly([lx, .12, lz], .5, .8); B.fx('kill', { x: lx, z: lz }); }
    }
    return vbAfter(ev);
  }
  async function vbAfter(ev) {
    const win = ev.side; B.sfx('cheer');
    E.pl[win].forEach(p => { p.busy = 0; go(p, sgn(win) * 3.2 + (R() - .5), (R() - .5) * 2.2, 3.2); p.base = 'clap'; act(p, R() < .5 ? 'cheer' : 'clap', 1.2); });
    E.pl[1 - win].forEach(p => { p.busy = 0; p.base = R() < .5 ? 'hips' : null; act(p, 'hips', 1.2); go(p, p.x, p.z, .5); });
    await wait(2.2);
    if (ev.sideOut && !beach) { vbRot[win] = (vbRot[win] + 5) % 6; B.say(ev.rotText || 'Side-out: they rotate one place clockwise.'); }
    E.srv = win; E.pl.forEach(t => t.forEach(p => { p.base = 'ready'; p.act = null; }));
    vbBase(0, win !== 0); vbBase(1, win !== 1); await wait(1.4);
  }

  /* =================================================== BADMINTON =================================================== */
    function bdServePlaces(srvSide, score) {   /* BWF: even score -> right service court, odd -> left; receiver diagonally opposite */
    const right = score % 2 === 0, sideZ = sd => (sd ? 1 : -1) * (right ? 1 : -1) * 1.25;
    return { s: [sgn(srvSide) * 2.6, sideZ(srvSide)], r: [-sgn(srvSide) * 3.2, -sideZ(srvSide)] };
  }
  function bdTick() { if (B.busy) return; const pl = [E.pl[0][0], E.pl[1][0]], sc = E.bdScore || [0, 0], srv = E.srv || 0, sp2 = bdServePlaces(srv, sc[srv]);
    go(pl[srv], sp2.s[0], sp2.s[1], 2); go(pl[1 - srv], sp2.r[0], sp2.r[1], 2); pl.forEach(p => { p.base = 'bready'; p.face = [0, p.tz]; p.look = [ball().x, ball().z]; p.racket = 1; });
    Object.assign(ball(), { x: pl[srv].x - sgn(srv) * .35, y: .95, z: pl[srv].z + .2, hidden: 0 }); }
  async function bdStroke(p, kind, to, dur, apex) { const pre = { clear: .55, smash: .58, lunge: .45, lift: .55, serveB: .62 }[kind] || .5, ad = { clear: .8, smash: .95, lunge: .75, lift: .75, serveB: .85 }[kind] || .8;
    act(p, kind, ad); await wait(ad * pre); if (kind === 'smash') B.fx('smashTrail', { dur: .4 }); await fly(to, dur, apex, 'shuttle'); }
  async function bdRally(ev) {
    const win = ev.side, srv = E.srv, pl = [E.pl[0][0], E.pl[1][0]]; B.busy = 1;
    const sc = E.bdScore || [0, 0], sp2 = bdServePlaces(srv, sc[srv]);
    go(pl[srv], sp2.s[0], sp2.s[1], 2); go(pl[1 - srv], sp2.r[0], sp2.r[1], 2); await wait(1.0);
    const s = pl[srv], r = pl[1 - srv]; Object.assign(ball(), { x: s.x - sgn(srv) * .35, y: .95, z: s.z + .2, hidden: 0 }); flight = null; B.fx('serve', { x: s.x, z: s.z });
    /* singles high serve to the back of the diagonal court */
    await bdStroke(s, 'serveB', [-sgn(srv) * 5.9, 2.2, r.z], 1.25, 4.6);
    let hitter = r, other = s, n = 2 + Math.floor(R() * 3); if ((n % 2 === 0) !== (win === srv)) n++;   /* the last stroke is played by the winner */
    for (let k = 0; k < n; k++) {
      const hs = hitter === pl[0] ? 0 : 1, last = k === n - 1, os = 1 - hs, b = ball();
      const kind = last ? pick(['smash', 'smash', 'lunge']) : b.y > 1.6 ? pick(['clear', 'clear', 'smash']) : pick(['lift', 'lunge']);
      go(hitter, b.x + sgn(hs) * (kind === 'lunge' ? .9 : .4), b.z + (kind === 'lunge' ? 0 : .3), 4.6); hitter.face = [0, hitter.z];
      const deep = kind === 'clear' || kind === 'lift', tz = (R() - .5) * 4.4, tx = -sgn(hs) * (last ? 2 + R() * 3 : deep ? 5.6 : kind === 'lunge' ? 1.6 : 3.8), ty = last ? .04 : deep ? 2.1 : 1.0;
      if (!last) go(other, tx + sgn(os) * .3, tz, 4.8);
      else go(other, lerp(other.x, tx, .6), lerp(other.z, tz, .6), 4.8);
      await bdStroke(hitter, kind, [tx, ty, tz], last ? (kind === 'smash' ? .42 : .7) : deep ? 1.25 : kind === 'smash' ? .5 : .8, last ? (kind === 'smash' ? .1 : .6) : deep ? 4.2 : 1.1);
      go(hitter, sgn(hs) * 3.4, 0, 3.4);   /* back to base after every shot */
      if (last) { act(other, 'lunge', .75); B.fx('rallyWin', { sx: sgn(os), x: tx, z: tz }); B.big(ev.word || (kind === 'smash' ? 'SMASH!' : 'WINNER'), kind === 'smash'); B.sfx('cheer'); }
      const t = hitter; hitter = other; other = t;
    }
    await wait(.6); act(pl[win], 'fist', 1.3); pl[1 - win].base = 'hips'; act(pl[1 - win], 'hips', 1.2);
    await wait(1.8); pl.forEach(p => { p.base = 'bready'; p.act = null; }); E.srv = win;
  }

  /* =================================================== shared API =================================================== */
  B.init = function (e, m) {
    E = e; E.cols = E.cols || ['#c62828', '#1565c0'];
    const n = key === 'football' ? 11 : key === 'kabaddi' ? 7 : sp.n;
    E.pl = [0, 1].map(sd => Array.from({ length: n }, (_, i) => P(sd, i, 0, 0)));
    E.ball = E.ball || { x: 0, y: .11, z: 0 }; E.ball.hidden = 0;
    if (key === 'football') { B.kit = 'soccer'; E.pl.forEach((t, sd) => t.forEach((p, i) => { p.role = FB.roles[i]; const s = fbSpot(sd, i, 'ko'); p.x = p.tx = s[0]; p.z = p.tz = s[1]; p.base = i ? null : 'gkready'; }));
      extras.length = 0; extras.push(Object.assign(P(2, 0, -8, -10), { role: 'REF', kit: 'soccer', col: '#111418' })); E.ex = extras; E.poss = 0; E.car = 9; dribbler = E.pl[0][9]; }
    else if (key === 'kabaddi') { B.kit = 'vest'; E.ball.hidden = 1; E.nxt = 0; E.pl.forEach((t, sd) => t.forEach((p, i) => { p.x = p.tx = sgn(sd) * KB.slotX[i]; p.z = p.tz = KB.slotZ[i]; p.base = 'def'; })); }
    else if (key === 'vb' || key === 'vbb') { B.kit = 'court'; E.srv = 0; E.pl.forEach((t, sd) => t.forEach((p, i) => { const s = vbSlot(sd, i); p.x = p.tx = s.xy[0]; p.z = p.tz = s.xy[1]; p.base = 'ready'; })); }
    else { B.kit = 'court'; E.srv = 0; E.pl.forEach((t, sd) => t.forEach(p => { p.x = p.tx = sgn(sd) * 3.4; p.z = p.tz = 0; p.base = 'bready'; p.racket = 1; })); }
    if (m) B.sync(m, opt.helpers || {}, true);
  };
  /* compare the scorer's match with what we have shown; return the new moments to act out, in order */
  B.seen = { n: -1 };
  B.sync = function (m, H, first) {
    const out = [], tn = m.tn || ['Team 1', 'Team 2'];
    if (key === 'football') { const ev = m.ev || [];
      if (first || B.seen.n < 0) { B.seen.n = ev.length; return out; }
      for (const e of ev.slice(B.seen.n)) { const tm = +e.tm || 0;
        if (e.ty === 'goal' || e.ty === 'pen') out.push({ kind: 'goal', ty: e.ty, side: tm, scorer: e.pl || '', word: e.ty === 'pen' ? 'PENALTY GOAL' : 'GOAL!', big: true, pre: 'Penalty to ' + tn[tm] + '.' });
        else if (e.ty === 'og') out.push({ kind: 'goal', ty: 'og', side: tm ? 0 : 1, scorer: '', word: 'OWN GOAL', big: true });
        else if (e.ty === 'yc' || e.ty === 'rc') out.push({ kind: 'card', side: tm, pl: e.pl || '', red: e.ty === 'rc', word: e.ty === 'rc' ? 'RED CARD' : 'YELLOW CARD', text: (e.pl || 'A player') + ' of ' + tn[tm] + ' is shown a ' + (e.ty === 'rc' ? 'red' : 'yellow') + ' card.' });
        else if (e.ty === 'pk') out.push({ kind: 'pk', side: tm, ok: !!e.ok, pl: e.pl || '', text: (e.pl || tn[tm]) + (e.ok ? ' scores' : ' is saved') + ' in the shoot-out.' }); }
      B.seen.n = ev.length; }
    else if (key === 'kabaddi') { const log = m.log || [];
      if (first || B.seen.n < 0) { B.seen.n = log.length; if (H.kbState) { const st = H.kbState(m); E.nxt = st.nxt; kbReconcile(st.out); } return out; }
      for (let k = B.seen.n; k < log.length; k++) { const e = log[k], part = Object.assign({}, m, { log: log.slice(0, k + 1) }), prev = Object.assign({}, m, { log: log.slice(0, k) });
        const st = H.kbState ? H.kbState(part) : { out: [0, 0], ao: [0, 0], sc: [0, 0] }, st0 = H.kbState ? H.kbState(prev) : st, t = +e.tm || 0, dd = 1 - t;
        const allOut = st.ao[0] > st0.ao[0] ? 0 : st.ao[1] > st0.ao[1] ? 1 : null, sup = e.ty === 'tackle' && (7 - st0.out[dd]) <= 3;
        const n = Math.min(+e.n || 0, 7 - st0.out[dd]), sr = n >= 3 || (n >= 2 && e.b);
        const word = e.ty === 'raid' ? (sr ? 'SUPER RAID' : n + (e.b ? 1 : 0) > 1 ? '+' + (n + (e.b ? 1 : 0)) + ' RAID' : e.b && !n ? 'BONUS' : 'RAID POINT') : e.ty === 'tackle' ? (sup ? 'SUPER TACKLE' : 'TACKLE') : e.ty === 'dod' ? 'DO OR DIE: OUT' : 'EMPTY RAID';
        const text = e.ty === 'raid' ? `${tn[t]} raid: ${n} touch${n === 1 ? '' : 'es'}${e.b ? ' and the bonus' : ''}. ${st.sc[0]} - ${st.sc[1]}.` : e.ty === 'tackle' ? `${sup ? 'Super tackle' : 'Tackle'} by ${tn[dd]}. ${st.sc[0]} - ${st.sc[1]}.` : e.ty === 'dod' ? `Do-or-die raid fails, ${tn[dd]} get the point.` : `Empty raid by ${tn[t]}.`;
        out.push({ kind: 'raid', ty: e.ty, tm: t, n, b: !!e.b, sup, allOut, out: st.out.slice(), word, text, big: sr || sup || allOut != null, side: e.ty === 'raid' ? t : dd });
        E.nxt = st.nxt; }
      B.seen.n = log.length; }
    else { const log = (m.log || []), pts = log.filter(e => e.w != null);
      if (first || B.seen.n < 0) { B.seen.n = pts.length; if (H.rsState) { const st = H.rsState(m); E.srv = st.srv; E.bdScore = st.gs.slice(); } return out; }
      for (let k = B.seen.n; k < pts.length; k++) { let cnt = 0; const idx = log.findIndex(e => e.w != null && cnt++ === k), part = Object.assign({}, m, { log: log.slice(0, idx + 1) }), prev = Object.assign({}, m, { log: log.slice(0, idx) });
        const st = H.rsState ? H.rsState(part) : { srv: pts[k].w, gs: [0, 0], note: '' }, st0 = H.rsState ? H.rsState(prev) : { srv: E.srv, gs: [0, 0] }, w = +pts[k].w;
        out.push({ kind: 'rally', side: w, srv: st0.srv, sideOut: w !== st0.srv, score0: st0.gs.slice(), score: st.gs.slice(), note: st.note || '', text: `Point ${tn[w]}. ${st.gs[0]} - ${st.gs[1]}.${st.note ? ' ' + st.note + '.' : ''}`, word: '', big: false }); }
      B.seen.n = pts.length; }
    return out;
  };
  B.scene = async function (ev) {
    B.busy = 1;
    try {
      if (key === 'football') { if (ev.kind === 'goal') await fbGoal(ev); else if (ev.kind === 'card') await fbCard(ev); else if (ev.kind === 'pk') await fbShootout(ev); }
      else if (key === 'kabaddi') await kbRaid(ev);
      else if (key === 'vb' || key === 'vbb') { E.srv = ev.srv; await vbRally(ev); }
      else { E.srv = ev.srv; E.bdScore = ev.score0; await bdRally(ev); E.bdScore = ev.score; }
      if (ev.text && key !== 'football') B.say(ev.text);
    } finally { B.busy = 0; flight = null; }
  };
  /* a moment that is not acted out (too many queued): keep the state the next scenes rely on */
  B.skip = function (ev) {
    if (key === 'kabaddi') { if (ev.allOut != null) kbRevive(ev.allOut, 7); kbReconcile(ev.out); }
    else if (key === 'vb' || key === 'vbb') { if (ev.sideOut && !beach) vbRot[ev.side] = (vbRot[ev.side] + 5) % 6; E.srv = ev.side; }
    else if (key === 'bd' || key === 'bd15') { E.srv = ev.side; E.bdScore = ev.score; }
    else if (key === 'football' && ev.kind === 'card' && ev.red) { const p = E.pl[ev.side].find(q => q.name && q.name === ev.pl) || E.pl[ev.side][1 + Math.floor(R() * 9)]; p.off = 1; }
  };
  B.update = function (dt) {
    clock += dt; for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= clock) { const t = timers[i]; timers.splice(i, 1); t.res(); }
    if (key === 'football') fbTick(dt); else if (key === 'kabaddi') kbTick(dt); else if (key === 'vb' || key === 'vbb') vbTick(dt); else bdTick(dt);
    /* between points nobody stands frozen: a small weight shift and shuffle around the spot, like real players waiting for the next serve or raid */
    if (key !== 'football' && !B.busy && !(key === 'kabaddi' && KB.cur)) for (const t of E.pl) for (const p of t) { if (p.busy || p.sit || p.off) continue;
      const ph = p.ph0 == null ? (p.ph0 = R() * 6.28) : p.ph0; p.tx += Math.sin(clock * .8 + ph) * .16; p.tz += Math.sin(clock * .55 + ph * 1.7) * .12; }
    for (const t of E.pl) for (const p of t) move(p, dt); for (const p of extras) move(p, dt);
    ballStep(dt);
    const b = ball(); for (const t of E.pl) for (const p of t) if (!p.look && !p.sit) p.look = [b.x, b.z];
  };
  /* broadcast camera for each sport: steady, moves only when the play leaves the frame */
  const camS = { x: 0, t: null };
  B.cam = function () {
    const b = ball(), dtc = camS.t == null ? 1 / 60 : clamp(clock - camS.t, 0, .5); camS.t = clock;
    const ease = r => 1 - Math.pow(1 - r, dtc * 60);   /* same camera speed on a fast phone and a slow computer */
    if (key === 'football') { const f = E.camFocus || b, lim = E.camFocus ? L * .4 : L * .33, tx = clamp(f.x, -lim, lim);   /* a goal or penalty: the goal mouth comes fully into the picture */ if (Math.abs(tx - camS.x) > (E.camFocus ? 2 : 7)) camS.x += (tx - camS.x) * ease(.04); const z = E.camFocus ? -27 : -31; return { x: camS.x * .9, y: E.camFocus ? 13 : 15, z, lx: camS.x * .9, ly: 0, lz: E.camFocus ? clamp(E.camFocus.z * .25 + 3, -4, 12) : 3 }; }
    if (key === 'kabaddi') { const r = KB.cur, tx = r ? clamp(r.x * .45, -2, 2) : 0; camS.x += (tx - camS.x) * ease(.03); return { x: camS.x, y: 7.2, z: -11.5, lx: camS.x, ly: .6, lz: .8 }; }
    if (key === 'vb' || key === 'vbb') return { x: 0, y: beach ? 7 : 8, z: beach ? -14 : -16, lx: 0, ly: 1, lz: 0 };
    return { x: -(L / 2 + 5.5), y: 5.2, z: 0, lx: 1.5, ly: .6, lz: 0 };
  };
  /* what the 3D layer needs for one player */
  B.view = function (p) { return { act: p.act, at: p.at, dir: p.dir || 1, look: p.look, card: p.card || null, hold: !!(p.act && !['airplane', 'cheer', 'cant'].includes(p.act)) || p.sit, still: !!(p.act && /dive|slide|ankle|fall|sit|touch|toe|bonus|lunge|spike|block|serveV|smash|kick|shot/.test(p.act)), face: p.face, racket: !!p.racket, kit: p.kit || B.kit }; };
  B.clock = () => clock;
  return B;
}
