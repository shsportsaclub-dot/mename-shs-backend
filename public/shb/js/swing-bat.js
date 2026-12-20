// Scoring Heroes: "Swing phone" play mode. Hold the phone like a bat (or a racket) and swing it; the 3D batter plays the shot.
// Written from scratch for Scoring Heroes. The idea follows motion games in general (Wii / Switch Sports style):
//   - WHEN you swing decides the timing (early = ball goes to the leg side, late = off side), like a real bat
//   - HOW FAST you swing decides soft push (defence) or attacking shot, and how hard the ball goes
//   - the PLANE of the swing (bat vertical or cross-bat, worked out against gravity so any grip works) picks drive or pull/cut
//   - a very hard swing lifts the ball in the air
// Sensors: DeviceMotionEvent (gyroscope rotationRate in deg/s + accelerometer). iPhone needs a tap to allow motion; Android works straight away.
// No sensors (desktop, permission refused)? Swipe on the screen instead: the swipe is the swing.
// The detector below is sport-neutral (window.SHSwing) so racket sports can use the same swing reading; the cricket wiring is at the end.

const len = v => Math.hypot(v[0], v[1], v[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const unit = v => { const l = len(v); return l > 1e-9 ? scale(v, 1 / l) : [0, 0, 0]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Browsers do not agree on which rotationRate letter is which device axis (the W3C text says alpha = X, MDN and the
// shipping browsers say alpha = Z). Both orders are read and the one that matches how gravity actually turns wins.
export const AXIS_ORDERS = {
  zxy: r => [r.beta || 0, r.gamma || 0, r.alpha || 0],   // alpha = Z, beta = X, gamma = Y (Chrome, Safari, MDN)
  xyz: r => [r.alpha || 0, r.beta || 0, r.gamma || 0]    // alpha = X, beta = Y, gamma = Z (W3C wording)
};

// Turn one devicemotion event into a plain sample: t in ms, rates (both axis orders) in deg/s, up = unit vector away from the ground
export function readMotion(e, t) {
  const r = e.rotationRate; if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return null;
  const g = e.accelerationIncludingGravity, a = e.acceleration;
  let up = null;
  if (g && g.x != null) { const v = a && a.x != null ? [g.x - a.x, g.y - a.y, g.z - a.z] : [g.x, g.y, g.z]; if (len(v) > 3) up = unit(v); }
  return { t: t ?? (e.timeStamp || performance.now()), rates: { zxy: AXIS_ORDERS.zxy(r), xyz: AXIS_ORDERS.xyz(r) }, up, dt: e.interval > 0 ? (e.interval > 1 ? e.interval : e.interval * 1000) : 0 };
}

export const DEFAULTS = {
  onset: 200,      // deg/s: a swing starts here (normal hand movement stays well under it)
  attack: 380,     // deg/s: a swing this fast is an attacking shot; slower = soft push / defence
  big: 950,        // deg/s: a swing this hard lifts the ball
  softAfter: 35,   // ms after the start: still slow -> it is a soft push (an attacking swing passes 'attack' well inside this)
  maxLen: 450,     // ms: no real swing lasts longer
  rest: 550,       // ms between swings
  attackLead: 60,  // ms from the commit moment to bat-on-ball (the hand reaches top speed about here)
  softLead: 30
};

// Sport-neutral swing reader. feed() takes samples from readMotion (or the swipe fallback) and calls back:
//   onStart(s)  the swing began           onCommit(s) enough is known to pick the stroke (call it at this moment)
//   onUpdate(s) top speed went up         onEnd(s)    the swing finished (peak, plane, length)
// s = { t0, t, rate, peak, axis (unit, device frame), up, vert (axis . up: +1/-1 = flat swing, 0 = upright swing), kind: 'attack'|'soft', lead }
export class SwingDetector {
  constructor(opts = {}) {
    this.o = { ...DEFAULTS, ...opts };
    this.cb = { onStart: null, onCommit: null, onUpdate: null, onEnd: null, ...opts.on };
    this.order = opts.order || 'zxy'; this.score = { zxy: 0, xyz: 0 }; this.locked = !!opts.order;
    this.up = null; this.prev = null; this.sw = null; this.lastEnd = -1e9; this.count = 0;
  }
  // which rotationRate order is right: how gravity turned between two samples must match the gyro (d up/dt = -w x up)
  _learn(s) {
    const p = this.prev; this.prev = s; if (this.locked || !p || !p.up || !s.up) return;
    const dt = (s.t - p.t) / 1000; if (!(dt > 0.004 && dt < 0.08)) return;
    const du = scale([s.up[0] - p.up[0], s.up[1] - p.up[1], s.up[2] - p.up[2]], 1 / dt);
    if (len(du) < 0.4 || len(du) > 8) return;
    for (const k of ['zxy', 'xyz']) {
      const w = scale(s.rates[k], Math.PI / 180), pred = scale(cross(w, s.up), -1);
      const err = len([pred[0] - du[0], pred[1] - du[1], pred[2] - du[2]]) / Math.max(len(du), 0.5);
      this.score[k] += clamp(1 - err, -1, 1);
    }
    const d = this.score.zxy - this.score.xyz;
    if (Math.abs(d) > 6) { this.order = d > 0 ? 'zxy' : 'xyz'; this.locked = true; }
  }
  feed(s) {
    if (!s) return;
    this._learn(s);
    const w = s.rates[this.order], r = len(w), o = this.o;
    if (s.up) this.up = this.up && !this.sw ? unit([this.up[0] * 0.75 + s.up[0] * 0.25, this.up[1] * 0.75 + s.up[1] * 0.25, this.up[2] * 0.75 + s.up[2] * 0.25]) : (this.sw ? this.up : s.up);
    const sw = this.sw;
    if (!sw) {
      if (r >= o.onset && s.t - this.lastEnd >= o.rest) {
        this.sw = { t0: s.t, t: s.t, rate: r, peak: r, sum: scale(w, r), up: this.up || [0, 0, 1], committed: false, kind: null, n: 1 };
        this._emit('onStart'); this._maybeCommit(s, w, r);
      }
      return;
    }
    sw.t = s.t; sw.rate = r; sw.n++;
    sw.sum = [sw.sum[0] + w[0] * r, sw.sum[1] + w[1] * r, sw.sum[2] + w[2] * r];   // speed-weighted turning axis
    if (r > sw.peak) { sw.peak = r; this._emit('onUpdate'); }
    this._maybeCommit(s, w, r);
    if (r < Math.max(o.onset * 0.6, sw.peak * 0.35) || s.t - sw.t0 > o.maxLen) {
      if (!sw.committed) { sw.kind = 'soft'; sw.committed = true; sw.lead = 0; this._emit('onCommit'); }
      this.lastEnd = s.t; this.count++; this._emit('onEnd'); this.sw = null;
    }
  }
  _maybeCommit(s, w, r) {
    const sw = this.sw, o = this.o; if (sw.committed) return;
    if (r >= o.attack) { sw.kind = 'attack'; sw.lead = o.attackLead; }
    else if (s.t - sw.t0 >= o.softAfter) { sw.kind = 'soft'; sw.lead = o.softLead; }
    else return;
    sw.committed = true; this._emit('onCommit');
  }
  view() {
    const sw = this.sw; if (!sw) return null;
    const axis = unit(sw.sum);
    return { t0: sw.t0, t: sw.t, rate: sw.rate, peak: sw.peak, axis, up: sw.up, vert: dot(axis, sw.up), kind: sw.kind, lead: sw.lead || 0, order: this.order, n: sw.n };
  }
  _emit(name) { const f = this.cb[name]; if (f) f(this.view()); }
}

// How each sport reads a swing. vert > 0 / < 0 is the turning sense seen from above (for a right-hander).
export const PROFILES = {
  cricket: { flat: 0.55, strokes: { flatPos: 'pull', flatNeg: 'cut', upright: 'drive', soft: 'defend' } },
  baseball: { flat: 0.4, strokes: { flatPos: 'pull', flatNeg: 'opposite field', upright: 'chop', soft: 'bunt' } },
  tennis: { flat: 0.45, strokes: { flatPos: 'forehand', flatNeg: 'backhand', upright: 'serve / smash', soft: 'drop shot' } },
  badminton: { flat: 0.45, strokes: { flatPos: 'forehand', flatNeg: 'backhand', upright: 'smash', soft: 'net drop' } },
  'table-tennis': { flat: 0.45, strokes: { flatPos: 'forehand', flatNeg: 'backhand', upright: 'loop', soft: 'push' } }
};
// sport-neutral stroke family from a swing view
export function strokeOf(v, sport = 'cricket', flip = false) {
  const P = PROFILES[sport] || PROFILES.cricket;
  if (!v || v.kind === 'soft') return P.strokes.soft;
  const vert = flip ? -v.vert : v.vert;
  if (Math.abs(vert) >= P.flat) return vert > 0 ? P.strokes.flatPos : P.strokes.flatNeg;
  return P.strokes.upright;
}
// swing speed -> how hard the ball comes off (1 = the shot's normal power)
// Easy timing: move the bat-on-ball moment part of the way from when the player swung to when the ball actually arrives.
// lead and eta in game seconds; pull 0 = no help, 1 = always perfect. Never later than the ball, never sooner than 40 ms.
export const assistLead = (lead, eta, pull = 0.7) => clamp(lead + (Math.max(0.04, eta) - lead) * clamp(pull, 0, 1), 0.04, 0.6);
export const powerOf = peak => clamp(0.78 + (peak - 380) / 1600, 0.75, 1.22);

// Cricket: pick the game's shot from the swing and the ball that is coming
//   pick = the game's own choice for this ball's line and length (cover / straight / flick / cut / pull / defend / leave)
export function cricketShot(v, pick, flip = false) {
  const s = strokeOf(v, 'cricket', flip);
  if (s === 'defend') return 'defend';
  if (s === 'pull' || s === 'cut') return s;
  // upright bat: a drive, aimed by the line of the ball
  return ({ cover: 'cover', straight: 'straight', flick: 'flick', cut: 'cover', pull: 'straight', defend: 'straight', leave: 'cover' })[pick] || 'straight';
}

// ---------------------------------------------------------------- page wiring (cricket 3D game) ----
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.SHSwing = { SwingDetector, readMotion, PROFILES, strokeOf, cricketShot, powerOf, assistLead, assist: { on: false, pull: 0.9 } };
  const q = new URLSearchParams(location.search);
  if (q.get('mode') !== 'broadcast' && q.get('mode') !== 'embed') boot();
}

function boot() {
  const wait = () => new Promise(r => { const t = setInterval(() => { if (window.CRK && document.getElementById('swingBtn')) { clearInterval(t); r(window.CRK); } }, 100); });
  wait().then(CRK => {
    const btn = document.getElementById('swingBtn');
    const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } };
    let on = false, source = null, flip = store('shSwingFlip') === '1', lastMsg = '', hitSeen = false, swingKey = null, autoNextWas = null, startT = 0;
    const NAMES = { defend: 'Defence', straight: 'Straight drive', cover: 'Cover drive', flick: 'Flick', cut: 'Cut', pull: 'Pull' };

    // ---- HUD: a slim swing-speed meter on the right edge, its own look (not a copy of any score bar) ----
    const css = document.createElement('style');
    css.textContent = `
#swHud{position:fixed;right:6px;top:44%;transform:translateY(-50%);z-index:7;width:98px;display:none;flex-direction:column;gap:5px;padding:6px;border-radius:10px;background:rgba(6,12,26,.84);border:1px solid rgba(148,163,184,.25);font:600 12px Barlow,system-ui,sans-serif;color:#e2e8f0;backdrop-filter:blur(6px)}
#swHud.on{display:flex}
#swHud .hd{display:flex;align-items:center;justify-content:space-between;font:800 13px "Barlow Condensed",sans-serif;letter-spacing:.06em;text-transform:uppercase}
#swHud .hd i{width:8px;height:8px;border-radius:50%;background:#64748b}#swHud.live .hd i{background:#22c55e;box-shadow:0 0 8px #22c55e}
#swMeter{position:relative;height:84px;border-radius:6px;background:linear-gradient(to top,#0f172a,#111c33);overflow:hidden}
#swMeter b{position:absolute;left:0;right:0;bottom:0;height:0;background:linear-gradient(to top,#22d3ee,#a3e635 55%,#facc15 80%,#f43f5e);transition:height .06s linear}
#swMeter u{position:absolute;left:0;right:0;height:2px;background:#fff;opacity:.9;bottom:0}
#swMeter s{position:absolute;left:0;right:0;border-top:1px dashed rgba(255,255,255,.35);text-decoration:none;font:600 9px Barlow,sans-serif;color:#94a3b8;padding-left:3px}
#swRead{font:800 15px/1.05 "Barlow Condensed",sans-serif;min-height:34px;overflow-wrap:anywhere}#swRead small{display:block;font:600 10.5px/1.25 Barlow,sans-serif;color:#94a3b8}
#swHud button{display:none;min-height:30px;padding:0 4px;border-radius:6px;border:1px solid rgba(148,163,184,.3);background:#111a2e;color:inherit;font:700 12px "Barlow Condensed",sans-serif;cursor:pointer}
#swTip{position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);z-index:8;max-width:min(360px,88vw);padding:14px 16px;border-radius:12px;background:rgba(6,12,26,.92);border:1px solid rgba(250,204,21,.5);font:600 15px/1.35 Barlow,sans-serif;text-align:center;display:none}
#swHud.live button{display:block}body.swingOn #shots{display:none}
#swTip.on{display:block}#swTip b{color:#facc15}
#swingBtn small{display:block;font:500 11px Barlow,sans-serif;opacity:.7;margin-top:-2px}`;
    document.head.appendChild(css);
    const hud = document.createElement('div'); hud.id = 'swHud'; hud.setAttribute('aria-live', 'polite');
    hud.innerHTML = `<div class="hd"><span>Swing</span><i></i></div><div id="swMeter" aria-hidden="true"><s style="bottom:${380 / 13}%">attack</s><s style="bottom:${950 / 13}%">lofted</s><b></b><u></u></div><div id="swRead">Ready<small>Swing when the ball pitches</small></div><button id="swFlip" type="button" aria-label="Pull and cut the wrong way round? Swap them">Swap pull / cut</button>`;
    document.body.appendChild(hud);
    const tip = document.createElement('div'); tip.id = 'swTip'; tip.setAttribute('role', 'status'); document.body.appendChild(tip);
    const $ = id => document.getElementById(id);
    const meterB = hud.querySelector('#swMeter b'), meterU = hud.querySelector('#swMeter u');
    let peakHold = 0, peakHoldT = 0;
    const meter = r => { meterB.style.height = clamp(r / 1300 * 100, 0, 100) + '%'; const now = performance.now(); if (r > peakHold || now - peakHoldT > 1600) { peakHold = r; peakHoldT = now; } meterU.style.bottom = clamp(peakHold / 1300 * 100, 0, 99) + '%'; };
    const read = (big, small) => { $('swRead').innerHTML = `${big}<small>${small}</small>`; };
    let tipT = 0; const showTip = (html, ms = 3200) => { tip.innerHTML = html; tip.classList.add('on'); clearTimeout(tipT); tipT = setTimeout(() => tip.classList.remove('on'), ms); };
    $('swFlip').addEventListener('click', () => { flip = !flip; store('shSwingFlip', flip ? '1' : '0'); read('Flipped', flip ? 'Pull and cut sides swapped' : 'Pull and cut back to normal'); });

    // ---- the swing reader and what each swing does in the game ----
    const det = new SwingDetector({ on: {
      onStart: v => { meter(v.rate); },
      onCommit: v => play(v),
      onUpdate: v => { meter(v.peak); if (swingKey && swingKey !== 'defend') { CRK.swing.pow = powerOf(v.peak); if (v.peak >= det.o.big) CRK.swing.loft = true; } },
      onEnd: v => { meter(0); if (swingKey) read(NAMES[swingKey] || swingKey, `${Math.round(v.peak)}°/s${CRK.swing.loft ? ' · lofted' : ''}`); swingKey = null; }
    } });
    window.SHSwing.detector = det;

    function play(v) {
      const st = CRK.state();
      if (st.phase !== 'delivery' || st.bs !== 'trigger') {   // nothing to hit yet, or the shot is already on
        swingKey = null;
        if (st.phase === 'idle' || st.phase === 'runup') read('Too soon', 'Swing when the ball pitches');
        else if (st.phase === 'hit' || st.phase === 'dead' || (st.phase === 'delivery' && st.bs !== 'trigger' && !st.key)) read('Too late', 'Swing a little earlier');
        return;
      }
      const key = v.kind === 'soft' ? 'defend' : cricketShot(v, CRK.pick(), flip);
      swingKey = key;
      Object.assign(CRK.swing, { pow: key === 'defend' ? 1 : powerOf(v.peak), loft: key !== 'defend' && v.peak >= det.o.big, src: source });
      hitSeen = false;
      let lead = (v.lead || 0) / 1000 * (CRK.sim.scale || 1);
      const A = window.SHSwing.assist;   // easy timing (swing-modes.js): an early or late swing is pulled most of the way to the right moment
      if (A && A.on) { const eta = CRK.eta && CRK.eta(); if (eta != null) lead = assistLead(lead, eta, A.pull); CRK.swing.maxLead = 0.6; } else CRK.swing.maxLead = 0;
      CRK.commit(key, false, lead);
    }

    // ---- sensors ----
    let gotMotion = 0, firstMotionT = 0;
    const onMotion = e => {
      const s = readMotion(e); if (!s) return;
      if (!gotMotion) firstMotionT = performance.now();
      gotMotion++; det.feed(s);
      if (!det.sw && gotMotion % 3 === 0) meter(len(s.rates[det.order]));
    };
    async function startSensors() {
      if (typeof DeviceMotionEvent === 'undefined') return 'none';
      try {
        if (typeof DeviceMotionEvent.requestPermission === 'function') {   // iPhone / iPad: must be asked from this tap
          const p = await DeviceMotionEvent.requestPermission();
          if (p !== 'granted') return 'denied';
        }
      } catch (_) { return 'denied'; }
      window.addEventListener('devicemotion', onMotion);
      // a laptop or desktop has the event but no gyroscope: wait a moment for real rotation data
      const t0 = performance.now();
      while (performance.now() - t0 < 1300) { if (gotMotion > 2) return 'motion'; await new Promise(r => setTimeout(r, 100)); }
      window.removeEventListener('devicemotion', onMotion);
      return 'none';
    }

    // ---- swipe fallback: the swipe is the swing (fast flick = attack, very fast = lofted; sideways = pull / cut) ----
    const stage = document.getElementById('stage');
    let sp = null;
    const swipeDown = e => { if (!on || source !== 'swipe') return; sp = { x: e.clientX, y: e.clientY, t: performance.now(), px: e.clientX, py: e.clientY, pt: performance.now(), done: false }; };
    const swipeMove = e => {
      if (!sp || sp.done) return;
      const now = performance.now(), dt = Math.max(1, now - sp.pt), vx = (e.clientX - sp.px) / dt * 1000, vy = (e.clientY - sp.py) / dt * 1000;
      sp.px = e.clientX; sp.py = e.clientY; sp.pt = now;
      const sx = e.clientX - sp.x, sy = e.clientY - sp.y, dist = Math.hypot(sx, sy), speed = Math.hypot(vx, vy);
      const vw = Math.max(320, Math.min(innerWidth, innerHeight));
      if (dist < vw * 0.06) return;
      const rate = speed / vw * 260;   // screen widths per second -> a swing speed on the same scale as the gyro
      meter(rate);
      if (rate < DEFAULTS.onset && now - sp.t < 300) return;
      sp.done = true;
      const flat = Math.abs(sx) > Math.abs(sy) * 1.2;
      // camera looks from behind the bowler at a right-hander: a swipe to the right sweeps toward his leg side = pull
      const vert = flat ? (sx > 0 ? 0.9 : -0.9) : 0;
      const v = { t0: sp.t, t: now, rate, peak: rate, axis: [0, 0, 1], up: [0, 0, 1], vert, kind: rate >= DEFAULTS.attack ? 'attack' : 'soft', lead: rate >= DEFAULTS.attack ? 40 : 20 };
      play(v);
      if (swingKey) read(NAMES[swingKey], `${Math.round(rate)}°/s swipe${CRK.swing.loft ? ' · lofted' : ''}`);
      setTimeout(() => meter(0), 250); swingKey = null;
    };
    const swipeUp = () => { sp = null; };
    stage.addEventListener('pointerdown', swipeDown); window.addEventListener('pointermove', swipeMove); window.addEventListener('pointerup', swipeUp); window.addEventListener('pointercancel', swipeUp);

    // ---- haptic tick on bat contact (Android; iPhone browsers ignore vibrate) ----
    (function watch() {
      if (on) { const st = CRK.state(); if (st.phase === 'hit' && !hitSeen) { hitSeen = true; try { navigator.vibrate && navigator.vibrate(CRK.swing.loft ? [20, 30, 40] : 28); } catch (_) {} } if (st.phase !== 'hit' && st.phase !== 'delivery') hitSeen = false; }
      requestAnimationFrame(watch);
    })();

    async function enable() {
      btn.disabled = true; read('Starting…', 'Checking motion sensors');
      hud.classList.add('on');
      const r = await startSensors();
      btn.disabled = false;
      if (r === 'motion') {
        source = 'motion'; hud.classList.add('live');
        showTip('Hold the phone like a bat. <b>Swing as the ball pitches</b>.<br>Fast swing = attack, very hard = in the air, flat swing = pull or cut, gentle = defence.', 5200);
      } else {
        source = 'swipe'; hud.classList.remove('live');
        showTip(r === 'denied' ? 'Motion was not allowed, so <b>swipe the screen</b> to swing. To use the phone: allow Motion & Orientation for this site, then tap Swing again.' : 'No motion sensor here, so <b>swipe the screen</b> to swing: up = drive, sideways = pull or cut, faster = harder.', 5200);
      }
      on = true; btn.setAttribute('aria-pressed', 'true'); startT = performance.now(); document.body.classList.add('swingOn');   // the swing picks the shot, so the shot buttons step aside
      CRK.auto = false; const at = document.getElementById('autoT'); if (at) at.setAttribute('aria-pressed', 'false');
      const an = document.getElementById('autoNext'); if (an) { autoNextWas = an.getAttribute('aria-pressed') === 'true'; if (!autoNextWas) an.click(); }   // next ball comes by itself, hands stay on the phone
      read('Ready', source === 'motion' ? 'Swing when the ball pitches' : 'Swipe when the ball pitches');
    }
    function disable() {
      on = false; btn.setAttribute('aria-pressed', 'false'); hud.classList.remove('on', 'live'); tip.classList.remove('on'); document.body.classList.remove('swingOn');
      if (source === 'motion') window.removeEventListener('devicemotion', onMotion);
      source = null; Object.assign(CRK.swing, { pow: 1, loft: false, src: null });
      const an = document.getElementById('autoNext'); if (an && autoNextWas === false && an.getAttribute('aria-pressed') === 'true') an.click();
    }
    btn.addEventListener('click', () => { if (on) disable(); else enable(); });
    window.SHSwing.state = () => ({ on, source, order: det.order, locked: det.locked, swings: det.count, flip, motionEvents: gotMotion, firstMotionAt: firstMotionT ? Math.round(firstMotionT - startT) : null });
    window.SHSwing.enable = enable; window.SHSwing.disable = disable;
  });
}
