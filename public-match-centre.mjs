import { readFile } from 'node:fs/promises';

const prefix = '/sh-match-centre/';
const root = new URL('./public/sh-match-centre/', import.meta.url);
const entry = 'sh-apk-live-view.html';
const aliases = new Set(['/sh-apk-live-view', '/sh-apk-live-view.html', '/sh-match-centre']);
const modules = new Set([
  'ball-commentary.mjs', 'charts.mjs', 'chase.mjs', 'details.mjs', 'extra-tabs.mjs',
  'match-information.mjs', 'match-officials.mjs', 'mobile-language.mjs', 'mobile-model.mjs',
  'mobile.mjs', 'sh-gender-division.mjs', 'pitch-impact.mjs', 'pitch-archive.mjs', 'pitch-report.mjs', 'preview-locales.mjs', 'player-avatar.mjs', 'player-profile.mjs', 'renderer.mjs',
  'sh-commentary-avatar.mjs', 'sh-sports-registry.mjs', 'sh-board-sports.mjs', 'sports-preview.mjs', 'studio-avatar-ids.mjs', 'wicket-alerts.mjs'
]);
const types = {
  html: 'text/html; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml'
};
const headers = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow, noarchive',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'self'"
};

export async function serveMatchCentre(req, res, pathname) {
  if (!aliases.has(pathname) && !pathname.startsWith(prefix)) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {...headers, allow: 'GET, HEAD'});
    res.end();
    return true;
  }
  if (aliases.has(pathname)) {
    const {search} = new URL(req.url, 'http://local.invalid');
    res.writeHead(302, {...headers, location: prefix + entry + search, 'cache-control': 'no-store'});
    res.end();
    return true;
  }
  const key = pathname.slice(prefix.length) || entry;
  const allowed = key === entry || key === 'sports-preview.html' || key === 'mobile.css' || modules.has(key) ||
    /^api\/player-avatar\/(?:ykp[a-z0-9]{6,32}|sh-placeholder)\.svg$/.test(key);
  if (allowed) {
    try {
      const content = await readFile(new URL(key, root));
      res.writeHead(200, {
        ...headers,
        'content-type': types[key.split('.').at(-1)],
        'cache-control': 'no-cache',
        'content-length': content.length
      });
      res.end(req.method === 'HEAD' ? undefined : content);
      return true;
    } catch { /* missing allowlisted file goes to 404 */ }
  }
  res.writeHead(404, {...headers, 'cache-control': 'no-store'});
  res.end();
  return true;
}
