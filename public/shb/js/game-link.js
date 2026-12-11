// Scoring Heroes — links the 3D cricket match to the broadcast room.
//   game.html?room=X                 → you play; every ball you play is sent to the room's overlay/controller
//   game.html?mode=broadcast&room=X  → clean live window: no buttons, broadcast score bar, team names,
//                                     colours and logos from the provider/controller, and each real ball
//                                     event is acted out in 3D (after the same stream delay as the overlay)
import { Bridge, getRoom } from './bridge.js';
import { createOverlay } from './overlay-view.js';
import { cleanState, applyFeed } from './store.js';
import { resolveTeamKit, resolveMatchTeamKit } from './team-kits.js';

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
  let latest = null, lastEv = null, lastTeams = '', lastAppearance = '';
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
    const key = JSON.stringify([s.teams.A.name, s.teams.A.col, s.teams.B.name, s.teams.B.col, s.games.cricket.bat, s.format, s.players, s.title]);
    if (key === lastTeams) return; lastTeams = key;
    const bat = s.games.cricket.bat === 'B' ? s.teams.B : s.teams.A, bowl = s.games.cricket.bat === 'B' ? s.teams.A : s.teams.B;
    const batKit = resolveTeamKit(bat.name, bat.col), bowlKit = resolveTeamKit(bowl.name, bowl.col);
    CRK.teams.A.name = bat.name.slice(0, 18); CRK.teams.A.col = batKit.primary;   // 3D "A" = batting side
    CRK.teams.B.name = bowl.name.slice(0, 18); CRK.teams.B.col = bowlKit.primary; // 3D "B" = fielding side
    CRK.applyTeams();
    const women = s.players === 'women' || /\bwomen\b|\bwomens\b|\(w\)|\bw$/i.test([s.title,s.teams.A.name,s.teams.B.name].join(' '));
    const format = ['test','odi','t20'].includes(s.format) ? s.format : 't20';
    const appearance = JSON.stringify([women,format,batKit,bowlKit]);
    if (appearance !== lastAppearance) { lastAppearance = appearance; CRK.realPlayers && CRK.realPlayers({base:'/vendor/',women,format,kitA:batKit.primary,kitB:bowlKit.primary,pantsA:batKit.pants,pantsB:bowlKit.pants,accentA:batKit.accent,accentB:bowlKit.accent}).catch(e=>console.warn('SH athletes not available',e)); }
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
        setTimeout(() => { queue.push(ev); if (queue.length > 12) queue.splice(0, queue.length - 12); }, d);
      }
    }
  }

  const sync = document.createElement('div');
  sync.id = 'shbRelayStatus';
  sync.style.cssText = 'position:fixed;left:10px;top:10px;z-index:30;padding:6px 10px;border-radius:6px;background:rgba(5,10,20,.82);border:1px solid rgba(255,255,255,.22);color:#fff;font:700 11px/1.2 system-ui,sans-serif;letter-spacing:.04em;pointer-events:none';
  sync.textContent = 'RELAY: CONNECTING';
  document.body.appendChild(sync);
  const bridge = new Bridge({ room, role: BC ? 'game-live' : 'game',
    onStatus(st) {
      const connected = st.relay === 'on';
      sync.textContent = connected ? `RELAY LIVE • ${st.peers} DEVICE${st.peers === 1 ? '' : 'S'}` : st.relay === 'retry' ? 'RELAY RECONNECTING' : st.relay === 'connecting' ? 'RELAY CONNECTING' : 'LOCAL ONLY • NO RELAY';
      sync.style.borderColor = connected ? '#22c55e' : '#f59e0b';
      sync.style.color = connected ? '#bbf7d0' : '#fde68a';
      sync.title = st.relayMsg || 'Same-browser sync only';
    },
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
//   {shb3d:'teams', A:{name,col}, B:{name,col}}   A = batting side, B = fielding side
//   {shb3d:'look', who:'bat'|'ns'|'bowl', skin:'#rrggbb', hair:'#rrggbb', meta:{country,team,role,style,born}}   tones read from the player's photo; meta builds his own 3D body
//   {shb3d:'players', activePlayers:{batter,nonStriker,bowler,keeper,fielders:[],umpires:[]}}   real face photos for every active role
//   {shb3d:'entry'}   innings start: umpires, fielding side and openers walk out
//   {shb3d:'face', name}   that player's face was just saved: repaint his head
//   {shb3d:'bowlType', spin:true|false}   batter: helmet against pace, cap or bare head against spin
//   {shb3d:'ball', k:'4'|'6'|'W'|'wd'|'nb'|'0'|'1'|'2'|'3'}
function embed(CRK) {
  document.body.classList.add('bc', 'embed');
  try { CRK.audio.set(false); } catch (e) {}
  try { CRK.setVoice(false); } catch (e) {}
  CRK.replay.auto = false;
  const requireHuman = q.get('requireHuman') === '1';
  let requestedView = '', readyView = '', loadedView = '', viewGeneration = 0;
  const notifyView = (shb3d, viewKey, reason) => window.parent.postMessage({shb3d, viewKey, reason}, location.origin);
  if (requireHuman) {
    const canvas = document.querySelector?.('canvas');
    canvas?.addEventListener('webglcontextlost', () => {
      readyView = '';
      notifyView('athletes-unavailable', requestedView, 'webgl');
    });
    canvas?.addEventListener('webglcontextrestored', () => {
      if (requestedView && loadedView === requestedView && CRK.humanRosterReady?.()) {
        readyView = requestedView;
        notifyView('athletes-ready', readyView);
      }
    });
  }
  // every outcome has several real strokes, each tested to give exactly that result (cover/straight drive, pull, cut, flick, lofted pull/flick/drive);
  // the stroke changes ball to ball, so fours and sixes do not all look the same
  const K = { '4': [['full', 'cover', false], ['full', 'straight', false], ['bouncer', 'pull', false], ['shortwide', 'cut', false], ['pads', 'flick', false]],
    '6': [['good', 'straight', true], ['bouncer', 'pull', true], ['pads', 'flick', true], ['full', 'cover', true]],
    W: [['yorker', 'leave', false]], wd: [['shortwide', 'leave', false]], nb: [['good', 'defend', false]],
    '0': [['good', 'defend', false], ['shortwide', 'leave', false], ['yorker', 'defend', false]],
    '1': [['pads', 'flick', false], ['full', 'cover', false], ['shortwide', 'cut', false], ['good', 'straight', false]],
    '2': [['full', 'cover', false], ['bouncer', 'pull', false], ['pads', 'flick', false]],
    '3': [['full', 'straight', false], ['full', 'cover', false], ['pads', 'flick', false]] };
  const lastPick = {};
  const pick = k => { const L = K[k]; if (L.length < 2) return L[0]; let i; do { i = Math.floor(Math.random() * L.length); } while (i === lastPick[k]); lastPick[k] = i; return L[i]; };
  const queue = [];
  // tell the player the moment bat meets ball (or the ball is dead), so its FOUR / SIX / OUT graphic lands on time on any phone speed
  let lastPh = 'idle', told = true, activeEventId = null;
  setInterval(() => {
    const ph = CRK.state().phase;
    if (ph === 'runup') told = false;
    if (!told && (ph === 'hit' || ph === 'dead' || (ph === 'idle' && lastPh !== 'idle'))) { told = true; try { window.parent.postMessage({ shb3d: 'contact', eventId:activeEventId }, requireHuman?location.origin:'*'); } catch (e) {} }
    lastPh = ph;
  }, 50);
  setInterval(() => {
    if ((requireHuman && !readyView) || !queue.length || CRK.state().phase !== 'idle') return;
    const event = queue.shift(), k=event.k; if (!K[k]) return; activeEventId=event.id; const m = pick(k);
    CRK.setDelivery(m[0]); CRK.setShot(m[1]); CRK.setLofted(m[2]); CRK.auto = true; if (CRK.target) CRK.target(k); CRK.bowl();
  }, 200);
  const col = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);
  addEventListener('message', e => {
    if (e.source !== window.parent || (requireHuman && e.origin !== location.origin)) return;
    const d = e.data; if (!d || typeof d !== 'object') return;
    if (d.shb3d === 'teams') {
      for (const k of ['A', 'B']) { const t = d[k]; if (!t) continue; if (typeof t.name === 'string' && t.name.trim()) CRK.teams[k].name = t.name.trim().slice(0, 18); if (col(t.col)) CRK.teams[k].col = t.col; }
      CRK.applyTeams();
      // Carry the real match format into the player kit pipeline. Test kits must not silently fall back to T20.
      const format = ['test', 'odi', 't20'].includes(String(d.format || '').toLowerCase()) ? String(d.format).toLowerCase() : 't20';
      const women = ['A', 'B'].some(k => /\bwomen\b|\bwomens\b|\(w\)|\bw$/i.test((d[k] && d[k].name) || ''));
      if (requireHuman) {
        const viewKey = typeof d.viewKey === 'string' ? d.viewKey : '';
        if (!viewKey || viewKey === requestedView) return;
        requestedView = viewKey;
        readyView = '';
        queue.length = 0;
        const generation = ++viewGeneration;
        const complete = ok => {
          if (generation !== viewGeneration) return;
          readyView = ok ? viewKey : '';
          loadedView = readyView;
          notifyView(ok ? 'athletes-ready' : 'athletes-unavailable', viewKey, ok ? undefined : 'assets');
        };
        const kitForField = typeof resolveMatchTeamKit === 'function' ? resolveMatchTeamKit : (n,{fallback})=>resolveTeamKit(n,fallback);
        const A = kitForField(CRK.teams.A.name, {format,fallback:CRK.teams.A.col});
        const B = kitForField(CRK.teams.B.name, {format,fallback:CRK.teams.B.col});
        Promise.resolve().then(() => CRK.realPlayers({base:'/vendor/', women, format, requireHuman: true, more: false,
          kitA: A.primary, kitB: B.primary, pantsA: A.pants, pantsB: B.pants, accentA: A.accent, accentB: B.accent
        })).then(ok => complete(ok === true && CRK.humanRosterReady?.())).catch(() => complete(false));
        return;
      }
      if (!embed.real && CRK.realPlayers) {
        embed.real = 1; embed.format = format; embed.women = women;
        embed.pendingPlayers = CRK.realPlayers({ base: '/vendor/', women, format }).catch(e => console.warn('SH athletes not available', e)).then(() => {
          embed.pendingPlayers = null;
          if (embed.format !== format || embed.women !== women) return CRK.setMatchFormat(embed.format, embed.women).catch(e => console.warn('SH player format update failed', e));
        });
      } else if (embed.real && (embed.format !== format || embed.women !== women)) {
        embed.format = format; embed.women = women;
        const applyFormat = () => CRK.setMatchFormat(format, women).catch(e => console.warn('SH player format update failed', e));
        embed.pendingPlayers = embed.pendingPlayers ? embed.pendingPlayers.then(applyFormat) : applyFormat();
      }
    } else if (d.shb3d === 'ball' && (!requireHuman || readyView) && K[String(d.k)]) {
      const id=typeof d.eventId==='string'?d.eventId.slice(0,200):null;
      if(requireHuman&&!id)return;
      queue.push({k:String(d.k),id}); if (queue.length > 2) queue.splice(0, queue.length - 2);
    }
    else if (d.shb3d === 'players' && CRK.setActivePlayers) {
      const p = d.activePlayers && typeof d.activePlayers === 'object' ? d.activePlayers : {};
      const clean = v => typeof v === 'string' ? v.trim().slice(0, 80) : '';
      const roster = {};
      for (const k of ['batter', 'nonStriker', 'bowler', 'keeper', 'umpire', 'umpire2']) if (typeof p[k] === 'string') roster[k] = clean(p[k]);
      if (Array.isArray(p.fielders)) roster.fielders = p.fielders.slice(0, 10).map(clean);
      if (Array.isArray(p.umpires)) roster.umpires = p.umpires.slice(0, 2).map(clean);
      CRK.setActivePlayers(roster);
    }
    else if (d.shb3d === 'face' && CRK.faceNew) CRK.faceNew(String(d.name || '').slice(0, 80));   // a player's face was just saved: show it now
    else if (d.shb3d === 'sky' && CRK.setMood) CRK.setMood(String(d.sky));
    else if (d.shb3d === 'venue' && CRK.setVenue) CRK.setVenue(String(d.name || '').slice(0, 40));
    else if (d.shb3d === 'look' && CRK.setLook && /^(bat|ns|bowl)$/.test(d.who)) CRK.setLook(d.who, /^#[0-9a-f]{6}$/i.test(d.skin) ? d.skin : null, /^#[0-9a-f]{6}$/i.test(d.hair) ? d.hair : null, String(d.name || '').slice(0, 60), d.meta && typeof d.meta === 'object' ? Object.fromEntries(['country', 'team', 'role', 'style', 'born'].map(k => [k, String(d.meta[k] || '').slice(0, 60)])) : null);
    else if (d.shb3d === 'end' && CRK.matchEnd) CRK.matchEnd();
    else if (d.shb3d === 'entry' && CRK.entry) CRK.entry();
    else if (d.shb3d === 'bowlType' && CRK.setBowlType) CRK.setBowlType(!!d.spin);
    else if (d.shb3d === 'mute') { try { CRK.audio.set(false); CRK.setVoice(false); } catch (_) {} }
  });
  window.SHB = { queue, embed: true };
  try { window.parent.postMessage({ shb3d: 'ready' }, requireHuman ? location.origin : '*'); } catch (e) {}
}
