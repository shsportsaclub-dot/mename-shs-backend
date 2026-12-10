// Scoring Heroes — shared match state store (controller side) + feed mapping (used by every view).
import { SPORTS, SPORT_IDS } from './sports.js';

export const PALETTE = ['#1d4ed8', '#dc2626', '#059669', '#eab308', '#7c3aed', '#0891b2', '#ea580c', '#111827', '#db2777', '#16a34a'];

export function defaultState(room) {
  const games = {}; for (const id of SPORT_IDS) games[id] = SPORTS[id].init();
  return {
    v: 2, room, seq: 0, sport: 'cricket', title: 'SH SPORTS CLUB • LIVE', format: 't20', players: 'men', delay: 0, note: '',
    teams: { A: { name: 'TEAM A', short: 'TMA', col: '#1d4ed8', logo: '' }, B: { name: 'TEAM B', short: 'TMB', col: '#dc2626', logo: '' } },
    show: { title: true, stats: true, poll: true, ticker: true },
    poll: { q: 'Who wins this match?', o: [{ t: '', v: 0 }, { t: '', v: 0 }, { t: 'Tie / Draw', v: 0 }] },
    games, ev: null,
  };
}

const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
// team logo: an https:// image (provider logo) or a small data: image; anything else is dropped
export const okLogo = u => (typeof u === 'string' && (/^https:\/\/[^\s"'<>]{4,400}$/.test(u) || /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]{10,400000}$/.test(u)) ? u : '');
const num = v => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : null);
const matchFormat = (v, title='') => { const x=String(v||'').toLowerCase(); if(['test','odi','t20'].includes(x)) return x; const t=String(title).toLowerCase(); return /\btest\b/.test(t)?'test':/\b(odi|one[- ]day)\b/.test(t)?'odi':'t20'; };

// Sanitize a state received from elsewhere (relay / BroadcastChannel / storage): keep only known shapes.
export function cleanState(s, room) {
  const d = defaultState(room);
  if (!s || typeof s !== 'object') return d;
  const out = { ...d, seq: num(s.seq) ?? 0, sport: SPORTS[s.sport] ? s.sport : 'cricket', title: str(s.title, 70) ?? '', note: str(s.note, 200) ?? '', format: matchFormat(s.format || s.matchFormat, s.title), players: s.players === 'women' || s.gender === 'women' || s.women === true ? 'women' : 'men', delay: Math.min(30, num(s.delay) ?? 0) };
  for (const k of ['A', 'B']) { const t = s.teams && s.teams[k]; if (t) out.teams[k] = { name: str(t.name, 24) ?? d.teams[k].name, short: str(t.short, 4) ?? (str(t.name, 3) || '').toUpperCase(), col: /^#[0-9a-f]{6}$/i.test(t.col) ? t.col : d.teams[k].col, logo: okLogo(t.logo) }; }
  if (s.show) for (const k in d.show) out.show[k] = s.show[k] !== false;
  if (s.poll && Array.isArray(s.poll.o)) out.poll = { q: str(s.poll.q, 80) ?? '', o: s.poll.o.slice(0, 4).map(o => ({ t: str(o && o.t, 24) ?? '', v: num(o && o.v) ?? 0 })) };
  if (s.games) for (const id of SPORT_IDS) if (s.games[id] && typeof s.games[id] === 'object') out.games[id] = { ...SPORTS[id].init(), ...s.games[id] };
  if (s.ev && typeof s.ev === 'object') out.ev = { id: String(s.ev.id).slice(0, 40), k: String(s.ev.k || '').slice(0, 12), t: str(s.ev.t, 80) ?? '', side: s.ev.side === 'A' || s.ev.side === 'B' ? s.ev.side : null, col: /^#[0-9a-f]{6}$/i.test(s.ev.col) ? s.ev.col : null, quiet: !!s.ev.quiet };
  return out;
}

// Apply a live-feed payload (window.pushLiveCricketUpdate format and the generic multi-sport extension).
// Mutates and returns the state. `fid` gives the event a stable id so every screen flashes it once.
export function applyFeed(st, p, fid) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return st;
  if (typeof p.sport === 'string' && SPORTS[p.sport]) st.sport = p.sport;
  const t = str(p.matchTitle, 70); if (t) st.title = t;
  if (p.format !== undefined || p.matchFormat !== undefined || t) st.format = matchFormat(p.format || p.matchFormat, t || st.title);
  if (p.players !== undefined || p.gender !== undefined || p.women !== undefined) st.players = p.players === 'women' || p.gender === 'women' || p.women === true ? 'women' : 'men';
  for (const k of ['A', 'B']) { const n = str(p['team' + k], 24); if (n) { st.teams[k].name = n; st.teams[k].short = n.slice(0, 3).toUpperCase(); }
    if (/^#[0-9a-f]{6}$/i.test(p['team' + k + 'Color'] || '')) st.teams[k].col = p['team' + k + 'Color'];
    const lg = p['team' + k + 'Logo']; if (lg !== undefined) st.teams[k].logo = okLogo(lg); }
  const d = num(p.delay); if (d !== null) st.delay = Math.min(30, d);
  const note = str(p.commentary, 200) || str(p.lastBall, 200) || str(p.note, 200); if (note) st.note = note;
  if (p.poll && typeof p.poll === 'object') {
    const q = str(p.poll.q || p.poll.question, 80); if (q) st.poll.q = q;
    const opts = Array.isArray(p.poll.options) ? p.poll.options : Array.isArray(p.poll.o) ? p.poll.o : null;
    if (opts) st.poll.o = opts.slice(0, 4).map(o => ({ t: str(o && (o.t || o.label), 24) ?? '', v: num(o && (o.v ?? o.votes)) ?? 0 }));
  }
  const ev = SPORTS[st.sport].feed(st.games[st.sport], p);
  if (ev) { st.ev = { ...ev, id: String(fid || 'f' + Date.now()) }; }
  return st;
}

// Controller-side store with undo, persistence and subscribers.
export function createStore(room) {
  const KEY = 'shb-state-' + room;
  let st;
  try { st = cleanState(JSON.parse(localStorage.getItem(KEY)), room); } catch (e) { st = defaultState(room); }
  st.room = room;
  const undo = [], subs = new Set();
  const commit = () => { st.seq++; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} subs.forEach(f => f(st)); };
  let evn = 0; const eid = () => `${room}-${Date.now().toString(36)}-${(evn++).toString(36)}`;
  return {
    get: () => st,
    sub(f) { subs.add(f); return () => subs.delete(f); },
    action(id, side) {
      const sp = SPORTS[st.sport], g = st.games[st.sport];
      const before = JSON.stringify({ sport: st.sport, g, ev: st.ev });
      const ev = sp.act(g, id, side, Date.now());
      if (!ev) return null;   // rule engine refused (e.g. bonus with < 6 defenders, match over)
      undo.push(before); if (undo.length > 60) undo.shift();
      st.ev = { ...ev, id: eid() };
      commit(); return ev;
    },
    undo() { const u = undo.pop(); if (!u) return false; const b = JSON.parse(u); st.games[b.sport] = b.g; st.ev = b.ev; if (st.ev) st.ev = { ...st.ev, id: st.ev.id + '~', quiet: true }; commit(); return true; },
    canUndo: () => undo.length > 0,
    resetSport() { undo.push(JSON.stringify({ sport: st.sport, g: st.games[st.sport], ev: st.ev })); st.games[st.sport] = SPORTS[st.sport].init(); st.ev = { id: eid(), k: 'info', t: 'SCORES RESET', quiet: true }; commit(); },
    set(fn) { fn(st); commit(); },
    feed(p, fid) { applyFeed(st, p, fid || eid()); commit(); },
    replace(s) { st = cleanState(s, room); commit(); },
  };
}
