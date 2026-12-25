// Scoring Heroes — links the 3D cricket match to the broadcast room.
//   game.html?room=X                 → you play; every ball you play is sent to the room's overlay/controller
//   game.html?mode=broadcast&room=X  → clean live window: no buttons, broadcast score bar, team names,
//                                     colours and logos from the provider/controller, and each real ball
//                                     event is acted out in 3D (after the same stream delay as the overlay)
import { Bridge, getRoom } from './bridge.js';
import { createOverlay } from './overlay-view.js';
import { cleanState, applyFeed } from './store.js';
import { matchTeamKits } from '/vendor/shfixturekits.js?v=3';

const q = new URLSearchParams(location.search);
const BC = q.get('mode') === 'broadcast';
const room = getRoom();
const wait = () => new Promise(r => { const t = setInterval(() => { if (window.CRK) { clearInterval(t); r(window.CRK); } }, 100); });

const EMBED = q.get('mode') === 'embed';

// speed gun chip (broadcast and embed modes): shows the delivery speed for a few seconds after release
function speedGun() {
  const el = document.createElement('div');
  el.id = 'shbSpeed';
  el.style.cssText = 'position:fixed;left:50%;top:4%;transform:translateX(-50%) translateY(-8px);z-index:8;padding:6px 14px;border-radius:8px;background:rgba(6,14,36,.86);border:1px solid rgba(255,255,255,.25);color:#fff;font:800 clamp(13px,2.6vw,22px)/1 "Barlow Condensed",system-ui,sans-serif;letter-spacing:1px;opacity:0;transition:opacity .25s,transform .25s;pointer-events:none';
  document.body.appendChild(el);
  let t = 0;
  window.__shbSpeed = kmh => { el.innerHTML = `<span style="color:#facc15">${kmh}</span> KM/H`; el.style.opacity = '1'; el.style.transform = 'translateX(-50%)'; clearTimeout(t); t = setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(-50%) translateY(-8px)'; }, 3200); };
}

wait().then(CRK => {
  if (BC || EMBED) speedGun();
  let latest = null, lastEv = null, lastTeams = '';
  const queue = [];
  const FC = q.get('facecam');
  if (FC && EMBED) {   // face check: real athletes, then this player's face on the bowler (bowlers never wear a helmet)
    const nm = String(FC).slice(0, 60);
    CRK.teams.B.name = 'FACE CHECK'; CRK.teams.B.col = '#0a1f5c'; CRK.applyTeams(); embed.real = 1; if (CRK.realPlayers) CRK.realPlayers({ base: '/vendor/' }).catch(e => console.warn('SH athletes not available', e));
    let n = 0; const t = setInterval(() => { const r = CRK.bowler && CRK.bowler.rig; if ((r && r.kitted) || ++n > 90) { clearInterval(t); CRK.setLook && CRK.setLook('bowl', null, null, nm); } }, 500);   // once the real athletes are in
  }
  if (EMBED) return embed(CRK);
  const ov = BC ? createOverlay(document.getElementById('bcov'), { extra: 4.5 }) : null;   // score bar changes after the 3D ball lands
  if (BC) document.body.classList.add('bc');

  // ---- team names / colours / logos into the 3D scene ----
  function teamsTo3D(s) {
    const key = JSON.stringify([s.teams.A.name, s.teams.A.col, s.teams.B.name, s.teams.B.col, s.games.cricket.bat]);
    if (key === lastTeams) return; lastTeams = key;
    const bat = s.games.cricket.bat === 'B' ? s.teams.B : s.teams.A, bowl = s.games.cricket.bat === 'B' ? s.teams.A : s.teams.B;
    CRK.teams.A.name = bat.name.slice(0, 18); CRK.teams.A.col = bat.col;   // 3D "A" = batting side (batters, their dugout)
    CRK.teams.B.name = bowl.name.slice(0, 18); CRK.teams.B.col = bowl.col; // 3D "B" = fielding side
    CRK.applyTeams();
  }

  // ---- act a real ball event out in 3D ----
  const PLAY = { four: ['full', 'cover', false], six: ['good', 'straight', true], wicket: ['yorker', 'leave', false], dot: ['good', 'defend', false], run: ['pads', 'flick', false], extra: ['shortwide', 'leave', false] };
  function playNext() {
    if (!queue.length || CRK.state().phase !== 'idle' || (CRK.busy && CRK.busy())) return;
    const ev = queue.shift(), m = PLAY[ev.k]; if (!m) return;
    CRK.setDelivery(m[0]); CRK.setShot(m[1]); CRK.setLofted(m[2]); CRK.auto = true; CRK.bowl();
  }
  setInterval(playNext, 250);

  function show(s, via) {
    latest = s; teamsTo3D(s);
    if (!BC) return;
    ov.push(s);
    const ev = s.ev;
    if (lastEv === null) { lastEv = ev ? ev.id : ''; return; }   // never act out an old ball on load
    if (ev && ev.id !== lastEv) {
      const first = false; lastEv = ev.id;
      if (!first && !ev.quiet && PLAY[ev.k] && s.sport === 'cricket') {
        const d = (s.delay || 0) * 1000;   // same stream delay as the overlay
        setTimeout(() => { queue.push(ev); if (queue.length > 3) queue.splice(0, queue.length - 3); }, d);
      }
    }
  }

  const bridge = new Bridge({ room, role: BC ? 'game-live' : 'game',
    onState(s) { const x = cleanState(s, room); if (!latest || x.seq >= latest.seq) show(x); },
    onFeed(p, id) { const x = applyFeed(JSON.parse(JSON.stringify(latest || cleanState(null, room))), p, id); x.seq = (latest ? latest.seq : 0); show(x); } });

  // the 3D game's own pushLiveCricketUpdate still works; in broadcast mode it also drives the score bar
  if (BC) { const orig = CRK.pushLive; window.pushLiveCricketUpdate = p => { bridge.onFeed(p, 'pl-' + Date.now()); return true; }; void orig; }

  // when you play the game yourself, send each ball to the room
  window.__shbOut = r => {
    if (BC) return;   // broadcast window only shows; it never scores
    const sc = CRK.score;
    const k = r.w ? 'wicket' : r.r === 4 ? 'four' : r.r === 6 ? 'six' : r.r ? 'runs' : 'dot';
    bridge.sendFeed({ sport: 'cricket', runs: sc.runs, wickets: sc.wk, balls: sc.balls, fours: sc.fours, sixes: sc.sixes, eventKey: k, eventRuns: r.r || 0, lastBall: (r.how || '').split(' ·')[0], teamA: CRK.teams.A.name, teamB: CRK.teams.B.name });
  };
  bridge.start();
  window.SHB = { bridge, ov, queue, get latest() { return latest; } };
});

// ?mode=embed — the 3D ground inside the app's live player (virtual-live). The player keeps its own
// graphics, commentary and crowd sound; this frame only draws the match, silently, from its messages:
//   {shb3d:'teams', A:{name,col}, B:{name,col}, fixture:{id,type}}   A = batting side, B = fielding side
//   {shb3d:'look', who:'bat'|'ns'|'bowl', skin:'#rrggbb', hair:'#rrggbb', meta:{country,team,role,style,born}}   tones read from the player's photo; meta builds his own 3D body
//   {shb3d:'entry'}   innings start: umpires, fielding side and openers walk out
//   {shb3d:'face', name}   that player's face was just saved: repaint his head
//   {shb3d:'bowlType', spin:true|false}   batter: helmet against pace, cap or bare head against spin
//   {shb3d:'field', fmt:'t20'|'odi'|'test', overs, balls, style, spin, lh, rrr, crr, newBatter}   the captain's field: ICC 28.7 stage from the ball count, bowler type, batter's hand, match situation
//   {shb3d:'ball', k:'4'|'6'|'W'|'wd'|'nb'|'0'|'1'|'2'|'3', how?:'bowled'|'caught'|'caught-keeper'|'caught-bowler'|'lbw'|'stumped'|'run-out'|'hit-wicket'}
//     also 'obstructing' | 'handled' | 'hit-twice' | 'retired-out' | 'timed-out' (the last two need no ball bowled)
//     how = the provider's dismissal, so each kind of out is acted out its own way (a catch is taken, an lbw hits the pad, a stumping breaks the stumps)
function embed(CRK) {
  document.body.classList.add('bc', 'embed');
  try { CRK.audio.set(false); } catch (e) {}
  try { CRK.setVoice(false); } catch (e) {}
  CRK.replay.auto = false;
  // every outcome has several real strokes, each tested to give exactly that result (cover/straight drive, pull, cut, flick, lofted pull/flick/drive);
  // the stroke changes ball to ball, so fours and sixes do not all look the same
  const K = { '4': [['full', 'cover', false], ['full', 'straight', false], ['bouncer', 'pull', false], ['shortwide', 'cut', false], ['pads', 'flick', false]],
    '6': [['good', 'straight', true], ['bouncer', 'pull', true], ['pads', 'flick', true], ['full', 'cover', true]],
    W: [['yorker', 'leave', false]], wd: [['shortwide', 'leave', false]], nb: [['good', 'defend', false]],
    '0': [['good', 'defend', false], ['shortwide', 'leave', false], ['yorker', 'defend', false]],
    '1': [['pads', 'flick', false], ['full', 'cover', false], ['shortwide', 'cut', false], ['good', 'straight', false]],
    '2': [['full', 'cover', false], ['bouncer', 'pull', false], ['pads', 'flick', false]],
    '3': [['full', 'straight', false], ['full', 'cover', false], ['pads', 'flick', false]] };
  // the delivery and stroke for each kind of out: the 3D then steers a catch to a real fielder and calls the out the data gives
  const WK = { bowled: [['yorker', 'leave', false], ['full', 'leave', false]], lbw: [['pads', 'leave', false]],
    caught: [['full', 'straight', true], ['bouncer', 'pull', true], ['pads', 'flick', true], ['full', 'cover', true]],
    'caught-keeper': [['shortwide', 'cut', false], ['good', 'defend', false]], 'caught-bowler': [['good', 'straight', false]],
    stumped: [['shortwide', 'leave', false]], 'run-out': [['pads', 'flick', false], ['full', 'cover', false]], 'hit-wicket': [['bouncer', 'pull', false]],
    obstructing: [['pads', 'flick', false], ['full', 'cover', false]], handled: [['yorker', 'leave', false]], 'hit-twice': [['good', 'defend', false]] };
  // no ball is bowled for these two: the batter walks off (retired out, Law 25.4.3) or the next one is too late (timed out, Law 40)
  const NOBALL = { 'retired-out': 1, 'timed-out': 1 };
  const lastPick = {};
  const pick = (k, how) => { const L = (k === 'W' && WK[how]) || K[k]; k = k === 'W' && WK[how] ? 'W' + how : k; if (L.length < 2) return L[0]; let i; do { i = Math.floor(Math.random() * L.length); } while (i === lastPick[k]); lastPick[k] = i; return L[i]; };
  const queue = [];
  // tell the player the moment bat meets ball (or the ball is dead), so its FOUR / SIX / OUT graphic lands on time on any phone speed
  let lastPh = 'idle', told = true;
  setInterval(() => {
    const ph = CRK.state().phase;
    if (ph === 'runup') told = false;
    if (!told && (ph === 'hit' || ph === 'dead' || (ph === 'idle' && lastPh !== 'idle'))) { told = true; try { window.parent.postMessage({ shb3d: 'contact' }, '*'); } catch (e) {} }
    lastPh = ph;
  }, 50);
  setInterval(() => {
    if (!queue.length || CRK.state().phase !== 'idle' || (CRK.prepping && CRK.prepping())) return;
    const it = queue.shift(), k = typeof it === 'object' ? it.k : it, how = typeof it === 'object' ? it.how : ''; if (k === 'W' && NOBALL[how] && CRK.noBallOut) { CRK.noBallOut(how); return; } if (!K[k]) return; const m = pick(k, how);
    CRK.setDelivery(m[0]); CRK.setShot(m[1]); CRK.setLofted(m[2]); CRK.auto = true; if (CRK.target) CRK.target(k); if (CRK.wantHow) CRK.wantHow(k === 'W' ? how : ''); CRK.bowl();
  }, 200);
  const col = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);
  let tossFixture='', tossShown=false, ballReceived=false;
  addEventListener('message', e => {
    if (e.source !== window.parent) return;
    const d = e.data; if (!d || typeof d !== 'object') return;
    if (d.shb3d === 'teams') {
      const id=e.origin===location.origin && typeof d.fixture?.id==='string' ? d.fixture.id : '';
      if(id && tossFixture!==id){tossFixture=id;tossShown=false;ballReceived=false;CRK.stopTossCloseup?.();}
      if(e.origin===location.origin)CRK.setStatureFixture?.(id);
      const fixtureKits = e.origin === location.origin ? matchTeamKits(d.fixture, d.A, d.B) : null;
      for (const k of ['A', 'B']) {
        const t = d[k]; if (!t) continue;
        if (typeof t.name === 'string' && t.name.trim()) CRK.teams[k].name = t.name.trim().slice(0, 18);
        const variant = fixtureKits?.[k];
        if (variant) CRK.teams[k].fixtureKit = variant.id;
        else delete CRK.teams[k].fixtureKit;
        if (variant || col(t.col)) CRK.teams[k].col = variant?.shirt || t.col;
      }
      CRK.applyTeams();
      // first team colours known: swap the stick players for the app's SH athletes (skinned body + SH kit), when the app serves them
      if (!embed.real && CRK.realPlayers) { embed.real = 1; const women = ['A', 'B'].some(k => /\bwomen\b|\bwomens\b|\(w\)|\bw$/i.test((d[k] && d[k].name) || '')); CRK.realPlayers({ base: '/vendor/', women }).catch(e => console.warn('SH athletes not available', e)); }
    } else if (d.shb3d === 'tossCloseup' && e.origin===location.origin && tossFixture && d.id===tossFixture) {
      if(d.remaining===0)CRK.stopTossCloseup?.();
      else if(!tossShown&&!ballReceived&&Number.isFinite(d.remaining)&&d.remaining>0)
        tossShown=!!CRK.tossCloseup?.(d.remaining);
    } else if (d.shb3d === 'ball' && K[String(d.k)]) { ballReceived=true; CRK.stopTossCloseup?.(); queue.push({ k: String(d.k), how: WK[d.how] || NOBALL[d.how] ? String(d.how) : '' }); if (queue.length > 2) queue.splice(0, queue.length - 2); }
    else if (d.shb3d === 'face' && CRK.faceNew) CRK.faceNew(String(d.name || '').slice(0, 80));   // a player's face was just saved: show it now
    else if (d.shb3d === 'sky' && CRK.setMood) CRK.setMood(String(d.sky));
    else if (d.shb3d === 'venue' && CRK.setVenue) CRK.setVenue(String(d.name || '').slice(0, 40));
    else if (d.shb3d === 'look' && CRK.setLook && /^(bat|ns|bowl)$/.test(d.who)) {
      if(d.fixtureId!==undefined&&(e.origin!==location.origin||!tossFixture||d.fixtureId!==tossFixture))return;
      if(d.strictFace===true&&e.origin===location.origin) CRK.setMatchFace?.(d.who,d.playerId);
      CRK.setLook(d.who, /^#[0-9a-f]{6}$/i.test(d.skin) ? d.skin : null, /^#[0-9a-f]{6}$/i.test(d.hair) ? d.hair : null, String(d.name || '').slice(0, 60), d.meta && typeof d.meta === 'object' ? Object.fromEntries(['country', 'team', 'role', 'style', 'born'].map(k => [k, String(d.meta[k] || '').slice(0, 60)])) : null);
    }
    else if (d.shb3d === 'end' && CRK.matchEnd) { ballReceived=true; CRK.stopTossCloseup?.(); CRK.matchEnd(); }
    else if (d.shb3d === 'entry' && CRK.entry) { CRK.stopTossCloseup?.(); CRK.entry(); }
    else if (d.shb3d === 'bowlType' && CRK.setBowlType) CRK.setBowlType(d.spin == null ? null : !!d.spin);   // null = his style is not known yet: neutral run-up
    else if (d.shb3d === 'brk' && CRK.setBreak) CRK.setBreak(String(d.kind || '').slice(0, 12));   // a stoppage on the live page (injury, drinks, review, rain…): fielders gather; '' = play on
    else if (d.shb3d === 'field' && CRK.setField) CRK.setField({ fmt: /^(t20|odi|test)$/.test(d.fmt) ? d.fmt : 't20', overs: +d.overs || 20, balls: Number.isFinite(+d.balls) ? Math.max(0, +d.balls) : null, style: String(d.style || '').slice(0, 40), spin: d.spin == null ? null : !!d.spin, lh: !!d.lh, rrr: +d.rrr || 0, crr: +d.crr || 0, newBatter: !!d.newBatter });
    else if (d.shb3d === 'mute') { try { CRK.audio.set(false); CRK.setVoice(false); } catch (_) {} }
  });
  window.SHB = { queue, embed: true };
  try { window.parent.postMessage({ shb3d: 'ready' }, '*'); } catch (e) {}
}
