// Scoring Heroes — stream bridge: keeps controller, OBS overlay and 3D game in sync.
// Transports, used together:
//   1. BroadcastChannel  — tabs of the same browser (works everywhere, even offline)
//   2. Relay WebSocket   — /ws on the Render server (phone <-> OBS PC <-> 3D game, any device)
//   3. External feed     — your own wss:// or https:// JSON score feed, with auto-reconnect
//   4. postMessage       — a parent page or iframe sending pushLiveCricketUpdate payloads
// Every network path reconnects with exponential backoff 1s → 2s → 4s … max 30s.

export function getRoom() {
  const q = new URLSearchParams(location.search).get('room');
  const ok = r => typeof r === 'string' && /^[A-Za-z0-9_-]{3,24}$/.test(r);
  if (ok(q)) { try { localStorage.setItem('shb-room', q); } catch (e) {} return q; }
  try { const s = localStorage.getItem('shb-room'); if (ok(s)) return s; } catch (e) {}
  const r = Array.from(crypto.getRandomValues(new Uint8Array(5)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
  try { localStorage.setItem('shb-room', r); } catch (e) {}
  return r;
}

const BACKOFF_MAX = 30000;

export class Bridge {
  constructor({ room, role, onState, onFeed, onStatus }) {
    Object.assign(this, { room, role, onState: onState || (() => {}), onFeed: onFeed || (() => {}), onStatus: onStatus || (() => {}) });
    this.status = { relay: 'off', peers: 0, feed: 'off', feedMsg: '', relayMsg: '', lastMsgAt: 0 };
    this.relay = { url: '', ws: null, backoff: 1000, timer: null, watchdog: null };
    this.ext = { url: '', ws: null, poll: null, timer: null, backoff: 1000, active: false, lastBody: '' };
    this.seen = new Set();
  }
  _st(patch) { Object.assign(this.status, patch); this.onStatus(this.status); }
  _feedOnce(p, id) { if (id) { if (this.seen.has(id)) return; this.seen.add(id); if (this.seen.size > 300) this.seen = new Set([...this.seen].slice(-150)); } this.onFeed(p, id); }

  async start() {
    try {
      this.bc = new BroadcastChannel('shb-' + this.room);
      this.bc.onmessage = e => this._in(e.data, 'bc');
    } catch (e) { this.bc = null; }
    addEventListener('message', e => {
      if (e.source === window && e.data && e.data.__shb) return;
      let d = e.data; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { return; } }
      if (d && typeof d === 'object' && !Array.isArray(d) && ('runs' in d || 'eventKey' in d || 'commentary' in d || 'scoreA' in d || 'sport' in d || 'matchTitle' in d)) this._feedOnce(d, d.seq ? 'pm-' + d.seq : null);
    });
    // Find the relay: ?relay=https://your-app.onrender.com, or the server this page came from.
    const q = new URLSearchParams(location.search).get('relay');
    let base = q && /^https?:\/\//.test(q) ? q.replace(/\/+$/, '') : '';
    if (!base && /^https?:$/.test(location.protocol)) {
      try { const r = await fetch('health', { cache: 'no-store' }); const j = r.ok ? await r.json() : null; if (j && j.app === 'sh-relay') base = new URL('.', location.href).href.replace(/\/+$/, ''); } catch (e) {}
    }
    if (base) { this.relay.url = base.replace(/^http/, 'ws') + '/ws?room=' + encodeURIComponent(this.room) + '&role=' + this.role; this._relayConnect(); }
    else this._st({ relay: 'off', relayMsg: 'Same-browser sync only (no relay server here)' });
  }

  _in(m, via) {
    if (!m || typeof m !== 'object') return;
    this.status.lastMsgAt = Date.now();
    if (m.t === 'state' && m.s) this.onState(m.s, via);
    else if (m.t === 'feed' && m.p) this._feedOnce(m.p, m.id);
    else if (m.t === 'hello') { if (m.state) this.onState(m.state, 'hello'); this._st({ peers: m.peers || 0 }); }
    else if (m.t === 'peers') this._st({ peers: m.n || 0 });
  }

  _out(m) {
    if (this.bc) try { this.bc.postMessage(m); } catch (e) {}
    const ws = this.relay.ws; if (ws && ws.readyState === 1) try { ws.send(JSON.stringify(m)); } catch (e) {}
  }
  sendState(s) { this._out({ t: 'state', s }); }
  sendFeed(p, id) { id = id || this.role + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); this.seen.add(id); this._out({ t: 'feed', p, id }); return id; }

  // ----- relay websocket with backoff + watchdog -----
  _relayConnect() {
    clearTimeout(this.relay.timer);
    this._st({ relay: 'connecting', relayMsg: 'Connecting to relay…' });
    let ws; try { ws = new WebSocket(this.relay.url); } catch (e) { return this._relayRetry('could not open'); }
    this.relay.ws = ws;
    ws.onopen = () => { this.relay.backoff = 1000; this.status.lastMsgAt = Date.now(); this._st({ relay: 'on', relayMsg: 'Relay connected' }); this._watch(); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } this._in(m, 'relay'); };
    ws.onclose = () => { if (this.relay.ws === ws) this._relayRetry('connection lost'); };
    ws.onerror = () => {};
  }
  _watch() {
    clearInterval(this.relay.watchdog);
    this.relay.watchdog = setInterval(() => {   // server pings every 15 s; 40 s of silence = stalled link
      if (this.status.relay === 'on' && Date.now() - this.status.lastMsgAt > 40000) { try { this.relay.ws.close(); } catch (e) {} this._relayRetry('stalled'); }
    }, 5000);
  }
  _relayRetry(why) {
    const r = this.relay; if (r.ws) { r.ws.onclose = null; try { r.ws.close(); } catch (e) {} r.ws = null; }
    clearInterval(r.watchdog); clearTimeout(r.timer);
    const wait = r.backoff; r.backoff = Math.min(BACKOFF_MAX, r.backoff * 2);
    this._st({ relay: 'retry', relayMsg: `Relay ${why} • retrying in ${Math.round(wait / 1000)} s (last score kept)` });
    r.timer = setTimeout(() => this._relayConnect(), wait);
  }

  // ----- external score feed (your API) -----
  connectFeed(url) {
    this.disconnectFeed(true);
    url = (url || '').trim();
    if (!/^(wss?|https?):\/\//.test(url)) { this._st({ feed: 'off', feedMsg: url ? 'Use a full wss:// or https:// address.' : 'Feed off.' }); return; }
    Object.assign(this.ext, { url, active: true, backoff: 1000 });
    this._extOpen();
  }
  disconnectFeed(silent) {
    const x = this.ext; x.active = false; clearTimeout(x.timer); clearInterval(x.poll); x.poll = null;
    if (x.ws) { x.ws.onclose = null; try { x.ws.close(); } catch (e) {} x.ws = null; }
    if (!silent) this._st({ feed: 'off', feedMsg: 'Feed disconnected.' });
  }
  _extOk(data) {
    const x = this.ext; x.backoff = 1000;
    const arr = Array.isArray(data) ? data : [data];
    for (const p of arr) if (p && typeof p === 'object') { const body = JSON.stringify(p); if (body === x.lastBody) continue; x.lastBody = body; const id = this.sendFeed(p, p.seq ? 'ext-' + p.seq : null); this._feedOnce(p, null); void id; }
    this._st({ feed: 'on', feedMsg: 'Feed live • ' + new Date().toLocaleTimeString() });
  }
  _extOpen() {
    const x = this.ext; if (!x.active) return;
    if (/^wss?:/.test(x.url)) {
      let ws; try { ws = new WebSocket(x.url); } catch (e) { return this._extRetry('could not open'); }
      x.ws = ws;
      ws.onopen = () => { x.backoff = 1000; this._st({ feed: 'on', feedMsg: 'Feed socket connected' }); };
      ws.onmessage = e => { try { this._extOk(JSON.parse(e.data)); } catch (_) {} };
      ws.onclose = () => { if (x.ws === ws) this._extRetry('closed'); };
    } else {
      const once = async () => {
        try { const r = await fetch(x.url, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); this._extOk(await r.json()); }
        catch (e) { clearInterval(x.poll); x.poll = null; this._extRetry(String(e.message || e).slice(0, 60)); }
      };
      once(); x.poll = setInterval(once, 3000);
    }
  }
  _extRetry(why) {
    const x = this.ext; if (!x.active) return;
    if (x.ws) { x.ws.onclose = null; try { x.ws.close(); } catch (e) {} x.ws = null; }
    const wait = x.backoff; x.backoff = Math.min(BACKOFF_MAX, x.backoff * 2);
    this._st({ feed: 'retry', feedMsg: `Feed ${why} • retrying in ${Math.round(wait / 1000)} s (last score kept)` });
    clearTimeout(x.timer); x.timer = setTimeout(() => this._extOpen(), wait);
  }
}
