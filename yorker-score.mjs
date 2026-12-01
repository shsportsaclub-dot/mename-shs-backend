// Server-side reader for the Cricket Score API (score + commentary only; the key stays in YORKER_API_KEY).
const TTL = () => Number(process.env.YORKER_CACHE_SECONDS || 20) * 1000;
const base = () => (process.env.YORKER_BASE_URL || 'https://yorker99.com/feed-api/v1').replace(/\/+$/, '');
const caches = { score: new Map(), commentary: new Map() };
const inflight = new Map();

export function shapeScore(raw) {
  const d = raw?.data || {}, n = d.now || {}, pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o?.[k] ?? null]));
  return {
    match_id: d.match_id, state: d.state, status: d.status, pause: d.pause, toss: d.toss, format: d.format,
    teams: (d.teams || []).map(t => ({ name: t.name, short: t.short, batting: !!t.batting, winner: !!t.winner, innings: (t.innings || []).map(i => ({ number: i.number, score: i.score, overs: i.overs, all_out: !!i.all_out })) })),
    now: pick(n, ['team', 'innings', 'runs', 'wickets', 'overs', 'run_rate', 'target', 'need', 'balls_left', 'required_rate']),
    batters: (d.batters || []).map(b => pick(b, ['name', 'runs', 'balls', 'striker'])),
    bowler: pick(d.bowler, ['name', 'overs', 'maidens', 'runs', 'wickets']),
    this_over: d.this_over || [], last_overs: (d.last_overs || []).map(o => pick(o, ['over', 'runs', 'balls'])),
    last_ball: d.last_ball || null, updated_at: d.updated_at, source: 'Cricket Score API (test key)'
  };
}
export function shapeCommentary(raw) {
  const d = raw?.data || {};
  const lines = (d.commentary || []).slice(0, 25).map(l => {
    const x = Object.fromEntries(['id', 'type', 'innings', 'over', 'text', 'score', 'value', 'runs', 'four', 'six', 'wicket', 'bowler', 'batter', 'team'].map(k => [k, l[k] ?? null]));
    if (l.dismissal) x.dismissal = Object.fromEntries(['batter', 'how', 'bowler', 'fielder', 'runs', 'balls'].map(k => [k, l.dismissal[k] ?? null]));
    if (l.type === 'over') x.bowler_figures = l.bowler_figures || null;
    return x;
  });
  return { match_id: d.match_id, updated_at: d.updated_at, total: d.total, lines, source: 'Cricket Score API (test key)' };
}
// Returns [httpStatus, body]. Only numeric ids from YORKER_MATCH_IDS are served, answers are cached, so the hit quota lasts.
export async function yorker(kind, id, fetchImpl = fetch) {
  id = String(id || '');
  if (!/^[0-9]{1,20}$/.test(id)) return [400, { ok: false, error: 'BAD_MATCH_ID' }];
  const allowed = new Set(String(process.env.YORKER_MATCH_IDS || '36377690').split(',').map(s => s.trim()).filter(Boolean));
  if (!allowed.has(id)) return [403, { ok: false, error: 'MATCH_NOT_ENABLED', message: 'This match is not enabled on this server.' }];
  const key = String(process.env.YORKER_API_KEY || '').replace(/[\s"']+/g, '');
  if (!key) return [503, { ok: false, error: 'NOT_CONFIGURED', message: 'Live score feed key is not set on the server.' }];
  const cache = caches[kind], hit = cache.get(id), ttl = kind === 'commentary' ? TTL() * 1.5 : TTL();
  if (hit && Date.now() - hit.t < ttl) return [hit.s, hit.b];
  const k = kind + id;
  if (inflight.has(k)) return inflight.get(k);
  const p = (async () => {
    let s = 503, b = { ok: false, error: 'FEED_UNAVAILABLE' };
    try {
      const r = await fetchImpl(`${base()}/matches/${id}/${kind}${kind === 'commentary' ? '?limit=25' : ''}`, { headers: { 'X-API-Key': key, Accept: 'application/json', 'User-Agent': 'SH-Scoring-Heroes/1.0' }, signal: AbortSignal.timeout(10000) });
      const raw = await r.json().catch(() => ({}));
      s = r.status; b = r.ok ? (kind === 'score' ? shapeScore(raw) : shapeCommentary(raw)) : { ok: false, error: raw.error || 'UPSTREAM_ERROR', message: raw.message || null };
      if (r.ok && kind === 'score') b.quota = raw.quota || null;
    } catch {}
    cache.set(id, { t: Date.now(), s, b });
    return [s, b];
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}
