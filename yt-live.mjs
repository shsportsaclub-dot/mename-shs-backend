// YouTube channel connection for the automatic match streams.
// The channel owner presses "Allow" once (Google OAuth); the refresh token is kept in the server database.
// The streamer (tools/yt-autolive) asks this server for a short-lived access token and creates
// one YouTube live per match per language through the YouTube Data API.
//   GET /yt/connect?k=SECRET   -> Google consent screen (SECRET = YT_STREAMER_SECRET)
//   GET /yt/callback           -> stores the refresh token, shows the connected channel
//   GET /api/yt/token?k=SECRET -> { ok, access_token, expires_in, channel } for the streamer
// Env: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_STREAMER_SECRET, PUBLIC_URL (optional, default the Render URL)
import crypto from 'node:crypto';

const SCOPE = 'https://www.googleapis.com/auth/youtube';
const eq = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };
const page = (title, body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:system-ui;background:#0a1f5c;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0"><div style="max-width:520px;padding:28px;text-align:center"><h2>${title}</h2><p style="line-height:1.6">${body}</p></div>`;

export function createYtLive({ env = process.env, db, save, fetchImpl = fetch }) {
  const ID = String(env.YT_CLIENT_ID || '').trim(), SEC = String(env.YT_CLIENT_SECRET || '').trim(), KEY = String(env.YT_STREAMER_SECRET || '').trim();
  const BASE = String(env.PUBLIC_URL || 'https://scoring-heroes-api.onrender.com').replace(/\/+$/, '');
  const REDIRECT = BASE + '/yt/callback';
  const states = new Map();
  let cached = null;
  const ready = () => !!(ID && SEC && KEY);

  async function token() {
    const yt = db().ytLive;
    if (!yt || !yt.refresh) return null;
    if (cached && cached.exp > Date.now() + 60e3) return cached;
    const r = await fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: ID, client_secret: SEC, refresh_token: yt.refresh, grant_type: 'refresh_token' }), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) { if (j.error === 'invalid_grant') { db().ytLive = { ...yt, refresh: '', broken: new Date().toISOString() }; save(); } return null; }
    cached = { access_token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
    return cached;
  }

  return {
    // plain-page routes (HTML), answered before the JSON API
    async page(path, q, res) {
      if (path === '/yt/connect') {
        if (!ready()) return send(res, 503, page('Not set up yet', 'The YouTube connection is not configured on the server.'));
        if (!eq(q.get('k'), KEY)) return send(res, 403, page('Link not valid', 'Please use the connect link from Scoring Heroes.'));
        const st = crypto.randomBytes(16).toString('hex'); states.set(st, Date.now());
        const u = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: ID, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: st });
        res.writeHead(302, { location: u, 'cache-control': 'no-store' }); return res.end();
      }
      if (path === '/yt/callback') {
        const st = q.get('state'), t = states.get(st); states.delete(st);
        if (!t || Date.now() - t > 15 * 60e3) return send(res, 400, page('Please try again', 'This approval expired. Open the connect link again.'));
        if (q.get('error')) return send(res, 400, page('Not connected', 'Permission was not given, so nothing changed.'));
        const r = await fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code: q.get('code') || '', client_id: ID, client_secret: SEC, redirect_uri: REDIRECT, grant_type: 'authorization_code' }), signal: AbortSignal.timeout(15000) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.refresh_token) return send(res, 400, page('Not connected', 'Google did not return a long-term permission. Open the connect link again.'));
        let channel = '';
        try { const c = await fetchImpl('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { authorization: 'Bearer ' + j.access_token } }); const cj = await c.json(); channel = cj.items?.[0]?.snippet?.title || ''; } catch {}
        db().ytLive = { refresh: j.refresh_token, channel, connectedAt: new Date().toISOString() }; save(); cached = null;
        return send(res, 200, page('YouTube connected', `${channel ? 'Channel: <b>' + channel.replace(/[<>&]/g, '') + '</b><br>' : ''}Scoring Heroes will now start a live on this channel for every live match, by itself. You can close this page.`));
      }
      return false;
    },
    async api(q) {
      if (!ready()) return [503, { ok: false, error: 'not configured' }];
      if (!eq(q.get('k'), KEY)) return [403, { ok: false, error: 'forbidden' }];
      const t = await token().catch(() => null), yt = db().ytLive || {};
      if (!t) return [409, { ok: false, error: yt.broken ? 'reconnect' : 'not connected', connect: BASE + '/yt/connect?k=…' }];
      return [200, { ok: true, access_token: t.access_token, expires_in: Math.round((t.exp - Date.now()) / 1000), channel: yt.channel || '' }];
    },
    async accessToken() { const t = await token().catch(() => null); return t && t.access_token; },
    status() { const yt = db().ytLive || {}; return { configured: ready(), connected: !!yt.refresh, channel: yt.channel || '', broken: !!yt.broken }; }
  };
}
function send(res, code, html) { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(html); return true; }
