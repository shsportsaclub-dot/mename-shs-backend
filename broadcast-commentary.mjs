// TV-style commentary writer for the virtual broadcast.
// The page sends the facts of one ball (who, what happened, the match situation, the players' career records);
// Gemini writes one or two broadcast-quality sentences in English, Telugu or Hindi from those facts only.
// Every line is cached per match + ball + language, so all viewers and the YouTube streamers share one call.
// Without GOOGLE_API_KEY / GEMINI_API_KEY, or past the daily cap, it answers {ok:false} and the page uses its own lines.
const cache = new Map(), inflight = new Map();
let day = '', used = 0;
const LANG = { en: 'English', te: 'Telugu (Telugu script)', hi: 'Hindi (Devanagari script)' };
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>{}`]/g, ' ').slice(0, n);
const num = v => (Number.isFinite(+v) ? +v : null);

// only short, known fields reach the model: names, numbers and a few fixed words
export function cleanFacts(b) {
  const f = b && typeof b === 'object' ? b : {}, r = f.rec && typeof f.rec === 'object' ? f.rec : {};
  const rec = x => x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).slice(0, 10).map(([k, v]) => [clip(k, 12), typeof v === 'number' ? v : clip(v, 24)])) : null;
  return {
    event: clip(f.event, 20), runs: num(f.runs), batter: clip(f.batter, 40), bowler: clip(f.bowler, 40), out: clip(f.out, 40), how: clip(f.how, 30),
    batterScore: clip(f.batterScore, 20), bowlerFigures: clip(f.bowlerFigures, 24), team: clip(f.team, 40), score: clip(f.score, 20), overs: clip(f.overs, 10),
    format: clip(f.format, 10), target: num(f.target), need: num(f.need), ballsLeft: num(f.ballsLeft), rrr: clip(f.rrr, 8), crr: clip(f.crr, 8),
    dotsInRow: num(f.dotsInRow), boundariesInRow: num(f.boundariesInRow), partnership: clip(f.partnership, 30), phase: clip(f.phase, 20),
    batterRecord: rec(r.batter), bowlerRecord: rec(r.bowler), series: clip(f.series, 60), venue: clip(f.venue, 60)
  };
}

export function prompt(lang, facts) {
  return [
    `You are the lead TV cricket commentator on a live broadcast. Commentate in ${LANG[lang] || 'English'}.`,
    'Write ONE short commentary call for the ball below: 1 or 2 sentences, at most 28 words, the way a top TV commentator speaks live.',
    'Use ONLY the facts given. Never invent shots, field positions, speeds, distances, history or numbers that are not in the facts.',
    'When a career record is given and fits the moment, you may weave one figure in naturally; do not list several numbers.',
    'Excited for fours, sixes, wickets and milestones; calm and sharp for dots and singles; build tension in a close chase.',
    'Plain text only: no quotes, no emoji, no hashtags, no markdown, no speaker labels. Keep player names in English letters.',
    'Facts: ' + JSON.stringify(facts)
  ].join('\n');
}

export async function line(body, fetchImpl = fetch, env = process.env) {
  const key = String(env.GOOGLE_API_KEY || env.GEMINI_API_KEY || '').trim();
  if (!key || env.COMMENTARY_AI === '0') return [200, { ok: false, reason: 'off' }];
  const lang = ['en', 'te', 'hi'].includes(body.lang) ? body.lang : 'en';
  const id = clip(body.id, 64), ball = clip(body.ball, 40);
  if (!id || !ball) return [400, { ok: false, error: 'id and ball are required' }];
  const k = id + '|' + ball + '|' + lang, hit = cache.get(k);
  if (hit) return [200, { ok: true, text: hit, cached: true }];
  if (inflight.has(k)) return inflight.get(k);
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  const cap = Number(env.COMMENTARY_AI_DAILY || 4000);
  if (used >= cap) return [200, { ok: false, reason: 'daily-cap' }];
  used++;
  const p = (async () => {
    try {
      const model = env.COMMENTARY_MODEL || 'gemini-2.5-flash-lite';
      const r = await fetchImpl((env.GOOGLE_API_BASE || 'https://generativelanguage.googleapis.com') + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST', signal: AbortSignal.timeout(6000), headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt(lang, cleanFacts(body.facts)) }] }], generationConfig: { temperature: 0.9, maxOutputTokens: 120, thinkingConfig: { thinkingBudget: 0 } } })
      });
      const j = await r.json().catch(() => ({}));
      let t = (j.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join(' ').replace(/[*_#`"“”]/g, '').replace(/\s+/g, ' ').trim();
      if (!r.ok || !t) return [200, { ok: false, reason: 'model', status: r.status }];
      if (t.length > 260) t = t.slice(0, 260).replace(/\s+\S*$/, '') + '.';
      cache.set(k, t); if (cache.size > 6000) cache.delete(cache.keys().next().value);
      return [200, { ok: true, text: t }];
    } catch (e) { return [200, { ok: false, reason: 'unreachable' }]; }
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}
export const usage = () => ({ day, used });
