// Scoring Heroes "life" layer (version B, chosen by the owner on Dec 20; on by default, ?proto=a turns it off).
// Natural gaze and listening nods for the 3D players. The timing logic is a JavaScript port of
// glance_planner.py and the listening rule of gesture_planner.py from 3DHumanAvatar
// (https://github.com/k5s9fczcr7-wq/3DHumanAvatar), Copyright 2026 The 3DHumanAvatar Authors,
// licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0).
// Changes: per-player planners for a team of players instead of one kiosk avatar; the glance turns the head bone
// (our bodies have no separate eye rig); modes come from the match state; no config file.
//
// Modes (as in the original): listening = someone near him is talking (glances every 7-14 s, held 0.5-1.2 s, mostly
// sideways or down, and a small nod every 5-8 s); quiet = nothing happening (every 4-9 s, held 0.8-2 s);
// speaking = he is the one talking (steady contact); away = the ball is live (no glances: eyes on the play).

const CFG = { listening_every_s: [7, 14], listening_hold_s: [0.5, 1.2], quiet_every_s: [4, 9], quiet_hold_s: [0.8, 2.0],
  speaking_every_s: [0, 0], speaking_hold_s: [0.4, 0.8], size_deg: [7, 13], nod_first_s: [1.5, 3], nod_every_s: [5, 8] };
const D2R = Math.PI / 180;

function rng(seed) { let s = (seed >>> 0) || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const uni = (r, [lo, hi]) => lo + (hi - lo) * r();

class GlancePlanner {
  constructor(seed) { this.r = rng(seed); this.mode = 'away'; this.glance = null; this.nextAt = null; this.nodAt = null; this.nod = null; }
  every(m) { return m === 'listening' ? CFG.listening_every_s : m === 'quiet' ? CFG.quiet_every_s : m === 'speaking' ? CFG.speaking_every_s : [0, 0]; }
  hold(m) { return m === 'listening' ? CFG.listening_hold_s : m === 'quiet' ? CFG.quiet_hold_s : CFG.speaking_hold_s; }
  schedule(now, m) { const [lo, hi] = this.every(m); this.nextAt = hi > 0 ? now + uni(this.r, [lo, hi]) : null; }
  direction() { const size = uni(this.r, CFG.size_deg), side = this.r() < 0.5 ? -1 : 1;
    if (this.r() < 0.6) return [side * size, -uni(this.r, [2, 6])];   /* aside, a little down */
    return [side * uni(this.r, [0, 4]), -size * 0.8]; }               /* down */
  // (yaw, pitch) degrees of the glance now, plus a nod pitch; (0,0) = looking at what he watches
  offset(now, mode) {
    if (mode !== this.mode) { if (mode === 'speaking' || mode === 'away') this.glance = null; this.mode = mode; this.schedule(now, mode);
      this.nodAt = mode === 'listening' ? now + uni(this.r, CFG.nod_first_s) : null; }
    if (mode === 'away') return [0, 0, 0];
    if (this.glance && now >= this.glance.until) { this.glance = null; this.schedule(now, mode); }
    if (!this.glance && this.nextAt != null && now >= this.nextAt) { const [y, p] = this.direction(); this.glance = { y, p, t0: now, until: now + uni(this.r, this.hold(mode)) }; this.nextAt = null; }
    let nod = 0;
    if (this.nodAt != null && now >= this.nodAt) { this.nod = now; this.nodAt = now + uni(this.r, CFG.nod_every_s); }
    if (this.nod != null) { const u = (now - this.nod) / 0.7; if (u >= 1) this.nod = null; else nod = Math.sin(u * Math.PI) * 9; }   /* one small nod, 0.7 s */
    if (!this.glance) return [0, 0, nod];
    const g = this.glance, inn = Math.min(1, (now - g.t0) / 0.18), out = Math.min(1, (g.until - now) / 0.25), k = Math.max(0, Math.min(inn, out));   /* quick move out, softer return */
    return [g.y * k, g.p * k, nod];
  }
}

export function createLife(T) {
  const plans = new WeakMap(), qa = new T.Quaternion(), qb = new T.Quaternion(), up = new T.Vector3(0, 1, 0), side = new T.Vector3();
  let n = 0;
  return {
    /* after all poses of the frame: rigs = [{rig, mode, yaw}] where yaw is the way the body faces */
    tick(now, rigs) {
      for (const { rig, mode, yaw } of rigs) {
        const h = rig && rig.b && rig.b.head; if (!h || !h.parent) continue;
        let p = plans.get(rig); if (!p) { p = new GlancePlanner(0x9e3779b1 ^ (++n * 2654435761)); plans.set(rig, p); }
        if (p.set && h.quaternion.equals(p.set.q)) h.quaternion.copy(p.set.q0);   /* a pose that did not touch the head this frame: take last frame's glance off first */
        p.set = null;
        const [gy, gp, nod] = p.offset(now, mode); if (!gy && !gp && !nod) continue;
        const q0 = h.quaternion.clone();
        /* turn the head about world up (yaw) and about his own side axis (pitch, + = up, nod = down), applied on top of the pose */
        side.set(Math.cos(yaw || 0), 0, -Math.sin(yaw || 0));
        qa.setFromAxisAngle(up, gy * 0.85 * D2R).multiply(qb.setFromAxisAngle(side, (-gp * 0.85 + nod) * D2R));
        const pq = h.parent.getWorldQuaternion(new T.Quaternion()), wq = h.getWorldQuaternion(new T.Quaternion());
        h.quaternion.copy(pq.invert().multiply(qa.multiply(wq)));
        p.set = { q0, q: h.quaternion.clone() };
      }
    },
    planFor: rig => plans.get(rig) || null,
  };
}
