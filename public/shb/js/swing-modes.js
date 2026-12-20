// Scoring Heroes: three play modes on top of "Swing phone" (swing-bat.js). Written from scratch for Scoring Heroes.
//   1. Bowl phone   - tilt the phone to aim where the ball pitches (a ring on the pitch), then swing your arm like a bowler.
//                     Arm speed = pace (a slow arm is a slower ball), wrist roll during the action = swing or spin,
//                     bowling flat out costs accuracy. The 3D batter bats by itself. No sensor: drag to aim, flick up to bowl.
//   2. Easy timing  - for new players: a cue shows when to swing, and an early or late swing is pulled most of the way
//                     to the right moment. On by default; one tap turns it off.
//   3. Target chase - "20 off 6 balls" style challenges. Batting you chase the target; in Bowl phone mode you defend it.
// The pure parts (BowlDetector, aimFromTilt, deliveryFromBowl, ChaseGame) are sport-neutral and unit tested in node;
// the page wiring at the end runs only in the browser game and stays out of broadcast / embed views.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const DEG = Math.PI / 180;

// ---- aiming by tilt ----
// up = unit vector away from the ground in the phone's own axes (x right, y up the screen, z out of the screen).
// Angles are measured against the pose the phone was in when the mode started, so iPhone and Android (which report
// gravity with opposite signs) and any comfortable starting angle all behave the same.
export function tiltOf(up) { return { pitch: Math.atan2(up[2], up[1]), roll: Math.atan2(up[0], up[1]) }; }
export const AIM = { x0: 0.12, xR: 0.6, z0: -5.6, zFull: -1.4, zShort: -10.8, maxTilt: 24 * DEG };
// top of the phone tipped away = fuller (toward the batter), tipped back = shorter; tipped right = toward the
// right of the screen (the batter's leg side, -x), left = outside off (+x)
export function aimFromTilt(up, ref) {
  const t = tiltOf(up), r = ref ? tiltOf(ref) : { pitch: t.pitch, roll: t.roll };
  const p = clamp(wrap(t.pitch - r.pitch) / AIM.maxTilt, -1, 1), q = clamp(wrap(t.roll - r.roll) / AIM.maxTilt, -1, 1);
  const z = p >= 0 ? AIM.z0 + p * (AIM.zFull - AIM.z0) : AIM.z0 + -p * (AIM.zShort - AIM.z0);
  return { x: clamp(AIM.x0 + q * AIM.xR, -0.5, 0.75), z: clamp(z, AIM.zShort, AIM.zFull) };
}

// ---- the bowling arm ----
// feed({ t (ms), rate (deg/s, whole rotation speed), twist (deg/s about the phone's long axis), up }).
// A bowling action is one big fast turn of the arm; small movements only re-aim.
export const BOWL = { start: 260, real: 380, rest: 700, maxLen: 1100 };
export class BowlDetector {
  constructor(on = {}) { this.cb = { onAim: null, onStart: null, onBowl: null, ...on }; this.sw = null; this.last = -1e9; this.up = null; this.prevT = null; this.count = 0; }
  feed(s) {
    const dt = this.prevT == null ? 0 : clamp((s.t - this.prevT) / 1000, 0, 0.1); this.prevT = s.t;
    if (!this.sw) {
      if (s.rate < 60 && s.up) {   // steady hand: follow the tilt (smoothed, so the ring does not shake)
        this.up = this.up ? norm(this.up.map((v, i) => v * 0.8 + s.up[i] * 0.2)) : s.up.slice();
        this.cb.onAim && this.cb.onAim(this.up);
      }
      if (s.rate >= BOWL.start && s.t - this.last > BOWL.rest) { this.sw = { t0: s.t, peak: s.rate, tPeak: s.t, twist: 0, aimUp: this.up }; this.cb.onStart && this.cb.onStart(this.sw); }
      return null;
    }
    const w = this.sw; w.twist += (s.twist || 0) * dt;
    if (s.rate > w.peak) { w.peak = s.rate; w.tPeak = s.t; }
    const done = (s.rate < w.peak * 0.45 && s.t - w.tPeak > 40) || s.t - w.t0 > BOWL.maxLen;
    if (!done) return null;
    this.sw = null; this.last = s.t;
    if (w.peak < BOWL.real) return null;   // a wave of the hand, not a bowling action
    this.count++;
    const out = { peak: w.peak, twist: w.twist, dur: s.t - w.t0, aimUp: w.aimUp };
    this.cb.onBowl && this.cb.onBowl(out);
    return out;
  }
}
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

export function lengthName(z, x) {
  const L = z > -1.9 ? 'Yorker' : z > -4.2 ? 'Full' : z > -7.0 ? 'Good length' : z > -9.0 ? 'Short' : 'Bouncer';
  const line = x > 0.32 ? ', outside off' : x < -0.12 ? ', on the pads' : '';
  return L + line;
}
// What the arm action bowls. aim = {x, z} from the tilt; band = the bowler's own speed range and turn (game.html CRK.band()).
// rnd() in [0,1) for the scatter (Math.random in the game, seeded in tests).
export function deliveryFromBowl(b, aim, band, rnd = Math.random) {
  const [lo, hi] = band.k, f = clamp((b.peak - BOWL.real) / 900, 0, 1);
  const k = band.spin ? lo - 6 + f * (hi - lo + 8) : lo - 12 + f * (hi - lo + 14);
  const tw = b.twist || 0;
  let sw = 0, seam = 0;
  if (band.spin) seam = (band.turn || 0) * clamp(0.45 + Math.abs(tw) / 150, 0.45, 1.25);   // more wrist = more turn, the bowler's own direction
  else sw = clamp(tw / 80, -1, 1) * 0.7;                                                   // roll the wrist one way = in-swing, other way = out-swing
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const wild = clamp((f - 0.8) / 0.2, 0, 1);   // flat out = less control
  const z = clamp(aim.z + gauss() * (0.12 + 0.6 * wild), AIM.zShort, -1.3), x = clamp(aim.x + gauss() * (0.04 + 0.14 * wild), -0.55, 0.8);
  return { x, z, k, sw, seam, name: lengthName(z, x), effort: f, wild: wild > 0 };
}

// ---- target chase ----
export const CHASES = [{ target: 12, balls: 6, wickets: 2 }, { target: 20, balls: 6, wickets: 2 }, { target: 30, balls: 12, wickets: 3 }];
export class ChaseGame {
  constructor({ target, balls, wickets = 2, role = 'bat' }) { Object.assign(this, { target, balls, wickets, role, runs: 0, faced: 0, wk: 0, over: false, won: null }); }
  add({ r = 0, w = false }) {
    if (this.over) return this.state();
    this.faced++; this.runs += r || 0; if (w) this.wk++;
    const reached = this.runs >= this.target, out = this.faced >= this.balls || this.wk >= this.wickets;
    if (reached || out) { this.over = true; this.won = this.role === 'bat' ? reached : !reached; }
    return this.state();
  }
  state() {
    const need = Math.max(0, this.target - this.runs), left = this.balls - this.faced;
    let text;
    if (this.over) text = this.role === 'bat' ? (this.won ? `Won! ${this.runs} off ${this.faced}` : need === 1 ? 'Tied, one run short' : `Lost by ${need - 1} runs`) : (this.won ? `Defended! ${this.runs} off ${this.faced}` : `They got there: ${this.runs} off ${this.faced}`);
    else text = this.role === 'bat' ? `Need ${need} off ${left}` : `They need ${need} off ${left}`;
    return { runs: this.runs, faced: this.faced, wk: this.wk, need, left, over: this.over, won: this.won, text, role: this.role, target: this.target, balls: this.balls, wickets: this.wickets };
  }
}

// ---------------- page wiring (the 3D game only) ----------------
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !/[?&](mode=broadcast|embed)/.test(location.search)) {
  const whenReady = (fn, n = 0) => { if (window.CRK && window.CRK.bowlMod && window.SHSwing && window.SHSwing.state && document.getElementById('swHud')) fn(); else if (n < 400) setTimeout(() => whenReady(fn, n + 1), 50); };
  window.SHModes = { BowlDetector, aimFromTilt, deliveryFromBowl, ChaseGame, CHASES, lengthName };
  whenReady(() => {
    const CRK = window.CRK, SW = window.SHSwing, $ = id => document.getElementById(id);
    const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } };

    const css = document.createElement('style');
    css.textContent = `
#modeRow{display:flex;gap:6px}#modeRow .btn{flex:1}
#bwHud{position:fixed;right:6px;top:44%;transform:translateY(-50%);z-index:7;width:98px;display:none;flex-direction:column;gap:5px;padding:6px;border-radius:10px;background:rgba(20,8,10,.84);border:1px solid rgba(251,146,60,.35);color:#fff7ed;backdrop-filter:blur(4px)}
#bwHud.on{display:flex}
#bwHud .hd{display:flex;align-items:center;justify-content:space-between;font:800 13px "Barlow Condensed",sans-serif;letter-spacing:.06em;text-transform:uppercase}
#bwHud .hd i{width:8px;height:8px;border-radius:50%;background:#78716c}#bwHud.live .hd i{background:#fb923c;box-shadow:0 0 8px #fb923c}
#bwPace{font:800 26px/1 "Barlow Condensed",sans-serif;text-align:center}#bwPace small{display:block;font:600 10px Barlow,sans-serif;color:#fdba74;letter-spacing:.08em;text-transform:uppercase}
#bwRead{font:800 14px/1.1 "Barlow Condensed",sans-serif;min-height:32px}#bwRead small{display:block;font:600 10.5px/1.25 Barlow,sans-serif;color:#d6d3d1}
body.bowlOn #shots{display:none}body.bowlOn #bowl,body.bowlOn #delivery{opacity:.35;pointer-events:none}
#swEasy{display:block!important;min-height:28px}
#swCue{position:relative;height:10px;border-radius:5px;background:#0f172a;overflow:hidden}
#swCue b{position:absolute;left:0;top:0;bottom:0;width:0;background:#38bdf8}
#swCue i{position:absolute;top:0;bottom:0;left:62%;width:26%;background:rgba(34,197,94,.35);border-left:1px solid #22c55e;border-right:1px solid #22c55e}
#swCue.now b{background:#22c55e}#swCueT{font:800 12px "Barlow Condensed",sans-serif;text-align:center;min-height:14px;color:#94a3b8}#swCueT.now{color:#22c55e}
#chBar{position:fixed;left:8px;top:calc(env(safe-area-inset-top) + 152px);z-index:7;display:none;align-items:center;gap:8px;padding:6px 10px;border-radius:999px;background:rgba(10,14,30,.86);border:1px solid rgba(167,139,250,.5);color:#ede9fe;font:800 15px "Barlow Condensed",sans-serif}
#chBar.on{display:flex}#chBar u{text-decoration:none;font:600 11px Barlow,sans-serif;color:#c4b5fd}#chBar .dots{display:flex;gap:3px}#chBar .dots s{width:8px;height:8px;border-radius:50%;background:#334155;text-decoration:none}#chBar .dots s.r{background:#a78bfa}#chBar .dots s.w{background:#f43f5e}
#chPick,#chEnd{position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:9;display:none;flex-direction:column;gap:8px;min-width:min(300px,86vw);padding:14px;border-radius:14px;background:rgba(10,14,30,.95);border:1px solid rgba(167,139,250,.55);color:#ede9fe;text-align:center}
#chPick.on,#chEnd.on{display:flex}#chPick h3,#chEnd h3{margin:0;font:800 22px "Barlow Condensed",sans-serif}#chPick p,#chEnd p{margin:0;font:600 13px Barlow,sans-serif;color:#c4b5fd}
#chPick button,#chEnd button{min-height:40px;border-radius:9px;border:1px solid rgba(167,139,250,.4);background:#1e1b4b;color:inherit;font:700 15px "Barlow Condensed",sans-serif;cursor:pointer}`;
    document.head.appendChild(css);

    // a row for the play modes, under the main buttons
    const row = document.createElement('div'); row.className = 'row'; row.id = 'modeRow';
    row.innerHTML = '<button class="btn tog" id="bowlPhoneBtn" aria-pressed="false" aria-label="Bowl with your phone">Bowl<small>phone</small></button><button class="btn" id="chaseBtn" aria-haspopup="dialog">Target<small>chase</small></button>';
    const shots = $('shots'); shots.parentNode.insertBefore(row, shots);
    for (const b of row.querySelectorAll('small')) Object.assign(b.style, { display: 'block', font: '500 11px Barlow,sans-serif', opacity: '.7', marginTop: '-2px' });

    // ================= 2. easy timing (lives in the swing meter) =================
    SW.assist.on = store('shSwingEasy') !== '0';
    const swHud = $('swHud'), flipB = $('swFlip');
    const cue = document.createElement('div'); cue.id = 'swCue'; cue.setAttribute('aria-hidden', 'true'); cue.innerHTML = '<i></i><b></b>';
    const cueT = document.createElement('div'); cueT.id = 'swCueT';
    const easyB = document.createElement('button'); easyB.id = 'swEasy'; easyB.type = 'button';
    swHud.insertBefore(cue, flipB); swHud.insertBefore(cueT, flipB); swHud.insertBefore(easyB, flipB);
    const easyLabel = () => { easyB.textContent = SW.assist.on ? 'Easy timing: on' : 'Easy timing: off'; easyB.setAttribute('aria-pressed', String(SW.assist.on)); cue.style.display = cueT.style.display = SW.assist.on ? '' : 'none'; };
    easyB.addEventListener('click', () => { SW.assist.on = !SW.assist.on; store('shSwingEasy', SW.assist.on ? '1' : '0'); easyLabel(); });
    easyLabel();
    // the cue: a bar that fills as the ball comes; swing when it reaches the green zone
    const CUE = { from: 1.1, lo: 0.13, hi: 0.4 };
    function cueTick() {
      if (!SW.assist.on || !SW.state().on) return null;
      const st = CRK.state(); let eta = null;
      if (st.phase === 'delivery' && st.bs === 'trigger') eta = CRK.eta();
      if (eta == null) { cue.lastChild.style.width = '0'; cue.classList.remove('now'); cueT.className = ''; cueT.textContent = st.phase === 'runup' ? 'Get ready' : ''; return null; }
      const fill = clamp((CUE.from - eta) / (CUE.from - CUE.lo) * 0.88, 0, 1), now = eta <= CUE.hi && eta >= CUE.lo;
      cue.lastChild.style.width = (fill * 100) + '%'; cue.classList.toggle('now', now);
      cueT.className = now ? 'now' : ''; cueT.textContent = now ? 'Swing now!' : eta > CUE.hi ? 'Wait…' : '';
      return { eta, now };
    }

    // ================= 1. bowl with the phone =================
    const hud = document.createElement('div'); hud.id = 'bwHud'; hud.setAttribute('aria-live', 'polite');
    hud.innerHTML = '<div class="hd"><span>Bowl</span><i></i></div><div id="bwPace">–<small>km/h</small></div><div id="bwRead"></div>';
    document.body.appendChild(hud);
    const bwRead = (big, small) => { $('bwRead').innerHTML = `${big}<small>${small}</small>`; };
    const bowlB = $('bowlPhoneBtn');
    let bOn = false, bSrc = null, ref = null, aim = { x: AIM.x0, z: AIM.z0 }, motionN = 0, was = { autoNext: null, autoT: null }, lastBall = null;
    const showAim = () => CRK.aimRing(aim.x, aim.z, bOn && CRK.state().phase === 'idle');   // the ring shows while no ball is in play
    const bd = new BowlDetector({
      onAim: up => { if (!ref) ref = up.slice(); aim = aimFromTilt(up, ref); showAim(); },
      onStart: () => bwRead('Bowling…', ''),
      onBowl: b => bowlNow(b)
    });
    function bowlNow(b) {
      if (!bOn) return null;
      if (!(CRK.canBowl ? CRK.canBowl() : CRK.state().phase === 'idle')) { bwRead('Wait', 'for the batter to be ready'); return null; }
      const band = CRK.band(), d = deliveryFromBowl(b, aim, band);
      CRK.bowlMod.next = { x: d.x, z: d.z, k: d.k, sw: d.sw, seam: d.seam, name: d.name };
      lastBall = { ...d, peak: Math.round(b.peak), twist: Math.round(b.twist) };
      CRK.aimRing(aim.x, aim.z, false); CRK.bowl();
      $('bwPace').innerHTML = `${Math.round(d.k)}<small>km/h</small>`;
      const move = band.spin ? (Math.abs(b.twist) > 60 ? 'big turn' : 'some turn') : (Math.abs(d.sw) > 0.25 ? (d.sw > 0 ? 'swing one way' : 'swing the other way') : 'straight');
      bwRead(d.name, `${move}${d.wild ? ' · flat out, less control' : ''}`);
      try { navigator.vibrate && navigator.vibrate(30); } catch (_) {}
      return lastBall;
    }
    let gyroOrder = null;
    const onMotion = e => {
      const r = e.rotationRate; if (!r || (r.alpha == null && r.beta == null)) return;
      motionN++;
      const s = SW.readMotion(e); if (!s) return;
      const order = (SW.detector && SW.detector.locked && SW.detector.order) || gyroOrder || 'zxy', w = s.rates[order];
      bd.feed({ t: s.t, rate: Math.hypot(w[0], w[1], w[2]), twist: w[1], up: s.up });
    };
    async function sensors() {
      if (typeof DeviceMotionEvent === 'undefined') return 'none';
      try { if (typeof DeviceMotionEvent.requestPermission === 'function') { const p = await DeviceMotionEvent.requestPermission(); if (p !== 'granted') return 'denied'; } } catch (_) { return 'denied'; }
      window.addEventListener('devicemotion', onMotion);
      const t0 = performance.now(); while (performance.now() - t0 < 1300) { if (motionN > 2) return 'motion'; await new Promise(r => setTimeout(r, 100)); }
      window.removeEventListener('devicemotion', onMotion); return 'none';
    }
    // no sensor: drag on the field to move the ring, flick up to bowl (flick speed = arm speed)
    const stage = $('stage'); let dg = null;
    stage.addEventListener('pointerdown', e => { if (!bOn || bSrc !== 'touch') return; dg = { x: e.clientX, y: e.clientY, a: { ...aim }, pts: [{ y: e.clientY, t: performance.now() }] }; });
    window.addEventListener('pointermove', e => {
      if (!dg) return; const vw = Math.max(320, Math.min(innerWidth, innerHeight));
      dg.pts.push({ y: e.clientY, t: performance.now() }); if (dg.pts.length > 8) dg.pts.shift();
      aim = { x: clamp(dg.a.x - (e.clientX - dg.x) / vw * 1.6, -0.5, 0.75), z: clamp(dg.a.z - (e.clientY - dg.y) / vw * 12, AIM.zShort, AIM.zFull) };
      showAim();
    });
    const dragEnd = () => {
      if (!dg) return; const p = dg.pts, a = p[0], b = p[p.length - 1], vh = Math.max(480, innerHeight);
      const v = (a.y - b.y) / Math.max(16, b.t - a.t) * 1000 / vh;   // screen heights per second, upward
      const moved = { ...aim }; dg = null;
      if (v > 2.2) { aim = { x: moved.x, z: clamp(moved.z, AIM.zShort, AIM.zFull) }; bowlNow({ peak: BOWL.real + clamp((v - 2.2) / 4, 0, 1) * 900, twist: 0 }); }
    };
    window.addEventListener('pointerup', dragEnd); window.addEventListener('pointercancel', dragEnd);

    async function bowlEnable() {
      if (SW.state().on) SW.disable();   // batting with the phone and bowling with it are one at a time
      const sb = $('swingBtn'); if (sb) sb.setAttribute('aria-pressed', 'false');
      bowlB.disabled = true; hud.classList.add('on'); bwRead('Starting…', 'Checking motion sensors');
      const r = await sensors(); bowlB.disabled = false;
      bSrc = r === 'motion' ? 'motion' : 'touch'; ref = null; aim = { x: AIM.x0, z: AIM.z0 };
      hud.classList.toggle('live', bSrc === 'motion');
      bOn = true; bowlB.setAttribute('aria-pressed', 'true'); document.body.classList.add('bowlOn');
      // the batter bats by itself; you bowl every ball
      const at = $('autoT'); was.autoT = at && at.getAttribute('aria-pressed') === 'true'; CRK.auto = true; CRK.setShot('auto'); if (at) at.setAttribute('aria-pressed', 'true');
      const an = $('autoNext'); was.autoNext = an && an.getAttribute('aria-pressed') === 'true'; if (was.autoNext) an.click();
      bwRead('Ready', bSrc === 'motion' ? 'Tilt to aim the ring, then swing your arm' : r === 'denied' ? 'Motion not allowed: drag to aim, flick up to bowl' : 'Drag to aim the ring, flick up to bowl');
      showAim();
    }
    function bowlDisable() {
      bOn = false; bowlB.setAttribute('aria-pressed', 'false'); hud.classList.remove('on', 'live'); document.body.classList.remove('bowlOn');
      if (bSrc === 'motion') window.removeEventListener('devicemotion', onMotion);
      bSrc = null; CRK.aimRing(0, 0, false); CRK.bowlMod.next = null;
      const an = $('autoNext'); if (an && was.autoNext && an.getAttribute('aria-pressed') !== 'true') an.click();
      if (was.autoT === false) { CRK.auto = false; const at = $('autoT'); if (at) at.setAttribute('aria-pressed', 'false'); }
    }
    bowlB.addEventListener('click', () => { if (bOn) bowlDisable(); else bowlEnable(); });
    $('swingBtn').addEventListener('click', () => { if (bOn) bowlDisable(); }, true);   // turning the bat swing on turns phone bowling off

    // ================= 3. target chase =================
    const bar = document.createElement('div'); bar.id = 'chBar'; bar.setAttribute('role', 'status'); document.body.appendChild(bar);
    const pick = document.createElement('div'); pick.id = 'chPick'; pick.setAttribute('role', 'dialog'); pick.setAttribute('aria-label', 'Target chase'); document.body.appendChild(pick);
    const endC = document.createElement('div'); endC.id = 'chEnd'; endC.setAttribute('role', 'dialog'); document.body.appendChild(endC);
    let chase = null, chaseSeq = [];
    const best = () => { try { return JSON.parse(store('shChaseBest') || '{}'); } catch (_) { return {}; } };
    function openPick() {
      const role = bOn ? 'bowl' : 'bat', B = best();
      pick.innerHTML = `<h3>${role === 'bat' ? 'Chase a target' : 'Defend a target'}</h3><p>${role === 'bat' ? 'Score the runs before the balls or wickets run out.' : 'You bowl. Stop the batter getting there.'}</p>` +
        CHASES.map((c, i) => { const k = `${role}-${c.target}-${c.balls}`, w = B[k] ? ' ★' + B[k] : ''; return `<button data-i="${i}">${c.target} off ${c.balls} balls · ${c.wickets} wickets${w}</button>`; }).join('') +
        (chase ? '<button data-i="stop">Stop the chase</button>' : '') + '<button data-i="close">Close</button>';
      pick.classList.add('on');
    }
    pick.addEventListener('click', e => { const i = e.target && e.target.dataset && e.target.dataset.i; if (i == null) return; pick.classList.remove('on'); if (i === 'stop') stopChase(); else if (i !== 'close') startChase(CHASES[+i], bOn ? 'bowl' : 'bat'); });
    function drawBar() {
      if (!chase) { bar.classList.remove('on'); return; }
      const s = chase.state();
      bar.innerHTML = `<span>${s.text}</span><span class="dots">${Array.from({ length: s.balls }, (_, i) => `<s class="${chaseSeq[i] == null ? '' : chaseSeq[i] === 'W' ? 'w' : chaseSeq[i] > 0 ? 'r' : ''}"></s>`).join('')}</span><u>${s.wk}/${s.wickets} out</u>`;
      bar.classList.add('on');
    }
    function startChase(c, role) {
      chase = new ChaseGame({ ...c, role }); chaseSeq = []; endC.classList.remove('on'); drawBar();
      if (role === 'bat' && !SW.state().on) { /* any batting input works: buttons, auto timing, swing or swipe */ }
      const an = $('autoNext'); if (role === 'bat' && an && an.getAttribute('aria-pressed') !== 'true') an.click();   // next ball comes by itself
      if (role === 'bat' && CRK.state().phase === 'idle') setTimeout(() => CRK.canBowl() && CRK.bowl(), 600);
    }
    function stopChase() { chase = null; chaseSeq = []; drawBar(); endC.classList.remove('on'); }
    function onBall(r) {
      if (!chase || chase.over) return null;
      const s = chase.add(r); chaseSeq.push(r.w ? 'W' : r.r || 0); drawBar();
      if (s.over) {
        const k = `${s.role}-${s.target}-${s.balls}`, B = best();
        if (s.won) { const score = s.role === 'bat' ? s.faced : s.runs; if (B[k] == null || score < B[k]) { B[k] = score; store('shChaseBest', JSON.stringify(B)); } }   // fewest balls to chase it / fewest runs given
        endC.innerHTML = `<h3>${s.text}</h3><p>${s.role === 'bat' ? `Target ${s.target} off ${s.balls}` : `Defending ${s.target} off ${s.balls}`}</p><button data-a="again">Play again</button><button data-a="done">Done</button>`;
        endC.classList.add('on');
        const an = $('autoNext'); if (s.role === 'bat' && an && an.getAttribute('aria-pressed') === 'true') an.click();   // stop bowling once it is decided
      }
      return s;
    }
    endC.addEventListener('click', e => { const a = e.target && e.target.dataset && e.target.dataset.a; if (!a) return; endC.classList.remove('on'); if (a === 'again' && chase) startChase({ target: chase.target, balls: chase.balls, wickets: chase.wickets }, chase.role); else stopChase(); });
    window.addEventListener('shb:dead', e => onBall(e.detail || {}));
    $('chaseBtn').addEventListener('click', openPick);

    // ring follows the game: shown only while the bowler waits for you
    (function loop() { if (bOn) showAim(); cueTick(); requestAnimationFrame(loop); })();

    Object.assign(window.SHModes, {
      state: () => ({ bowl: { on: bOn, source: bSrc, aim: { ...aim }, motionEvents: motionN, last: lastBall, bowls: bd.count }, easy: SW.assist.on, chase: chase ? chase.state() : null }),
      cueTick, bowlNow, startChase, stopChase, enableBowl: bowlEnable, disableBowl: bowlDisable, detector: bd,
      setAim: a => { aim = { ...aim, ...a }; showAim(); }
    });
  });
}
