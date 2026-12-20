// Motion library: player actions made from phone videos in the Motion Studio (public/motion-studio.html).
// Each action keeps the body landmarks of every frame (millimetres, three.js axes); every 3D page solves them for its own skeleton.
// Small index in db.motions (shipped with /api/motions); the frames live in their own file and, with a database, in kv 'motion:<id>'.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const SPORTS = ['cricket', 'football', 'volleyball', 'badminton', 'kabaddi', 'tennis', 'basketball', 'hockey', 'table-tennis', 'athletics', 'kho-kho', 'other'];
// what an action is for; "bowl-*" keys match the 3D match's bowler families (fast, fastmed, medium, off, leg)
export const KINDS = ['bowl-fast', 'bowl-fastmed', 'bowl-medium', 'bowl-off', 'bowl-leg', 'bat-stance', 'bat-shot', 'field-throw', 'field-pickup', 'field-catch', 'field-dive', 'keep', 'celebrate', 'run', 'serve', 'kick', 'shot', 'other'];
const MAX_FRAMES = 1200, NPT = 99;

export function createMotionLibrary({ db, save, neon, neonOk, dataFile }) {
  const dir = path.join(path.dirname(dataFile || './data.json'), 'motions');
  const mem = new Map();
  const idx = () => (db().motions ||= {});
  const fileOf = id => path.join(dir, id + '.json');

  function clean(b) {
    const s = x => String(x ?? '').replace(/[<>\u0000-\u001f]/g, '').trim();
    const name = s(b.name).slice(0, 60), sport = SPORTS.includes(b.sport) ? b.sport : 'other', kind = KINDS.includes(b.kind) ? b.kind : 'other';
    const fps = Number(b.fps); if (!name) return { error: 'Give the action a name' };
    if (!(fps >= 10 && fps <= 120)) return { error: 'Bad frame rate' };
    const fr = b.frames; if (!Array.isArray(fr) || fr.length < 8 || fr.length > MAX_FRAMES) return { error: 'The action must be 8 to ' + MAX_FRAMES + ' frames long' };
    for (const r of fr) if (!Array.isArray(r) || r.length !== NPT || !r.every(v => Number.isInteger(v) && Math.abs(v) <= 4000)) return { error: 'Bad body points' };
    let root = null; if (Array.isArray(b.root) && b.root.length === fr.length && b.root.every(r => Array.isArray(r) && r.length === 2 && r.every(v => Number.isFinite(v) && Math.abs(v) < 200))) root = b.root.map(r => r.map(v => Math.round(v * 1000) / 1000));
    const n = fr.length, fi = v => { const k = Math.round(Number(v)); return Number.isFinite(k) && k >= 0 && k < n ? k : null; };
    const arm = b.arm === 'left' ? 'left' : 'right';
    const meta = { key: fi(b.key), start: fi(b.start), end: fi(b.end), elbowExt: Number.isFinite(+b.elbowExt) ? Math.max(0, Math.min(90, +b.elbowExt)) : null, yaw: Number.isFinite(+b.yaw) && Math.abs(+b.yaw) < 7 ? +(+b.yaw).toFixed(4) : null };
    return { rec: { name, sport, kind, arm, player: s(b.player).slice(0, 60), game: b.game !== false, fps, n, ...meta }, frames: fr, root };
  }

  async function saveOne(b, by) {
    const c = clean(b); if (c.error) return c;
    const id = (c.rec.sport.slice(0, 3) + '-' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'));
    const full = { id, ...c.rec, frames: c.frames, root: c.root, t: Date.now() };
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(fileOf(id), JSON.stringify(full)); } catch {}
    if (neonOk()) { try { await neon('insert into kv(k,v) values($1,$2) on conflict(k) do update set v=excluded.v', ['motion:' + id, JSON.stringify(full)]); } catch (e) { console.error('motion save failed', e.message); } }
    mem.set(id, full); idx()[id] = { id, ...c.rec, t: full.t, by: String(by || '').slice(-4) }; save();
    return { ok: true, id, motion: idx()[id] };
  }

  async function getOne(id) {
    if (!/^[a-z-]{3,14}-[0-9a-z]{6,16}$/.test(String(id || '')) || !idx()[id]) return null;
    let row = mem.get(id) || null; if (!row) try { row = JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); } catch {}
    if (!row && neonOk()) { try { const r = await neon('select v from kv where k=$1', ['motion:' + id]); if (r.rows?.[0]) row = JSON.parse(r.rows[0].v); } catch {} }
    if (row) { mem.set(id, row); if (mem.size > 40) mem.delete(mem.keys().next().value); }
    if (!row) return null; const ix = idx()[id];   // name, player and "use in matches" can be changed later in the index
    return { ...row, name: ix.name ?? row.name, player: ix.player ?? row.player, game: ix.game ?? row.game };
  }

  async function remove(id) {
    if (!idx()[id]) return false; delete idx()[id]; mem.delete(id); save();
    try { fs.unlinkSync(fileOf(id)); } catch {}
    if (neonOk()) { try { await neon('delete from kv where k=$1', ['motion:' + id]); } catch {} }
    return true;
  }

  function list(q = {}) {
    return Object.values(idx()).filter(m => (!q.sport || m.sport === q.sport) && (!q.kind || m.kind === q.kind || (q.kind === 'bowl' && m.kind.startsWith('bowl-'))) && (q.game == null || !!m.game === (q.game === '1' || q.game === true)))
      .sort((a, b) => b.t - a.t);
  }
  return { saveOne, getOne, remove, list };
}
