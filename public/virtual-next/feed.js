import {normalizeVenueContext} from './venue-context.js';

// First delivery snapshot is a baseline, never a replay. Only same-origin
// SH fixture endpoints supply this viewer; provider prose is not parsed.
const idPattern = /^[0-9a-z-]{1,40}$/i;
const MAX_ROWS = 2500;
const clean = (v, n = 140) => typeof v === 'string'
  ? v.replace(/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';
const name = x => clean(typeof x === 'object' && x !== null ? x.name ?? x.fullName : x, 100);
const token = x => clean(typeof x === 'number' && Number.isSafeInteger(x) ? String(x) : x, 100);
const integer = (x, max = 999) => (typeof x === 'number' || (typeof x === 'string' && /^\d+$/.test(x.trim()))) && Number.isInteger(+x) && +x >= 0 && +x <= max ? +x : null;
const overLabel = x => { const s = typeof x === 'number' ? String(x) : token(x); return /^\d{1,3}(?:\.\d{1,2})?$/.test(s) ? s : ''; };
const scoreLabel = x => {
  if (typeof x === 'object' && x !== null) {
    const r = integer(x.r ?? x.runs, 99999), w = integer(x.w ?? x.wickets, 99);
    return r === null || w === null ? '' : r + '/' + w;
  }
  const s = token(x);
  return /^\d{1,5}(?:\s*[/-]\s*\d{1,2})?$/.test(s) ? s : '';
};
const yes = x => x === true || x === 1 || x === '1';

export function normalizePhase(raw = {}) {
  const status = clean(raw.status ?? raw.note);
  const key = clean(raw.phase ?? raw.matchPhase ?? status).toLowerCase().replace(/[‐‑–—_]/g, '-').replace(/\s+/g, ' ').trim();
  const label = key.replace(/[.!]$/, '').replace(/^day \d{1,2}\s*(?:[:, -]+)\s*/i, '');
  let phase;
  if (raw.ended === true || raw.matchEnded === true || Boolean(name(raw.matchWinner)) || /^(result|finished|completed|match (?:over|finished|ended|completed|abandoned|tied|drawn|cancelled)|abandoned|cancelled|no result|drawn|tied)$/.test(label) || /^(?:[\p{L}\p{N} .’'()-]+) won by \d+ (?:runs?|wickets?)\b/iu.test(label)) phase = 'result';
  else if (/^(?:tea|tea break|tea interval|break for tea)(?:\s*(?:[-,:]|on day)\s*[\w .-]+)?$/.test(label)) phase = 'tea';
  else if (/^(?:lunch|lunch break|lunch interval|break for lunch)(?:\s*(?:[-,:]|on day)\s*[\w .-]+)?$/.test(label)) phase = 'lunch';
  else if (/^(?:innings break|innings-break|break between innings|between innings|innings interval)$/.test(label)) phase = 'innings-break';
  else if (/^(?:stumps(?:\s*(?:[-,:]|on day|day)\s*[\w .-]+)?|close of play|end of day|day \d+ closed)$/.test(label)) phase = 'stumps';
  else if (/^(?:rain|rain delay|rain stopped play|rain interruption|delayed due to rain|play (?:stopped|suspended|interrupted|delayed) (?:due to|by|for) rain)$/.test(label)) phase = 'rain';
  return phase ? { phase, status: status || phase } : null;
}

function matchFormat(x) {
  const v = clean(x, 40).toLowerCase();
  if (/\btest\b/.test(v)) return 'Test';
  if (/\b(?:odi|odm|list a|one day)\b/.test(v)) return 'ODI';
  if (/\b(?:t20i?|it20|twenty20)\b/.test(v)) return 'T20';
  if (/\bt10\b/.test(v)) return 'T10';
  if (/\b(?:100|hundred)\b/.test(v)) return '100';
  return v ? clean(x, 30) : '';
}

export function normalizeMatch(row, id = token(row?.id)) {
  if (!row || !idPattern.test(id)) return null;
  const inputs = Array.isArray(row.teams) && row.teams.length >= 2 ? row.teams : clean(row.name).split(/\s+vs?\.?\s+/i);
  const teams = inputs.slice(0, 2).map(t => {
    const n = name(t), c = clean(t?.color), crest = clean(t?.crest ?? t?.img);
    return { name: n, ...(/^#[a-f\d]{3}(?:[a-f\d]{3})?$/i.test(c) ? { color: c } : {}),
      ...(/^\/(?!\/)[a-z\d/_\-.]+$/i.test(crest) && !crest.split('/').includes('..') ? { crest } : {}) };
  });
  if (teams.length !== 2 || teams.some(t => !t.name)) return null;
  const innings = Array.isArray(row.score) ? row.score.filter(x => scoreLabel(x)).at(-1) : null;
  const score = scoreLabel(innings ?? row.score), over = overLabel(innings?.o ?? row.over), venue = name(row.venue);
  const batting = name(row.batting ?? row.battingTeam) || clean(innings?.inning).replace(/\s+innings?\s+\d+.*$/i, '');
  const phase = normalizePhase(row), status = clean(row.status ?? row.note), venueContext = normalizeVenueContext(row);
  return { id, format: matchFormat(row.format ?? row.matchType ?? row.type), teams,
    women: row.women === true || /^(women|female)$/i.test(clean(row.gender)) || teams.some(t => /\bwomen\b/i.test(t.name)),
    ...(batting ? { batting } : {}), ...(score ? { score } : {}), ...(over ? { over } : {}), ...(venue ? { venue } : {}),
    ...(phase ? { phase: phase.phase } : {}), ...(status ? { status } : {}), ...(venueContext ? { venueContext } : {}) };
}

const TELEMETRY = ['direction','fieldPosition','shotType','line','length','speed','speedKph','pitchX','pitchY','landingX','landingY'];
function readTelemetry(raw) {
  const result = {};
  for (const key of TELEMETRY) {
    const value = raw.telemetry?.[key] ?? raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) result[key] = value;
    else if (typeof value === 'string' && clean(value, 48)) result[key] = clean(value, 48);
  }
  if(raw.telemetry?.authorized===true){const zone=clean(raw.telemetry.zone,48);result.authorized=true;if(zone)result.zone=zone;}
  return result;
}

function coordinate(raw) {
  const inning = raw.inning ?? raw.innings;
  const inn = integer(inning, 12) || Number(/^s([1-9])$/i.exec(token(inning))?.[1]) || null;
  let over = integer(raw.over, 999), ball = integer(raw.ball ?? raw.ballNumber, 30);
  if (over === null && ball === null && /^\d{1,3}\.\d{1,2}$/.test(token(raw.over))) {
    [over, ball] = token(raw.over).split('.').map(Number);
    if (ball > 30) return null;
  }
  return over === null || ball === null ? null : { inn, label: token(inning), over, ball };
}

function parse(raw, occurrence = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const pos = coordinate(raw);
  if (!pos) return null;
  const id = token(raw.id ?? raw.deliveryId ?? raw.ball_id);
  const dismiss = raw.dismissal && typeof raw.dismissal === 'object' ? raw.dismissal : null;
  const dismissal = clean(dismiss?.kind ?? dismiss?.how ?? (typeof raw.dismissal === 'string' ? raw.dismissal : yes(raw.wicket ?? raw.isWicket) ? raw.kind : ''), 50);
  const wicket = yes(raw.wicket) || yes(raw.isWicket) || Boolean(dismissal || name(raw.out) || name(dismiss?.batter));
  const wide = yes(raw.wide), nb = yes(raw.noball ?? raw.noBall), bye = raw.xtype === 'b', legBye = raw.xtype === 'lb';
  const runs = integer(raw.runs?.total ?? raw.runs ?? raw.total_runs, 99);
  const batRuns = integer(raw.bruns ?? raw.runs?.batter, 99);
  const notBoundary = raw.nonBoundary === true || raw.non_boundary === true;
  const four = !notBoundary && (yes(raw.four) || (raw.four == null && batRuns === 4));
  const six = !notBoundary && (yes(raw.six) || (raw.six == null && batRuns === 6));
  if (runs === null && !(wicket || wide || nb || bye || legBye || four || six)) return null;
  const kind = wicket ? 'wicket' : wide ? 'wide' : nb ? 'no-ball' : legBye ? 'leg-bye' : bye ? 'bye'
    : six ? 'six' : four ? 'four' : runs === 0 ? 'dot' : 'runs';
  const key = JSON.stringify([pos.inn ?? pos.label, pos.over, pos.ball]);
  const event = { id: id || ('ball:' + key + ':' + occurrence), revision: integer(raw.revision, 1000000) ?? 0,
    phase: 'delivery', kind, runs, batter: name(raw.batter ?? raw.batsman), bowler: name(raw.bowler),
    nonStriker: name(raw.nonStriker ?? raw.non_striker), keeper: name(raw.keeper ?? raw.wicketkeeper),
    fielder: name(raw.fielder ?? dismiss?.fielder), dismissal: wicket ? dismissal : '',
    bowlingStyle: clean(raw.bowlingStyle ?? raw.bowling_style, 50), telemetry: readTelemetry(raw),
    score: scoreLabel(raw.score), over: pos.over + '.' + pos.ball, status: clean(raw.status) };
  return { event, key, stable: Boolean(id), pos, explicitCorrection: yes(raw.corrected ?? raw.isCorrection),
    signature: JSON.stringify({ ...event, id: '', revision: 0 }) };
}

export function normalizeDelivery(raw, occurrence = 0) {
  return parse(raw, occurrence)?.event ?? null;
}

async function json(fetcher, path, signal) {
  const r = await fetcher(path, { signal, headers: { Accept: 'application/json' } });
  if (!r?.ok) throw new Error('SH feed unavailable');
  const data = await r.json();
  if (data?.ok === false) throw new Error('SH feed unavailable');
  return data;
}

export async function findMatch(id, { fetcher = globalThis.fetch, signal } = {}) {
  if (typeof id !== 'string' || !idPattern.test(id)) return null;
  const list = await json(fetcher, '/api/live', signal);
  const fixture = (Array.isArray(list?.matches) ? list.matches : []).find(m => token(m?.id) === id);
  if (fixture) return normalizeMatch(fixture, id);
  try {
    const detail = await json(fetcher, '/api/cric?ep=match_info&id=' + encodeURIComponent(id), signal);
    if (detail?.ok !== true || !detail.data) return null;
    if (detail.data.id != null && token(detail.data.id) !== id) return null;
    return normalizeMatch(detail.data, id);
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

const rank = p => p ? [p.inn ?? 0, p.over, p.ball] : null;
const cmp = (a,b) => !a || !b ? 0 : (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
const material = e => JSON.stringify([e.kind, e.runs, e.dismissal, e.score]);
const statusText = { loading:'Checking SH match feed…', ready:'Connected to SH match feed.',
  'no-data':'No confirmed ball-by-ball data yet.', paused:'Match feed paused.',
  offline:'SH match feed not available. Retrying when visible.', unsupported:'Select a valid Scoring Heroes fixture.' };

export function createMatchFeed(id, {
  onMatch = () => {}, onEvent = () => {}, onStatus = () => {}, fetcher = globalThis.fetch,
  interval = 10000, visibility = globalThis.document
} = {}) {
  const ms = Math.max(8000, Math.min(12000, Number(interval) || 10000));
  let enabled = false, busy = null, timer, controller, match = null, pollCount = 0, matchJSON = '', state = '';
  let baseline = false, source = '', high = null, lastPhase = '', phaseSequence = 0;
  const known = new Map(), pending = new Map();
  const hidden = () => !!visibility?.hidden;
  const status = s => { if (state !== s) { state = s; onStatus({ state:s, message:statusText[s] }); } };
  const clear = () => { clearTimeout(timer); timer = undefined; };
  const unwatch = () => visibility?.removeEventListener?.('visibilitychange', changed);
  function schedule(delay = ms) {
    clear();
    if (enabled && !hidden()) timer = setTimeout(() => { timer = undefined; void poll(); }, delay);
  }
  function saveMatch(m) {
    match = m;
    const next = JSON.stringify(m);
    if (next !== matchJSON) { matchJSON = next; onMatch(m); }
  }
  function observePhase(m) {
    const step = m?.phase || '';
    if (!step) {
      // Provider omission does not confirm play resumed.
      if (lastPhase && lastPhase !== 'result' && /^(?:live|in play|in progress|play in progress|(?:match|play) (?:has )?resumed|match in progress|session \d+ in progress)(?=$|[ :,-])/i.test(m?.status || '')) {
        lastPhase='';
        onEvent({id:id+':phase:'+(++phaseSequence),revision:0,phase:'resumed',kind:'resumed',runs:null,score:m.score||'',over:m.over||'',status:m.status});
      }
      return !!lastPhase;
    }
    if (step !== lastPhase) {
      lastPhase = step;
      onEvent({ id: id + ':phase:' + (++phaseSequence), revision:0, phase:step, kind:step, runs:null,
        batter:'', bowler:'', nonStriker:'', keeper:'', fielder:'', dismissal:'', bowlingStyle:'',
        telemetry:{}, score:m.score || '', over:m.over || '', status:m.status || step });
    }
    return true;
  }

  function ingest(rows, provider, isPaused) {
    const occurrences = new Map(), seen = new Set(), items = [];
    for (const raw of rows.slice(-MAX_ROWS)) {
      let p = parse(raw);
      if (!p) continue;
      if (!p.stable) {
        const n = occurrences.get(p.key) || 0;
        occurrences.set(p.key, n + 1);
        if (n) p = parse(raw, n);
      }
      if (seen.has(p.event.id)) continue;
      seen.add(p.event.id);
      items.push(p);
    }
    if (!items.length) return false;
    const changedSource = baseline && provider && source && provider !== source;
    const silent = !baseline || changedSource || isPaused;
    if (changedSource) { known.clear(); pending.clear(); high = null; }
    const priorHigh = high;
    pending.forEach((_, key) => { if (!seen.has(key)) pending.delete(key); });
    const observedExtras = new Set();
    for (const item of items) {
      const { event, signature, explicitCorrection, pos } = item;
      const key = event.id, old = known.get(key), position = rank(pos);
      const followsExtra = observedExtras.has(item.key);
      if (/^(wide|no-ball)$/.test(event.kind) && (!old || old.signature === signature)) observedExtras.add(item.key);
      if (old) {
        if (old.signature === signature || old.versions.has(signature)) { pending.delete(key); continue; }
        if (event.revision > 0 && event.revision < old.event.revision) continue;
        const explicit = explicitCorrection || event.revision > old.event.revision;
        const changed = material(event) !== material(old.event);
        const precedes = pending.get(key);
        if (!explicit && (!changed || precedes !== signature)) {
          if (changed) pending.set(key, signature);
          else pending.delete(key);
          continue;
        }
        event.revision = Math.max(event.revision, old.event.revision + 1);
        pending.delete(key);
        item.versions = old.versions;
        if (item.versions.size < 32) item.versions.add(signature);
        known.set(key, item);
        if (!silent) onEvent(event);
        continue;
      }
      item.versions = new Set([signature]);
      known.set(key, item);
      const comparable = !priorHigh || !!pos.inn === Boolean(priorHigh[0]);
      if (!silent && comparable && (cmp(position, priorHigh) > 0 ||
          // An extra may share its published coordinate with the subsequent delivery.
          (followsExtra && cmp(position, priorHigh) === 0))) onEvent(event);
      if (!high || cmp(position, high) > 0) high = position;
    }
    baseline = true;
    if (provider) source = provider;
    while (known.size > MAX_ROWS * 2) known.delete(known.keys().next().value);
    return true;
  }

  async function cycle(signal) {
    try {
      if (!match || ++pollCount % 2 === 0) {
        const m = await findMatch(id, { fetcher, signal }).catch(error => { if (!match || signal.aborted) throw error; return null; });
        if (signal.aborted || !enabled || hidden()) return;
        if (m) saveMatch(m);
        else if (!match) { status('no-data'); return; }
      }
      const paused = observePhase(match);
      if (signal.aborted || !enabled || hidden()) return;
      const data = await json(fetcher, '/api/cric?ep=match_bbb&id=' + encodeURIComponent(id), signal);
      if (signal.aborted || !enabled || hidden()) return;
      const rows = Array.isArray(data?.data) ? data.data : data?.data?.bbb;
      if (data?.ok !== true || !Array.isArray(rows)) { status('no-data'); return; }
      status(ingest(rows, clean(data.data.source ?? data.source), paused) ? 'ready' : 'no-data');
    } catch {
      // Abort on hide/stop is intentional. A deadline during visible use is offline.
      if (enabled && !hidden()) status('offline');
    }
  }

  function poll() {
    if (!enabled || hidden()) return Promise.resolve();
    if (busy) return busy;
    clear();
    const ctl = controller = new AbortController();
    const timeout = setTimeout(() => ctl.abort(), 6500);
    busy = cycle(ctl.signal).finally(() => {
      clearTimeout(timeout);
      if (controller === ctl) controller = undefined;
      busy = null;
      schedule();
    });
    return busy;
  }
  function changed() {
    if (hidden()) { clear(); controller?.abort(); status('paused'); }
    else if (enabled) {
      if (busy) void busy.finally(() => { if (enabled && !hidden()) void poll(); });
      else void poll();
    }
  }
  function start() {
    if (enabled) return busy || Promise.resolve();
    if (typeof id !== 'string' || !idPattern.test(id)) { status('unsupported'); return Promise.resolve(); }
    enabled = true;
    visibility?.addEventListener?.('visibilitychange', changed);
    if (hidden()) { status('paused'); return Promise.resolve(); }
    status('loading');
    return busy ? busy.then(() => poll()) : poll();
  }
  function stop() {
    if (!enabled) return;
    enabled = false;
    clear();
    controller?.abort();
    unwatch();
    status('paused');
  }
  return { start, stop, poll };
}
