// Scoring Heroes sports "life" layer: body actions and broadcast effects for football, kabaddi, volleyball and badminton
// (and the shared natural layer for every other sport in the universal game stream).
// Our own build: plain Three.js, no downloaded animations or textures. Poses are hand-keyed on the Mixamo-style rig the
// app already uses (Xbot), layered on top of its idle / walk / run clips.
//
// Person axes used by every pose (the way the player faces = +z, his left = +x, up = +y):
//   x : + tips the part above the joint forward (spine bend, head down); a limb that hangs down swings BACK
//       (so an arm or thigh raised forward is negative x, a bent knee or elbow is positive / negative x as noted)
//   z : + tips the part above the joint to his right; a hanging LEFT arm or leg goes out to his left (right side: negative)
//   y : + turns him to his left
//
// pose(H, o, dt) is called by the 3D humans layer for every player after the clips have posed him.
//   o.act  : name of the action below, o.at : 0..1 progress (looping actions run on), o.dir : side for dives (+1 his left)
//   o.look : [x, z] game point to watch (head and neck turn, body stays), o.card : 'y' | 'r' card in the right hand
// frame(dt, ctx) runs once a frame for the effects. fire(kind, data) starts a sport effect.

const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const BONES = ['hp', 's0', 'sp', 's2', 'nk', 'hd', 'la', 'ra', 'lf', 'fa', 'lu', 'll', 'ru', 'rl', 'lt', 'rt'];

/* ready legs: hips back, knees bent, feet flat (shared by many stances) */
const legs = (h, k) => ({ lu: [-h, 0, 0], ru: [-h, 0, 0], ll: [k, 0, 0], rl: [k, 0, 0], lt: [h - k, 0, 0], rt: [h - k, 0, 0] });
const P = (...parts) => Object.assign({}, ...parts);

/* Each action: keys [[t, pose, extra]] with pose = {bone:[x,y,z] radians}; extra: lift (m above the ground), roll / pitch of the whole body,
   y (absolute height of the hips root when the body is not on its feet). loop:true actions repeat with o.at. */
export const ACTS = {
  /* ---- shared ---- */
  ready: { loop: true, keys: [[0, P(legs(.42, .78), { s0: [.28, 0, 0], hd: [-.22, 0, 0], la: [-.55, 0, .22], ra: [-.55, 0, -.22], lf: [-.55, 0, 0], fa: [-.55, 0, 0] }), { bob: .025 }]] },
  hips: { loop: true, keys: [[0, { la: [.4, 0, .5], ra: [.4, 0, -.5], lf: [-.8, 0, -1.2], fa: [-.8, 0, 1.2], hd: [.12, 0, 0] }]] },
  dejected: { loop: true, keys: [[0, { la: [-2.35, 0, .55], ra: [-2.35, 0, -.55], lf: [-1.9, 0, 0], fa: [-1.9, 0, 0], hd: [.4, 0, 0], s2: [.12, 0, 0] }]] },
  rest: { loop: true, keys: [[0, P(legs(.35, .45), { s0: [.55, 0, 0], sp: [.25, 0, 0], la: [-.75, 0, .1], ra: [-.75, 0, -.1], hd: [-.35, 0, 0] })]] },
  cheer: { loop: true, keys: [[0, { la: [0, 0, 2.55], ra: [0, 0, -2.55], lf: [-.5, 0, 0], fa: [-.5, 0, 0], hd: [-.25, 0, 0] }, { hop: .16 }], [.5, { la: [0, 0, 2.85], ra: [0, 0, -2.85], lf: [-.1, 0, 0], fa: [-.1, 0, 0], hd: [-.35, 0, 0] }, { hop: .16 }], [1, { la: [0, 0, 2.55], ra: [0, 0, -2.55], lf: [-.5, 0, 0], fa: [-.5, 0, 0], hd: [-.25, 0, 0] }, { hop: .16 }]] },
  fist: { keys: [[0, {}], [.3, P(legs(.3, .5), { ra: [-1.1, 0, -.35], fa: [-2.1, 0, 0], s0: [.2, 0, 0], hd: [-.4, 0, 0] })], [.55, P(legs(.35, .6), { ra: [-.6, 0, -.2], fa: [-2.3, 0, 0], s0: [.35, 0, 0], hd: [-.5, 0, 0] })], [1, P(legs(.3, .5), { ra: [-1.1, 0, -.35], fa: [-2.1, 0, 0], la: [0, 0, .5], s0: [.2, 0, 0], hd: [-.4, 0, 0] })]] },
  clap: { loop: true, keys: [[0, { la: [-1.3, 0, -.15], ra: [-1.3, 0, .15], lf: [-.7, 0, 0], fa: [-.7, 0, 0] }], [.5, { la: [-1.3, 0, -.4], ra: [-1.3, 0, .4], lf: [-.5, 0, 0], fa: [-.5, 0, 0] }], [1, { la: [-1.3, 0, -.15], ra: [-1.3, 0, .15], lf: [-.7, 0, 0], fa: [-.7, 0, 0] }]] },
  airplane: { loop: true, keys: [[0, { la: [0, 0, 1.45], ra: [0, 0, -1.45], s2: [0, 0, .22], hd: [-.2, 0, 0] }], [.5, { la: [0, 0, 1.45], ra: [0, 0, -1.45], s2: [0, 0, -.22], hd: [-.2, 0, 0] }], [1, { la: [0, 0, 1.45], ra: [0, 0, -1.45], s2: [0, 0, .22], hd: [-.2, 0, 0] }]] },
  card: { loop: true, keys: [[0, { ra: [-.2, 0, -2.95], fa: [0, 0, 0], la: [-.5, 0, .3], lf: [-.6, 0, 0], hd: [-.1, 0, 0] }]] },
  /* ---- football ---- */
  kick: { keys: [[0, {}], [.32, { ru: [.55, 0, 0], rl: [1.35, 0, 0], la: [-.3, 0, .75], ra: [.2, 0, -.35], s0: [-.08, -.25, 0] }], [.55, { ru: [-.55, 0, 0], rl: [.25, 0, 0], la: [-.45, 0, .9], ra: [.35, 0, -.45], s0: [.15, .2, 0] }], [.78, { ru: [-1.0, 0, 0], rl: [.12, 0, 0], la: [-.3, 0, .7], ra: [.25, 0, -.35], s0: [.22, .15, 0] }], [1, {}]] },
  shot: { keys: [[0, {}], [.3, { ru: [.75, 0, 0], rl: [1.55, 0, 0], la: [-.35, 0, 1.0], ra: [.3, 0, -.5], s0: [-.15, -.35, 0], s2: [-.1, 0, 0] }], [.52, { ru: [-.75, 0, 0], rl: [.15, 0, 0], la: [-.55, 0, 1.15], ra: [.5, 0, -.6], s0: [.25, .3, 0] }], [.75, { ru: [-1.35, 0, 0], rl: [.05, 0, 0], la: [-.35, 0, .85], ra: [.3, 0, -.45], s0: [.3, .2, 0] }], [1, {}]] },
  trap: { keys: [[0, {}], [.4, P(legs(.2, .35), { ru: [-.55, 0, .15], rl: [.6, 0, 0], la: [-.3, 0, .5], ra: [-.3, 0, -.5], s0: [.2, 0, 0], hd: [.45, 0, 0] })], [1, {}]] },
  gkready: { loop: true, keys: [[0, P(legs(.5, .9), { s0: [.35, 0, 0], hd: [-.3, 0, 0], la: [-.8, 0, .55], ra: [-.8, 0, -.55], lf: [-.9, 0, 0], fa: [-.9, 0, 0] }), { bob: .02 }]] },
  dive: { keys: [[0, P(legs(.5, .9), { s0: [.35, 0, 0], la: [-.8, 0, .55], ra: [-.8, 0, -.55] })], [.22, P(legs(.7, 1.2), { s0: [.4, 0, 0], la: [-.6, 0, .7], ra: [-.6, 0, -.7] })],
    [.55, { la: [0, 0, 2.75], ra: [0, 0, -2.75], lf: [-.15, 0, 0], fa: [-.15, 0, 0], lu: [0, 0, .25], ru: [0, 0, -.25], ll: [.2, 0, 0], rl: [.2, 0, 0] }, { roll: 1.2, y: 1.05 }],
    [.8, { la: [0, 0, 2.6], ra: [0, 0, -2.6], lu: [-.2, 0, .1], ru: [-.2, 0, -.1], ll: [.5, 0, 0], rl: [.5, 0, 0] }, { roll: 1.5, y: .32 }], [1, { la: [-.4, 0, 1.6], ra: [-.4, 0, -1.6], lu: [-.4, 0, 0], ru: [-.3, 0, 0], ll: [.7, 0, 0], rl: [.6, 0, 0] }, { roll: 1.5, y: .27 }]] },
  slide: { keys: [[0, {}], [.25, P(legs(.3, .5), { la: [0, 0, 1.6], ra: [0, 0, -1.6] })], [.55, { lu: [-.05, 0, 0], ru: [-.05, 0, 0], ll: [1.6, 0, 0], rl: [1.6, 0, 0], lt: [.6, 0, 0], rt: [.6, 0, 0], s0: [-.4, 0, 0], s2: [-.15, 0, 0], la: [-.4, 0, 2.2], ra: [-.4, 0, -2.2], hd: [-.35, 0, 0] }],
    [1, { lu: [-.05, 0, 0], ru: [-.05, 0, 0], ll: [1.6, 0, 0], rl: [1.6, 0, 0], lt: [.6, 0, 0], rt: [.6, 0, 0], s0: [-.45, 0, 0], s2: [-.2, 0, 0], la: [-.6, 0, 2.5], ra: [-.6, 0, -2.5], lf: [-.4, 0, 0], fa: [-.4, 0, 0], hd: [-.5, 0, 0] }]] },
  /* ---- kabaddi ---- */
  cant: { loop: true, keys: [[0, P(legs(.55, .95), { s0: [.5, 0, 0], hd: [-.45, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55], lf: [-.25, 0, 0], fa: [-.25, 0, 0] }), { bob: .03 }],
    [.5, P(legs(.6, 1.05), { s0: [.52, 0, 0], hd: [-.38, 0, 0], la: [-1.0, 0, .7], ra: [-1.1, 0, -.45], lf: [-.2, 0, 0], fa: [-.3, 0, 0] }), { bob: .03 }], [1, P(legs(.55, .95), { s0: [.5, 0, 0], hd: [-.45, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55], lf: [-.25, 0, 0], fa: [-.25, 0, 0] }), { bob: .03 }]] },
  thigh: { keys: [[0, {}], [.35, { ra: [-.2, 0, -.1], fa: [-.4, 0, 0], ru: [-.5, 0, 0], rl: [.5, 0, 0], hd: [-.2, 0, 0] }], [.6, { ra: [.1, 0, -.05], fa: [-.1, 0, 0], ru: [-.45, 0, 0], rl: [.45, 0, 0] }], [1, {}]] },
  touch: { keys: [[0, P(legs(.55, .95), { s0: [.5, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55], hd: [-.45, 0, 0] })], [.45, { lu: [.35, 0, 0], ll: [.45, 0, 0], ru: [-1.15, 0, 0], rl: [1.2, 0, 0], rt: [-.1, 0, 0], s0: [.7, -.35, 0], ra: [-1.55, 0, -.15], fa: [0, 0, 0], la: [-.3, 0, .9], hd: [-.6, 0, 0] }],
    [1, P(legs(.55, .95), { s0: [.5, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55], hd: [-.45, 0, 0] })]] },
  toe: { keys: [[0, P(legs(.55, .95), { s0: [.5, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55] })], [.45, { lu: [-.5, 0, 0], ll: [.7, 0, 0], lt: [-.2, 0, 0], ru: [-.35, 0, -1.05], rl: [.1, 0, 0], s0: [.3, 0, .45], la: [-.6, 0, 1.1], ra: [-.4, 0, -.4], hd: [-.3, 0, 0] }],
    [1, P(legs(.55, .95), { s0: [.5, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55] })]] },
  bonus: { keys: [[0, P(legs(.55, .95), { s0: [.5, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55] })], [.45, { lu: [-.55, 0, 0], ll: [.75, 0, 0], lt: [-.2, 0, 0], ru: [1.05, 0, 0], rl: [.15, 0, 0], rt: [.5, 0, 0], s0: [.95, 0, 0], hd: [-.9, 0, 0], la: [-1.4, 0, .5], ra: [-1.4, 0, -.5] }],
    [1, P(legs(.55, .95), { s0: [.5, 0, 0], la: [-1.05, 0, .55], ra: [-1.05, 0, -.55] })]] },
  def: { loop: true, keys: [[0, P(legs(.6, 1.0), { s0: [.42, 0, 0], hd: [-.4, 0, 0], la: [-.75, 0, .2], ra: [-.75, 0, -.2], lf: [-.35, 0, 0], fa: [-.35, 0, 0] }), { bob: .02 }]] },
  ankle: { keys: [[0, P(legs(.6, 1.0), { s0: [.42, 0, 0], la: [-.75, 0, .2], ra: [-.75, 0, -.2] })], [.35, P(legs(.8, 1.3), { s0: [.6, 0, 0], la: [-1.4, 0, .25], ra: [-1.4, 0, -.25] })],
    [.7, { s0: [.1, 0, 0], la: [-2.7, 0, .2], ra: [-2.7, 0, -.2], lu: [.15, 0, 0], ru: [.25, 0, 0], ll: [.3, 0, 0], rl: [.2, 0, 0], hd: [-.9, 0, 0] }, { pitch: 1.3, y: .42 }], [1, { la: [-2.8, 0, .25], ra: [-2.8, 0, -.25], lu: [.1, 0, 0], ru: [.1, 0, 0], hd: [-1.0, 0, 0] }, { pitch: 1.42, y: .26 }]] },
  fall: { keys: [[0, {}], [.4, { la: [-.6, 0, 1.2], ra: [-.6, 0, -1.2], lu: [-.6, 0, 0], ru: [-.3, 0, 0], ll: [.6, 0, 0], s0: [-.3, 0, 0] }, { pitch: -.6, y: .75 }], [1, { la: [-.2, 0, 1.4], ra: [-.2, 0, -1.4], lu: [-.7, 0, 0], ru: [-.4, 0, 0], ll: [.9, 0, 0], rl: [.5, 0, 0], hd: [.5, 0, 0] }, { pitch: -1.45, y: .22 }]] },
  sit: { loop: true, keys: [[0, { lu: [-1.55, 0, .08], ru: [-1.55, 0, -.08], ll: [1.55, 0, 0], rl: [1.55, 0, 0], la: [-.85, 0, .1], ra: [-.85, 0, -.1], lf: [-.55, 0, 0], fa: [-.55, 0, 0], s0: [.12, 0, 0] }]] },
  /* ---- volleyball ---- */
  dig: { keys: [[0, P(legs(.5, .9), { s0: [.4, 0, 0], la: [-.6, 0, .2], ra: [-.6, 0, -.2] })], [.4, P(legs(.75, 1.3), { s0: [.55, 0, 0], hd: [-.5, 0, 0], la: [-.95, 0, -.3], ra: [-.95, 0, .3], lf: [0, 0, 0], fa: [0, 0, 0] })],
    [.65, P(legs(.55, .9), { s0: [.45, 0, 0], hd: [-.55, 0, 0], la: [-1.15, 0, -.3], ra: [-1.15, 0, .3] })], [1, P(legs(.45, .8), { s0: [.35, 0, 0], la: [-.6, 0, .2], ra: [-.6, 0, -.2] })]] },
  set: { keys: [[0, P(legs(.35, .6), { la: [-1.2, 0, .3], ra: [-1.2, 0, -.3] })], [.4, P(legs(.45, .8), { la: [-2.55, 0, .3], ra: [-2.55, 0, -.3], lf: [-1.0, 0, 0], fa: [-1.0, 0, 0], hd: [-.6, 0, 0] })],
    [.65, P(legs(.15, .25), { la: [-2.85, 0, .2], ra: [-2.85, 0, -.2], lf: [-.15, 0, 0], fa: [-.15, 0, 0], hd: [-.55, 0, 0], s2: [-.15, 0, 0] })], [1, {}]] },
  spike: { keys: [[0, {}], [.2, P(legs(.55, 1.0), { s0: [.45, 0, 0], la: [.9, 0, .2], ra: [.95, 0, -.2] })], [.36, P(legs(.1, .15), { la: [-2.8, 0, .2], ra: [-2.8, 0, -.2], s2: [-.15, 0, 0] }), { lift: .55 }],
    [.5, { la: [-2.2, 0, .5], ra: [-2.55, 0, -.45], fa: [-1.75, 0, 0], s0: [-.3, .45, 0], s2: [-.15, 0, 0], ll: [.5, 0, 0], rl: [.7, 0, 0], lu: [-.2, 0, 0], ru: [.05, 0, 0], hd: [-.45, 0, 0] }, { lift: .82 }],
    [.6, { la: [-.7, 0, .4], ra: [-3.1, 0, -.15], fa: [0, 0, 0], s0: [.35, -.35, 0], ll: [.4, 0, 0], rl: [.3, 0, 0], lu: [-.35, 0, 0], ru: [-.3, 0, 0], hd: [-.25, 0, 0] }, { lift: .78 }],
    [.78, { la: [-.4, 0, .3], ra: [-.7, 0, .25], s0: [.4, -.2, 0], lu: [-.3, 0, 0], ru: [-.3, 0, 0], ll: [.4, 0, 0], rl: [.4, 0, 0] }, { lift: .2 }], [1, P(legs(.35, .6), { s0: [.25, 0, 0] })]] },
  block: { keys: [[0, P(legs(.3, .5), { la: [-1.6, 0, .35], ra: [-1.6, 0, -.35], lf: [-1.2, 0, 0], fa: [-1.2, 0, 0] })], [.25, P(legs(.6, 1.05), { s0: [.2, 0, 0], la: [-1.4, 0, .35], ra: [-1.4, 0, -.35], lf: [-1.2, 0, 0], fa: [-1.2, 0, 0] })],
    [.45, { la: [-2.95, 0, .12], ra: [-2.95, 0, -.12], lf: [0, 0, 0], fa: [0, 0, 0], s0: [.12, 0, 0], hd: [-.3, 0, 0] }, { lift: .62 }], [.62, { la: [-2.85, 0, .15], ra: [-2.85, 0, -.15], s0: [.2, 0, 0] }, { lift: .58 }], [.85, P(legs(.45, .8), { la: [-1.8, 0, .3], ra: [-1.8, 0, -.3], lf: [-.8, 0, 0], fa: [-.8, 0, 0] }), { lift: .05 }], [1, P(legs(.3, .5), { la: [-1.6, 0, .35], ra: [-1.6, 0, -.35], lf: [-1.2, 0, 0], fa: [-1.2, 0, 0] })]] },
  serveV: { keys: [[0, { la: [-1.0, 0, -.2], ra: [-1.0, 0, .2], lf: [-.8, 0, 0], fa: [-.8, 0, 0] }], [.25, { la: [-2.6, 0, .1], ra: [.35, 0, -.25], fa: [-.6, 0, 0] }], [.42, P(legs(.5, .95), { s0: [.4, 0, 0], la: [-2.2, 0, .3], ra: [.8, 0, -.2] })],
    [.58, { la: [-2.4, 0, .4], ra: [-2.6, 0, -.45], fa: [-1.7, 0, 0], s0: [-.3, .4, 0], ll: [.5, 0, 0], rl: [.6, 0, 0] }, { lift: .65 }], [.68, { la: [-.7, 0, .4], ra: [-3.1, 0, -.15], fa: [0, 0, 0], s0: [.35, -.35, 0], ll: [.3, 0, 0], rl: [.3, 0, 0] }, { lift: .6 }], [.85, P(legs(.4, .7), { s0: [.35, 0, 0], ra: [-.7, 0, .2] }), { lift: 0 }], [1, {}]] },
  /* ---- badminton (racket in the right hand) ---- */
  bready: { loop: true, keys: [[0, P(legs(.45, .8), { s0: [.25, 0, 0], hd: [-.2, 0, 0], ra: [-1.15, 0, -.35], fa: [-.95, 0, 0], la: [-.6, 0, .35], lf: [-.7, 0, 0] }), { bob: .03 }]] },
  serveB: { keys: [[0, P(legs(.2, .3), { la: [-.95, 0, .05], lf: [-.6, 0, 0], ra: [.5, 0, -.3], fa: [-.3, 0, 0] })], [.45, P(legs(.25, .35), { la: [-.9, 0, .1], ra: [.75, 0, -.35], fa: [-.4, 0, 0], s0: [.1, .15, 0] })],
    [.62, P(legs(.25, .35), { la: [-.4, 0, .3], ra: [-.95, 0, -.25], fa: [-.2, 0, 0], s0: [.1, -.1, 0] })], [1, P(legs(.2, .3), { ra: [-2.3, 0, -.1], fa: [-.4, 0, 0], la: [-.2, 0, .3] })]] },
  clear: { keys: [[0, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })], [.35, { s0: [-.2, .85, 0], la: [-2.55, 0, .2], ra: [-1.2, 0, -1.55], fa: [-1.85, 0, 0], ru: [.25, 0, 0], rl: [.35, 0, 0] }],
    [.55, { s0: [.15, -.45, 0], la: [-.5, 0, .5], ra: [-3.05, 0, -.2], fa: [0, 0, 0], ru: [-.2, 0, 0] }], [.8, { s0: [.25, -.6, 0], la: [-.3, 0, .4], ra: [-1.0, 0, .35], fa: [-.3, 0, 0] }], [1, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })]] },
  smash: { keys: [[0, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })], [.25, P(legs(.6, 1.05), { s0: [.1, .8, 0], la: [-2.4, 0, .2], ra: [-1.1, 0, -1.5], fa: [-1.9, 0, 0] })],
    [.45, { s0: [-.3, .9, 0], s2: [-.2, 0, 0], la: [-2.6, 0, .2], ra: [-1.3, 0, -1.6], fa: [-2.0, 0, 0], ll: [.6, 0, 0], rl: [.8, 0, 0], lu: [-.2, 0, 0], ru: [.1, 0, 0] }, { lift: .5 }],
    [.58, { s0: [.4, -.5, 0], la: [-.4, 0, .6], ra: [-3.1, 0, -.15], fa: [0, 0, 0], ll: [.4, 0, 0], rl: [.3, 0, 0], ru: [-.4, 0, 0] }, { lift: .45 }], [.8, { s0: [.45, -.6, 0], la: [-.3, 0, .4], ra: [-.8, 0, .4], fa: [-.2, 0, 0], lu: [-.3, 0, 0], ll: [.4, 0, 0] }, { lift: .05 }], [1, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })]] },
  lunge: { keys: [[0, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })], [.45, { ru: [-1.35, 0, 0], rl: [1.15, 0, 0], rt: [.2, 0, 0], lu: [.55, 0, 0], ll: [.55, 0, 0], lt: [-.4, 0, 0], s0: [.35, 0, 0], ra: [-1.45, 0, -.2], fa: [-.15, 0, 0], la: [.75, 0, .45], hd: [-.35, 0, 0] }],
    [.7, { ru: [-1.3, 0, 0], rl: [1.15, 0, 0], lu: [.5, 0, 0], ll: [.6, 0, 0], s0: [.3, 0, 0], ra: [-1.9, 0, -.2], fa: [-.4, 0, 0], la: [.7, 0, .45], hd: [-.35, 0, 0] }], [1, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })]] },
  lift: { keys: [[0, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })], [.4, { ru: [-1.25, 0, 0], rl: [1.1, 0, 0], lu: [.5, 0, 0], ll: [.55, 0, 0], s0: [.4, 0, 0], ra: [.35, 0, -.35], fa: [-.2, 0, 0], la: [.6, 0, .4] }],
    [.6, { ru: [-1.25, 0, 0], rl: [1.1, 0, 0], lu: [.5, 0, 0], ll: [.55, 0, 0], s0: [.3, 0, 0], ra: [-2.1, 0, -.25], fa: [-.3, 0, 0], la: [.6, 0, .4] }], [1, P(legs(.45, .8), { ra: [-1.15, 0, -.35], fa: [-.95, 0, 0] })]] },
  swing: { keys: [[0, P(legs(.4, .7), { ra: [-1.0, 0, -.3], fa: [-.8, 0, 0] })], [.4, P(legs(.45, .8), { s0: [.15, .7, 0], ra: [.1, 0, -.9], fa: [-.3, 0, 0], la: [-.6, 0, .5] })], [.6, P(legs(.4, .7), { s0: [.2, -.5, 0], ra: [-1.6, 0, -.2], fa: [-.2, 0, 0], la: [-.2, 0, .6] })], [1, P(legs(.4, .7), { ra: [-1.0, 0, -.3], fa: [-.8, 0, 0] })]] },
};

/* the angles of an action at progress t (0..1) */
export function sample(name, t) {
  const A = ACTS[name]; if (!A) return null;
  const k = A.keys; if (A.loop) t = ((t % 1) + 1) % 1; else t = Math.max(0, Math.min(1, t));
  let i = 0; while (i < k.length - 1 && k[i + 1][0] <= t) i++;
  const a = k[i], b = k[Math.min(k.length - 1, i + 1)], u = b === a || b[0] === a[0] ? 0 : sm((t - a[0]) / (b[0] - a[0]));
  const out = {}, ea = a[2] || {}, eb = b[2] || {};
  for (const n of BONES) { const p = a[1][n], q = b[1][n]; if (!p && !q) continue; const P0 = p || [0, 0, 0], Q0 = q || [0, 0, 0]; out[n] = [0, 1, 2].map(j => P0[j] + (Q0[j] - P0[j]) * u); }
  const ex = {}; if (ea.y != null || eb.y != null) ex.yw = (ea.y != null ? 1 - u : 0) + (eb.y != null ? u : 0);
  for (const key of ['lift', 'roll', 'pitch', 'y', 'bob', 'hop']) { if (ea[key] == null && eb[key] == null) continue; const p = ea[key] != null ? ea[key] : (key === 'y' ? eb[key] : 0), q = eb[key] != null ? eb[key] : (key === 'y' ? ea[key] : 0); ex[key] = p + (q - p) * u; }
  return { b: out, ex, loop: !!A.loop };
}

export function createSportLife(T, opt) {
  opt = opt || {};
  const gq = new T.Quaternion(), pq = new T.Quaternion(), rq = new T.Quaternion(), ax = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)], v = new T.Vector3();
  /* turn a bone about an axis of the person (whatever the bone's own axes are) */
  function rot(H, b, i, ang) {
    if (!b || !ang || !b.parent) return;
    b.parent.getWorldQuaternion(pq); rq.setFromAxisAngle(ax[i], ang);
    const d = pq.clone().invert().multiply(gq).multiply(rq).multiply(gq.clone().invert()).multiply(pq); b.quaternion.premultiply(d);
  }
  const lowest = H => { let m = 9; const B = H.bn; for (const [b, off] of [[B.lt, .09], [B.rt, .09], [H.toeL, 0], [H.toeR, 0], [B.ll, .06], [B.rl, .06]]) { if (!b) continue; b.getWorldPosition(v); m = Math.min(m, v.y - off); } return m; };
  const ALL = ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase', 'LeftLeg', 'RightLeg', 'LeftHand', 'RightHand', 'Head', 'HeadTop_End', 'Hips', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'];
  const lowestAll = H => { if (!H.allB) H.allB = ALL.map(n => H.root.getObjectByName('mixamorig' + n)).filter(Boolean); let m = 9; for (const b of H.allB) { b.getWorldPosition(v); m = Math.min(m, v.y - (/Foot|Leg|Arm|Hips/.test(b.name) ? .07 : .02)); } return m - H.g.position.y; };
  function pose(H, o, dt) {
    const B = H.bn; if (!B) return; H.spO = o;
    if (!H.spInit) { H.spInit = 1; H.toeL = H.root.getObjectByName('mixamorigLeftToeBase'); H.toeR = H.root.getObjectByName('mixamorigRightToeBase');
      /* players do not all breathe in step: start each idle clip at its own place */
      try { const a = H.acts.idle; a.time = Math.random() * a.getClip().duration; H.acts.walk.time = Math.random(); H.acts.run.time = Math.random() * .7; } catch (e) {} }
    H.root.rotation.set(0, 0, 0); H.root.position.x = 0; H.root.position.z = 0;
    /* the same frame drawn twice (the clips did not move on): start again from the clip's pose, so actions never pile up on themselves */
    const mt = H.mx ? H.mx.time : -1;
    if (H.spBase && H.spMt === mt) { for (const n of BONES) { const b = B[n]; if (b) b.quaternion.copy(H.spBase[n]); } }
    else { H.spBase = H.spBase || {}; for (const n of BONES) { const b = B[n]; if (b) (H.spBase[n] = H.spBase[n] || new T.Quaternion()).copy(b.quaternion); } H.spMt = mt; }
    H.g.updateMatrixWorld(true); H.g.getWorldQuaternion(gq);
    const s = o.act ? sample(o.act, o.at || 0) : null;
    /* eyes on the play: neck and head turn toward o.look (body stays) */
    let ly = 0, lp = 0;
    if (o.look) { const dx = o.look[0] - (H.x || 0), dz = o.look[1] - (H.z || 0); let a = Math.atan2(-dx, dz) - H.yaw; a = ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; ly = Math.max(-1.1, Math.min(1.1, a)); if (Math.abs(a) > 2.2) ly = 0;
      if (o.lookY != null) lp = Math.max(-.5, Math.min(.35, -Math.atan2(o.lookY - 1.6, Math.hypot(dx, dz) || 1))); }
    if (s) {
      for (const n of BONES) { const a = s.b[n]; if (!a) continue; const b = B[n]; let x = a[0], y = a[1], z = a[2];
        rot(H, b, 0, x); rot(H, b, 2, z); rot(H, b, 1, y); }
    }
    if (ly || lp) { rot(H, B.nk, 1, ly * .45); rot(H, B.hd, 1, ly * .45); rot(H, B.hd, 0, lp); }
    /* feet on the ground (or the whole body in the air / on the ground for dives and falls) */
    H.root.position.y = 0; H.root.updateMatrixWorld(true);
    const ex = s ? s.ex : {}, dir = o.dir || 1;
    if (ex.roll != null || ex.pitch != null) {
      /* whole body leaves its feet (dive, fall, ankle hold): turn it about the hips, keep the hips over the player's spot */
      const l0 = H.g.worldToLocal(B.hp.getWorldPosition(new T.Vector3()));
      H.root.rotation.z = -(ex.roll || 0) * dir; H.root.rotation.x = ex.pitch || 0; H.root.updateMatrixWorld(true);
      const l1 = H.g.worldToLocal(B.hp.getWorldPosition(new T.Vector3()));
      H.root.position.x += l0.x - l1.x; H.root.position.z += l0.z - l1.z; H.root.updateMatrixWorld(true);
      const yA = -lowestAll(H), yB = (ex.y != null ? ex.y : l1.y) - l1.y, w = ex.yw == null ? 0 : ex.yw;
      H.root.position.y = yA * (1 - w) + yB * w; H.root.updateMatrixWorld(true);
      const lo = lowestAll(H); if (lo < .03) H.root.position.y += .03 - lo;
    } else if (s || o.gait) {
      const lo = lowest(H); let y = -lo; if (ex.lift) y += ex.lift; if (ex.hop) y += Math.abs(Math.sin((o.at || 0) * Math.PI * 2)) * ex.hop; if (ex.bob) y -= (1 - Math.cos((H.t = (H.t || 0) + dt) * 7)) * ex.bob * .5;
      if (!s && Math.abs(lo) < .02) y = 0;   /* clips already keep the feet down */
      H.root.position.y = y;
    }
    /* a card for the referee */
    if (o.card !== H.cardK) { if (H.cardM) { H.cardM.parent && H.cardM.parent.remove(H.cardM); H.cardM = null; } H.cardK = o.card;
      if (o.card && B.rh) { const m = new T.Mesh(new T.PlaneGeometry(.075, .105), new T.MeshBasicMaterial({ color: o.card === 'r' ? 0xe1141e : 0xffd400, side: T.DoubleSide, toneMapped: false }));
        const ws = new T.Vector3(); B.rh.getWorldScale(ws); m.scale.setScalar(1 / (ws.x || .01)); m.position.set(0, .11 / (ws.y || .01), 0); B.rh.add(m); H.cardM = m; } }
  }
  return { pose, sample, fx: null, makeFx: (scene, sp) => createFx(T, scene, sp) };
}

/* ---------------- effects: each sport its own look ---------------- */
export function createFx(T, group, sp) {
  const L = sp.L, W = sp.W, live = [], add = o => { group.add(o); return o; };
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const addMat = (col, op) => new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op == null ? 1 : op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false });
  /* one particle pool for sparks, sand, feathers */
  const NP = 260, pg = new T.BufferGeometry(), pos = new Float32Array(NP * 3), col = new Float32Array(NP * 3), P = [];
  pg.setAttribute('position', new T.BufferAttribute(pos, 3)); pg.setAttribute('color', new T.BufferAttribute(col, 3));
  const pts = new T.Points(pg, new T.PointsMaterial({ size: sp.L > 40 ? .55 : .14, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
  pts.frustumCulled = false; add(pts);
  for (let i = 0; i < NP; i++) { P.push({ life: 0 }); pos[i * 3 + 1] = -50; }
  let pi = 0; const spark = (x, y, z, vx, vy, vz, c, life, g) => { const p = P[pi]; pi = (pi + 1) % NP; Object.assign(p, { x, y, z, vx, vy, vz, c, life, max: life, g: g == null ? 9 : g }); };
  const burst = (x, y, z, n, cols, spd, up, life, g) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = spd * (.4 + Math.random() * .6); spark(x, y, z, Math.cos(a) * s, up * (.4 + Math.random()), Math.sin(a) * s, cols[i % cols.length], life * (.6 + Math.random() * .5), g); } };
  /* expanding ring on the floor */
  const ring = (x, z, r0, r1, colr, dur, y) => { const m = new T.Mesh(new T.RingGeometry(.86, 1, 48), addMat(colr, .95)); m.rotation.x = -Math.PI / 2; m.position.set(x, y || .03, z); add(m); live.push({ m, t: 0, dur, up: (k, o) => { const r = r0 + (r1 - r0) * (1 - Math.pow(1 - k, 2)); o.m.scale.set(r, r, r); o.m.material.opacity = (1 - k) * .95; } }); };
  /* vertical light sheet (goal curtain, block wall) */
  const sheet = (x, z, w, h, yaw, colr, dur, rise) => { const g2 = new T.PlaneGeometry(w, h); g2.translate(0, h / 2, 0); const m = new T.Mesh(g2, addMat(colr, .0)); m.position.set(x, 0, z); m.rotation.y = yaw; add(m); live.push({ m, t: 0, dur, up: (k, o) => { o.m.material.opacity = Math.sin(Math.min(1, k * 1.25) * Math.PI) * .55; o.m.scale.y = rise ? Math.min(1, k * 3) : 1; } }); };
  /* pillar of light */
  const pillar = (x, z, h, colr, dur, delay) => { const g2 = new T.CylinderGeometry(.18, .32, h, 12, 1, true); g2.translate(0, h / 2, 0); const m = new T.Mesh(g2, addMat(colr, 0)); m.position.set(x, 0, z); add(m); live.push({ m, t: -(delay || 0), dur, up: (k, o) => { o.m.material.opacity = Math.sin(k * Math.PI) * .75; o.m.scale.y = Math.min(1, k * 4); } }); };
  /* glowing strip on the floor (a court line lighting up) */
  const strip = (x0, z0, x1, z1, wdt, colr, dur, delay, pulses) => { const len = Math.hypot(x1 - x0, z1 - z0), m = new T.Mesh(new T.PlaneGeometry(len, wdt), addMat(colr, 0)); m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(z1 - z0, x1 - x0); m.position.set((x0 + x1) / 2, .035, (z0 + z1) / 2); add(m); live.push({ m, t: -(delay || 0), dur, up: (k, o) => { const pl = pulses || 1; o.m.material.opacity = Math.abs(Math.sin(k * Math.PI * pl)) * (1 - k * .4); } }); };
  /* trail behind the ball / shuttle */
  const TN = 26, tg = new T.BufferGeometry(), tp = new Float32Array(TN * 3), tc = new Float32Array(TN * 3); tg.setAttribute('position', new T.BufferAttribute(tp, 3)); tg.setAttribute('color', new T.BufferAttribute(tc, 3));
  const trailLine = new T.Points(tg, new T.PointsMaterial({ size: sp.L > 40 ? .7 : .2, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })); trailLine.frustumCulled = false; add(trailLine);
  let trail = { on: 0, c: [1, 1, 1], hist: [] };
  /* LED ribbon on the ad boards (football): a colour wave runs along the touchline */
  let ribbon = null;
  if (sp.kind === 'goal') { const n = 40, bx = L / 2 + Math.max(3, L * .04), bz = W / 2 + Math.max(2, W * .08), sc = Math.max(.5, Math.min(3.5, L / 30)); ribbon = [];
    for (let i = 0; i < n; i++) { const m = new T.Mesh(new T.PlaneGeometry(bx * 2 / n * .96, .22 * sc), addMat(0xffffff, 0)); m.position.set(-bx + (i + .5) * bx * 2 / n, .95 * sc, bz - .45); m.rotation.y = Math.PI; add(m); ribbon.push(m); } }
  let rib = null;
  /* football goal net that bulges where the ball hits */
  const nets = [];
  if (sp.kind === 'goal') for (const sg of [-1, 1]) { const g2 = new T.PlaneGeometry(7.32, 2.44, 18, 8), base = g2.attributes.position.array.slice(); const m = new T.Mesh(g2, new T.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: .55, depthWrite: false }));
    m.rotation.y = Math.PI / 2; m.position.set(sg * (L / 2 + 1.95), 1.22, 0); add(m); nets.push({ m, sg, base, hit: null }); }
  /* kabaddi: benches for the sitting blocks behind each end line */
  if (sp.kind === 'raid') for (const sg of [-1, 1]) { const b = new T.Mesh(new T.BoxGeometry(.5, .45, 4.2), new T.MeshStandardMaterial({ color: 0x24305a, roughness: .6 })); b.position.set(sg * (L / 2 + 1.7), .225, 0); b.castShadow = true; add(b); }
  /* shuttlecock and ball looks */
  let shuttle = null, ballDone = false;
  const dressBall = (ballMesh) => { if (ballDone || !ballMesh) return; ballDone = true; if (!(sp.kind === 'goal' || sp.shuttle || sp.net === 2.43)) return;
    if (sp.shuttle) { const g2 = new T.Group(); const cork = new T.Mesh(new T.SphereGeometry(.028, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: 0xf3efe6, roughness: .6 })); cork.rotation.x = Math.PI; const skirt = new T.Mesh(new T.CylinderGeometry(.034, .013, .07, 16, 1, true), new T.MeshStandardMaterial({ color: 0xffffff, roughness: .5, side: T.DoubleSide, transparent: true, opacity: .92 })); skirt.position.y = .04; cork.position.y = 0; g2.add(cork, skirt); g2.scale.setScalar(1.6); add(g2); shuttle = g2; return; }
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    if (sp.kind === 'goal') { x.fillStyle = '#f7f7f4'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#10204a'; for (let i = 0; i < 6; i++) { const cx = 21 + i * 43, cy = 28 + (i % 2) * 70; x.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; x.lineTo(cx + Math.cos(a) * 15, cy + Math.sin(a) * 15); } x.fill(); } x.strokeStyle = '#c4f000'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 64); x.lineTo(256, 64); x.stroke(); }
    else { x.fillStyle = '#ffffff'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#12266a'; x.beginPath(); x.moveTo(0, 20); x.bezierCurveTo(80, 60, 170, -10, 256, 30); x.lineTo(256, 56); x.bezierCurveTo(170, 18, 80, 88, 0, 48); x.fill(); x.fillStyle = '#ffc531'; x.beginPath(); x.moveTo(0, 74); x.bezierCurveTo(80, 114, 170, 44, 256, 84); x.lineTo(256, 108); x.bezierCurveTo(170, 70, 80, 140, 0, 100); x.fill(); }
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; ballMesh.material = new T.MeshStandardMaterial({ map: tx, roughness: .45 }); };
  const kitCol = c => new T.Color(c || '#ffd84d');
  const api = {
    /* kind: goal | penaltyMiss | touch | midline | bonus | superRaid | tackle | superTackle | allOut | spikeTrail | kill | blockWall | ace | smashTrail | rallyWin | serve */
    fire(kind, d) { d = d || {}; const x = d.x || 0, z = d.z || 0, c = kitCol(d.col);
      if (kind === 'goal') { const n = nets.find(q => q.sg === (d.sg || 1)); if (n) n.hit = { t: 0, y: d.y || 1, z: d.z || 0 };
        sheet((d.sg || 1) * L / 2, 0, 7.6, 2.8, Math.PI / 2, 0xffe27a, 1.6, 1); burst((d.sg || 1) * L / 2, 1.4, d.z || 0, 70, [[1, .9, .4], [1, 1, 1], [c.r, c.g, c.b]], 9, 7, 1.6, 9); rib = { t: 0, c, sg: d.sg || 1 }; }
      else if (kind === 'penaltyMiss') { burst(x, 1, z, 24, [[.8, .9, 1]], 5, 4, .8); }
      else if (kind === 'midline') { strip(0, -W / 2 + 1, 0, W / 2 - 1, .16, 0xffc531, 1.1, 0, 2); }
      else if (kind === 'bonus') { const sx = d.sx || 1; strip(sx * 4.75, -W / 2 + 1, sx * 4.75, W / 2 - 1, .16, 0x35e0ff, 1.2, 0, 2); burst(x, .1, z, 18, [[.4, .95, 1]], 2.5, 2, .7); }
      else if (kind === 'touch') { ring(x, z, .2, 1.6, 0xff8a1e, .55); burst(x, 1.1, z, 22, [[1, .6, .15], [1, .85, .3]], 3.2, 2.5, .6); }
      else if (kind === 'superRaid') { const sx = d.sx || 1; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; pillar(sx * 3.25 + Math.cos(a) * 3.1, Math.sin(a) * 3.6, 6, 0xff9a1f, 1.8, i * .07); } }
      else if (kind === 'tackle' || kind === 'superTackle') { const big = kind === 'superTackle'; live.push({ m: null, t: 0, dur: big ? 1.1 : .7, up: () => {} }); ring(x, z, big ? 3.2 : 2.2, .35, big ? 0x6fd0ff : 0xcfe8ff, big ? 1.0 : .6); if (big) { ring(x, z, 4.2, .5, 0x2f6dff, 1.25); burst(x, .5, z, 40, [[.5, .8, 1], [1, 1, 1]], 4, 3, .9); } }
      else if (kind === 'allOut') { const sx = d.sx || 1; for (let i = 0; i < 6; i++) strip(sx * (i + .5) * 6.5 / 6, -W / 2 + 1, sx * (i + .5) * 6.5 / 6, W / 2 - 1, 1.05, 0xff2a3a, 1.4, i * .09, 1); }
      else if (kind === 'spikeTrail') { trail = { on: d.dur || .5, c: [.3, .95, 1], hist: [] }; }
      else if (kind === 'smashTrail') { trail = { on: d.dur || .45, c: [1, .93, .55], hist: [] }; }
      else if (kind === 'kill') { ring(x, z, .2, 3.0, 0x35e0ff, .7); ring(x, z, .1, 1.6, 0xffffff, .45); if (sp.n === 2) burst(x, .05, z, 60, [[.95, .82, .55], [.85, .72, .45]], 3.5, 3.5, 1.1, 8); else burst(x, .1, z, 26, [[.4, .95, 1], [1, 1, 1]], 4, 2.5, .6); }
      else if (kind === 'blockWall') { const nz = sp.W; sheet(0, 0, nz + .8, (sp.net || 2.43) + 1.2, Math.PI / 2, 0xb46bff, .9, 0); burst(d.x || 0, (sp.net || 2.43) + .5, d.z || 0, 30, [[.75, .45, 1], [1, 1, 1]], 3, 2, .7); }
      else if (kind === 'ace') { const sx = d.sx || 1; strip(sx * L / 4, -W / 2, sx * L / 4, W / 2, L / 2, 0x35e0ff, .9, 0, 1); ring(x, z, .2, 2.4, 0xffffff, .6); }
      else if (kind === 'rallyWin') { const sx = d.sx || 1, X = sx * L / 2; for (const zz of [-W / 2, W / 2]) strip(0, zz, X, zz, .1, 0xc4f000, 1.2, 0, 3); strip(X, -W / 2, X, W / 2, .1, 0xc4f000, 1.2, 0, 3); burst(x, .05, z, 30, [[1, 1, 1], [.95, .95, .9]], 1.6, 1.8, 1.4, 2.5); }
      else if (kind === 'serve') { ring(x, z, .1, .8, 0xffffff, .35); } },
    tick(dt, ctx) { ctx = ctx || {};
      for (let i = live.length - 1; i >= 0; i--) { const o = live[i]; o.t += dt; if (o.t < 0) { if (o.m) o.m.visible = false; continue; } if (o.m) o.m.visible = true; const k = o.t / o.dur; if (k >= 1) { if (o.m) { group.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose(); } live.splice(i, 1); continue; } o.up(k, o); }
      for (let i = 0; i < NP; i++) { const p = P[i]; if (p.life <= 0) { pos[i * 3 + 1] = -50; continue; } p.life -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y = Math.max(.02, p.y + p.vy * dt); p.z += p.vz * dt; const f = Math.max(0, p.life / p.max); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 3] = p.c[0] * f; col[i * 3 + 1] = p.c[1] * f; col[i * 3 + 2] = p.c[2] * f; }
      pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true;
      const b = ctx.ball;
      if (trail.on > 0 && b) { trail.on -= dt; trail.hist.unshift([b.x, b.y, b.z]); trail.hist.length = Math.min(trail.hist.length, TN); } else if (trail.hist.length) trail.hist.pop();
      for (let i = 0; i < TN; i++) { const h = trail.hist[i]; if (!h) { tp[i * 3 + 1] = -50; continue; } tp[i * 3] = h[0]; tp[i * 3 + 1] = h[1]; tp[i * 3 + 2] = h[2]; const f = 1 - i / TN; tc[i * 3] = trail.c[0] * f; tc[i * 3 + 1] = trail.c[1] * f; tc[i * 3 + 2] = trail.c[2] * f; }
      tg.attributes.position.needsUpdate = true; tg.attributes.color.needsUpdate = true;
      for (const n of nets) { const a = n.m.geometry.attributes.position, arr = a.array; let any = false;
        if (n.hit) { n.hit.t += dt; const k = n.hit.t, amp = k < .15 ? k / .15 : Math.max(0, Math.exp(-(k - .15) * 3) * Math.cos((k - .15) * 14)); for (let i = 0; i < arr.length; i += 3) { const px = n.base[i], py = n.base[i + 1], dd = Math.hypot(px - n.hit.z * -n.sg * 0 - n.hit.z, py - (n.hit.y - 1.22)); arr[i + 2] = n.base[i + 2] + Math.exp(-dd * dd / 2.2) * .9 * amp; } any = true; if (k > 2.5) n.hit = null; }
        if (any) a.needsUpdate = true; }
      if (ribbon) { const c = rib ? rib.c : null; if (rib) rib.t += dt; ribbon.forEach((m, i) => { if (!rib || rib.t > 3.2) { m.material.opacity = 0; return; } const ph = i / ribbon.length * 6 - rib.t * 7 * rib.sg; m.material.color.copy(c).lerp(new T.Color(1, 1, 1), Math.max(0, Math.sin(ph * 2)) * .5); m.material.opacity = (.5 + .5 * Math.sin(ph)) * Math.min(1, (3.2 - rib.t)); }); if (rib && rib.t > 3.2) rib = null; }
      if (ctx.ballMesh) dressBall(ctx.ballMesh);
      if (shuttle) { if (ctx.ballMesh) ctx.ballMesh.visible = false; if (b && b.y != null) { shuttle.visible = true; shuttle.position.set(b.x, Math.max(.05, b.y), b.z); const pv = api._pv || [b.x, b.y, b.z], dx = b.x - pv[0], dy = b.y - pv[1], dz = b.z - pv[2], l = Math.hypot(dx, dy, dz); if (l > 1e-4) { const dir = new T.Vector3(-dx, -dy, -dz).normalize(); shuttle.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir); } else if (b.y < .1) { shuttle.quaternion.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2.4); } api._pv = [b.x, b.y, b.z]; } else shuttle.visible = false; }
      else if (ctx.ballMesh && b && sp.kind !== 'net') { const pv = api._pv || [b.x, b.y, b.z], d = Math.hypot(b.x - pv[0], b.z - pv[2]); ctx.ballMesh.rotation.z -= d / .11; api._pv = [b.x, b.y, b.z]; }
    },
    get count() { return live.length; },
  };
  return api;
}
