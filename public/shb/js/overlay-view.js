// Scoring Heroes — broadcast overlay renderer with the 0–30 s stream-delay buffer.
// createOverlay(root) -> { push(state), shown(), pending() }
import { SPORTS } from './sports.js';

const FLASH_COL = { four: '#2563eb', six: '#9333ea', wicket: '#dc2626', goal: '#16a34a', card: '#ca8a04', big: '#db2777', point: '#0f766e', run: '#0f766e', extra: '#a16207', dot: '#334155', inn: '#0f172a', info: '#334155' };

export function createOverlay(root, opts = {}) {
  root.classList.add('ov-root');
  root.innerHTML = `<div class="ov-stage" style="visibility:hidden">
    <div class="ov-title"><i></i><b data-k="title"></b></div>
    <div class="ov-stat"><div class="pg" data-k="pg"></div><div class="k" data-k="sk"></div><div class="v" data-k="sv"></div><div class="s" data-k="ss"></div></div>
    <div class="ov-poll"><div class="k"><span>Live poll</span><span data-k="pv"></span></div><div class="q" data-k="pq"></div><div data-k="po"></div></div>
    <div class="ov-bar">
      <div class="ov-main">
        <div class="ov-team a"><div class="sw"></div><img class="lg ov-hide" data-k="al" alt=""><div class="nm" data-k="an"></div><div class="st" data-k="as"></div><div class="sc" data-k="asc"></div></div>
        <div class="ov-mid"><div class="c" data-k="c"></div><div class="u" data-k="u"></div></div>
        <div class="ov-team b"><div class="sw"></div><img class="lg ov-hide" data-k="bl" alt=""><div class="nm" data-k="bn"></div><div class="st" data-k="bs"></div><div class="sc" data-k="bsc"></div></div>
        <div class="ov-flash" data-k="fx"></div>
      </div>
      <div class="ov-sub"><div class="ov-chips" data-k="chips"></div><div class="ov-tick" data-k="tick"><span></span></div></div>
    </div></div>`;
  const stage = root.firstElementChild;
  const $ = k => stage.querySelector(`[data-k="${k}"]`);
  const set = (k, v) => { const el = $(k); v = v == null ? '' : String(v); if (el.textContent !== v) el.textContent = v; };
  const fit = () => { const w = root.clientWidth || 1920; stage.style.transform = `scale(${w / 1920})`; };
  new ResizeObserver(fit).observe(root); fit();

  const buf = [];          // { at: receipt time, s: state }
  let cur = null, lastEv = null, skin = '', statI = 0, statT = 0, tickTxt = '';

  function push(s) {
    if (!s) return;
    if (cur === null && lastEv === null) lastEv = s.ev ? s.ev.id : '';   // never replay an old event on first load
    buf.push({ at: performance.now(), s });
    if (buf.length > 400) buf.splice(0, buf.length - 400);
  }
  function pick(now) {
    if (!buf.length) return cur;
    const d = ((buf[buf.length - 1].s.delay || 0) + (opts.extra || 0)) * 1000;
    let k = -1; for (let i = buf.length - 1; i >= 0; i--) if (buf[i].at <= now - d) { k = i; break; }
    if (k < 0) return cur;
    const s = buf[k].s; buf.splice(0, k);    // keep the shown one at index 0
    return s;
  }

  function flash(ev) {
    const fx = $('fx');
    fx.textContent = ev.t || '';
    fx.style.setProperty('--fc', ev.col || FLASH_COL[ev.k] || '#334155');
    stage.style.setProperty('--fc', ev.col || FLASH_COL[ev.k] || '#334155');
    fx.classList.remove('go'); void fx.offsetWidth; fx.classList.add('go');
  }

  function render(s, wall) {
    const sp = SPORTS[s.sport] || SPORTS.cricket, g = s.games[s.sport];
    // the clock is read at (now − delay) so it matches the delayed video
    const v = sp.view(g, s.teams, wall - (s.delay || 0) * 1000);
    if (skin !== s.sport) { const fx = $('fx'); fx.classList.remove('go'); fx.textContent = ''; stage.className = 'ov-stage sk-' + s.sport; skin = s.sport; }
    $('title').parentElement.classList.toggle('ov-hide', !s.show.title || !s.title); set('title', s.title);
    stage.style.setProperty('--ca', s.teams.A.col); stage.style.setProperty('--cb', s.teams.B.col);
    for (const [k, t] of [['al', s.teams.A], ['bl', s.teams.B]]) { const im = $(k), u = t.logo || ''; if (im.dataset.u !== u) { im.dataset.u = u; im.classList.toggle('ov-hide', !u); if (u) { im.onerror = () => im.classList.add('ov-hide'); im.src = u; } else im.removeAttribute('src'); } }
    // in cricket the batting side shows on the left
    if (s.sport === 'cricket') { const bt = g.bat === 'B'; const L = bt ? s.teams.B : s.teams.A, R = bt ? s.teams.A : s.teams.B; for (const [k, t] of [['al', L], ['bl', R]]) { const im = $(k), u = t.logo || ''; if (im.dataset.u !== u) { im.dataset.u = u; im.classList.toggle('ov-hide', !u); if (u) im.src = u; else im.removeAttribute('src'); } } stage.style.setProperty('--ca', L.col); stage.style.setProperty('--cb', R.col); }
    set('an', v.a.name); set('asc', v.a.score); set('bn', v.b.name); set('bsc', v.b.score);
    $('as').classList.toggle('ov-hide', v.a.sets == null); $('bs').classList.toggle('ov-hide', v.b.sets == null);
    set('as', v.a.sets ?? ''); set('bs', v.b.sets ?? '');
    set('c', v.center); set('u', v.sub);
    const chipKey = JSON.stringify(v.chips);
    const ch = $('chips'); if (ch.dataset.v !== chipKey) { ch.dataset.v = chipKey; ch.replaceChildren(...v.chips.map(c => { const d = document.createElement('div'); d.className = 'ov-chip ' + (c.hot || ''); d.textContent = c.t; return d; })); }
    // ticker: custom note, else a sport summary built from the stat cards
    const cards = sp.stats(g, s.teams, wall);
    const auto = cards.map(c => `${c.t}: ${c.v}`).join('   •   ');
    const t = s.note || auto;
    const tk = $('tick'); tk.classList.toggle('ov-hide', !s.show.ticker);
    if (t !== tickTxt) { tickTxt = t; tk.firstElementChild.textContent = t; tk.classList.toggle('static', t.length < 60); }
    // rotating stat card every 5 s
    const sc = stage.querySelector('.ov-stat'); sc.classList.toggle('ov-hide', !s.show.stats);
    if (wall - statT > 5000) { statT = wall; statI++; sc.classList.add('swap'); setTimeout(() => sc.classList.remove('swap'), 350); }
    const c = cards[statI % cards.length]; set('sk', c.t); set('sv', c.v); set('ss', c.s); set('pg', `${statI % cards.length + 1}/${cards.length}`);
    // poll
    const pl = stage.querySelector('.ov-poll'); const opts = (s.poll.o || []).map((o, i) => ({ v: o.v, t: o.t || (i < 2 ? s.teams[i ? 'B' : 'A'].name : '') })).filter(o => o.t);
    pl.classList.toggle('ov-hide', !s.show.poll || !opts.length);
    const tot = opts.reduce((a, o) => a + o.v, 0); set('pq', s.poll.q); set('pv', `${tot} vote${tot === 1 ? '' : 's'}`);
    const pk = JSON.stringify([opts, s.teams.A.col, s.teams.B.col]); const po = $('po');
    if (po.dataset.v !== pk) { po.dataset.v = pk; const cols = [s.teams.A.col, s.teams.B.col, '#a3a3a3', '#eab308'];
      po.replaceChildren(...opts.map((o, i) => { const pct = tot ? Math.round(o.v / tot * 100) : 0; const d = document.createElement('div'); d.className = 'o';
        d.innerHTML = '<div class="l"><span></span><b></b></div><div class="tr"><div class="fl"></div></div>'; d.querySelector('span').textContent = o.t; d.querySelector('b').textContent = pct + '%';
        const f = d.querySelector('.fl'); f.style.background = cols[i]; f.style.width = pct + '%'; return d; })); }
    // event flash, once per event id
    const ev = s.ev; if (ev && ev.id !== lastEv) { lastEv = ev.id; if (!ev.quiet) flash(ev); }
  }

  function loop() {
    const s = pick(performance.now());
    if (s) { cur = s; render(s, Date.now()); stage.style.visibility = ''; }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  return { push, shown: () => cur, pending: () => Math.max(0, buf.length - 1) };
}
