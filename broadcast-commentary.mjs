// TV-style commentary writer for the virtual broadcast.
// The page sends the facts of one ball (who, what happened, the match situation, the players' career records);
// Gemini writes one or two broadcast-quality sentences in English, Telugu or Hindi from those facts only.
// Every line is cached per match + ball + language, so all viewers and the YouTube streamers share one call.
// Without GOOGLE_API_KEY / GEMINI_API_KEY, or past the daily cap, it answers {ok:false} and the page uses its own lines.
const cache = new Map(), inflight = new Map();
let day = '', used = 0;
const LANG = { en: 'English', te: 'Telugu (Telugu script)', hi: 'Hindi (Devanagari script)' };
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>{}`]/g, ' ').slice(0, n);
const num = v => (v == null || v === "" ? null : Number.isFinite(+v) ? +v : null);

// only short, known fields reach the model: names, numbers and a few fixed words
export function cleanFacts(b) {
  const f = b && typeof b === 'object' ? b : {}, r = f.rec && typeof f.rec === 'object' ? f.rec : {};
  const rec = x => x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).slice(0, 10).map(([k, v]) => [clip(k, 12), typeof v === 'number' ? v : clip(v, 24)])) : null;
  return {
    event: clip(f.event, 20), runs: num(f.runs), batter: clip(f.batter, 40), bowler: clip(f.bowler, 40), out: clip(f.out, 40), how: clip(f.how, 30),
    batterScore: clip(f.batterScore, 20), bowlerFigures: clip(f.bowlerFigures, 24), team: clip(f.team, 40), score: clip(f.score, 20), overs: clip(f.overs, 10),
    format: clip(f.format, 10), target: num(f.target), need: num(f.need), ballsLeft: num(f.ballsLeft), rrr: clip(f.rrr, 8), crr: clip(f.crr, 8),
    dotsInRow: num(f.dotsInRow), boundariesInRow: num(f.boundariesInRow), partnership: clip(f.partnership, 30), phase: clip(f.phase, 20),
    thisOver: clip(f.thisOver, 40), lastFiveOvers: num(f.lastFiveOvers), projected: num(f.projected), wicketsLeft: num(f.wicketsLeft), otherBatter: clip(f.otherBatter, 60), nearMilestone: clip(f.nearMilestone, 40), result: clip(f.result, 120), prev: clip(f.prev, 160),
    batterRecord: rec(r.batter), bowlerRecord: rec(r.bowler), series: clip(f.series, 60), venue: clip(f.venue, 60)
  };
}

const STYLE = {
  en: 'Sound like a seasoned, eloquent TV commentator on a big Indian broadcast: vivid imagery, warm storytelling, crisp phrasing, quick on the big moments.',
  te: 'Sound like a popular Telugu TV cricket commentator: natural spoken Telugu, energetic, with common cricket words as Telugu viewers say them (ఫోర్, సిక్స్, వికెట్, బౌండరీ, రన్ రేట్, పార్ట్‌నర్‌షిప్). Rhythmic, emotional phrases that lift on fours, sixes and wickets. Numbers in digits. Never a word-for-word translation of English.',
  hi: 'Sound like a popular Hindi TV cricket commentator: natural spoken Hindi, energetic, with common cricket words as Hindi viewers say them (चौका, छक्का, विकेट, रन रेट, साझेदारी). Add flair: a witty desi one-liner or a rhyming flourish now and then, plus sharp analysis. Numbers in digits. Never a word-for-word translation of English. Everyday Hindi as heard on TV (Hinglish is fine: शॉट, बॉल, बाउंड्री, कैच), never stiff textbook words.'
};
// how scores and stats words must sound in each language (a viewer hears "134 for 4", never "134 slash 4"; strike rate, average and economy in the words TV commentators use)
// what makes a call sound like a person on air and not a machine reading a card
const HUMAN = 'Sound like a real person talking live, not reading: short spoken phrases, a natural reaction where it fits (Oh, what a shot! / Look at that! / Hmm, tight), commas where a speaker takes a breath, never a list or a report. Vary how you begin: do not open with the batter\'s name every time. If "prev" (the line just said on air) is in the facts, never repeat its words; you may pick up from it the way two commentators talk to each other.';
const NUM = 'Spoken numbers: never use a slash or a decimal point. Say rates rounded, like "about 8 an over" or "a strike rate of about 140"; say overs as overs and balls, like "16 overs and 2 balls". Talk like a live voice reacting to the moment, not like someone reading a card.';
const SAY = {
  en: 'Say a team score the way commentators do: "134 for 4" (never 134/4); with no wicket down say "134 without loss". Bowling figures like "2 for 31".',
  te: 'Say a team score as Telugu commentators do: "134 పరుగులకు 4 వికెట్లు" (never 134/4); no wicket down: "వికెట్ నష్టపోకుండా 134 పరుగులు". Use the English cricket words in Telugu script: స్ట్రైక్ రేట్, యావరేజ్, ఎకానమీ, రన్ రేట్, పార్ట్‌నర్‌షిప్ (never సగటు).',
  hi: 'Say a team score as Hindi commentators do: "134 रन पर 4 विकेट" (never 134/4); no wicket down: "बिना विकेट खोए 134 रन". Use the English cricket words in Devanagari: स्ट्राइक रेट, एवरेज, इकॉनमी, रन रेट (never औसत).'
};
export function prompt(lang, facts, role) {
  if (role === 'expert') return [
    `You are the expert co-commentator (a former international cricketer) on a live TV broadcast. Speak in ${LANG[lang] || 'English'}.`,
    STYLE[lang] || STYLE.en,
    SAY[lang] || SAY.en,
    NUM,
    HUMAN,
    'Between deliveries, give ONE sharp insight about the match situation: 1 or 2 sentences, at most 32 words.',
    'Pick the most interesting angle from the facts: the chase equation, the run rate, the partnership, a batter close to a milestone, the bowler\'s spell, the phase of the innings, or a career record. Do not just read the score out.',
    'Use ONLY the facts given. Never invent shots, injuries, weather, history or numbers that are not in the facts. Do not describe a ball.',
    'Plain text only: no quotes, no emoji, no hashtags, no markdown, no speaker labels. Keep player names in English letters.',
    'Facts: ' + JSON.stringify(facts)
  ].join('\n');
  return [
    `You are the lead TV cricket commentator on a live broadcast. Commentate in ${LANG[lang] || 'English'}.`,
    STYLE[lang] || STYLE.en,
    SAY[lang] || SAY.en,
    NUM,
    HUMAN,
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
  const role = body.role === 'expert' ? 'expert' : 'lead', k = id + '|' + ball + '|' + lang + '|' + role, hit = cache.get(k);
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
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt(lang, cleanFacts(body.facts), role) }] }], generationConfig: { temperature: 0.9, maxOutputTokens: role === 'expert' ? 160 : 120, thinkingConfig: { thinkingBudget: 0 } } })
      });
      const j = await r.json().catch(() => ({}));
      let t = (j.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join(' ').replace(/[*_#`"“”]/g, '').replace(/\s+/g, ' ').trim();
      if (!r.ok || !t) return [200, { ok: false, reason: 'model', status: r.status }];
      if (t.length > 300) t = t.slice(0, 300).replace(/\s+\S*$/, '') + '.';
      cache.set(k, t); if (cache.size > 6000) cache.delete(cache.keys().next().value);
      return [200, { ok: true, text: t }];
    } catch (e) { return [200, { ok: false, reason: 'unreachable' }]; }
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}
export const usage = () => ({ day, used });

// ---- commentator voices: Gemini text-to-speech, one natural voice per role and language, cached so every viewer and streamer shares one call ----
// Original voices with a broadcast style per language (no imitation of any real commentator). TTS_MODEL / VL_TTS=0 / TTS_DAILY control it.
const VOICE = {
  en: { lead: ['Fenrir', 'Say this like an eloquent, warm English-language TV cricket commentator: articulate, rhythmic, rising with genuine excitement on big moments:'], expert: ['Sadaltager', 'Say this like a calm, insightful former fast bowler on TV: deep, steady, conversational:'] },
  hi: { lead: ['Fenrir', 'Say this in Hindi like a flamboyant TV cricket commentator: dramatic flair, punchy rhythm, big energy on fours, sixes and wickets:'], expert: ['Algenib', 'Say this in Hindi like a sharp, witty cricket expert on TV: conversational, confident, a little playful:'] },
  te: { lead: ['Fenrir', 'Say this in Telugu like an energetic Telugu TV cricket commentator: fast, emotional, the voice rising on big moments:'], expert: ['Orus', 'Say this in Telugu like a composed cricket analyst on TV: clear, warm, confident:'] }
};
const tcache = new Map(), tflight = new Map(); let tday = '', tused = 0;
const wav = (pcm, rate) => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]); };
// ---- free voices on the server: Piper (open source), downloaded on first use; English, Hindi and Telugu, two voices each ----
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
const PDIR = process.env.PIPER_DIR || '/tmp/sh-piper', PREL = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/', PVOX = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
const PV = { en: { lead: 'en/en_US/ryan/high/en_US-ryan-high', expert: 'en/en_GB/alan/medium/en_GB-alan-medium' }, hi: { lead: 'hi/hi_IN/rohan/medium/hi_IN-rohan-medium', expert: 'hi/hi_IN/pratham/medium/hi_IN-pratham-medium' }, te: { lead: 'te/te_IN/venkatesh/medium/te_IN-venkatesh-medium', expert: 'te/te_IN/padmavathi/medium/te_IN-padmavathi-medium' } };
const once = new Map(), run1 = (k, f) => { if (!once.has(k)) once.set(k, f().catch(e => { once.delete(k); throw e; })); return once.get(k); };
const dl = async (url, file) => { const r = await fetch(url, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error('download ' + r.status); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); };
const sh = (cmd, args) => new Promise((res, rej) => { const p = spawn(cmd, args, { stdio: 'ignore' }); p.on('error', rej); p.on('exit', c => c === 0 ? res() : rej(new Error(cmd + ' ' + c))); });
const piperBin = () => run1('bin', async () => { if (fs.existsSync(PDIR + '/piper/piper')) return; fs.mkdirSync(PDIR, { recursive: true }); const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
  await dl(PREL + 'piper_linux_' + arch + '.tar.gz', PDIR + '/p.tgz'); await sh('tar', ['xzf', PDIR + '/p.tgz', '-C', PDIR]); fs.unlinkSync(PDIR + '/p.tgz'); });
const piperVoice = path => run1(path, async () => { const n = path.split('/').pop(), f = `${PDIR}/${n}.onnx`; if (fs.existsSync(f) && fs.existsSync(f + '.json')) return f; fs.mkdirSync(PDIR, { recursive: true });
  await dl(PVOX + path + '.onnx.json', f + '.json'); await dl(PVOX + path + '.onnx', f + '.part'); fs.renameSync(f + '.part', f); return f; });
let pq = Promise.resolve();
// how a line is spoken: 'big' (a four, six or wicket: quicker, more lift and variation) or normal; Piper's own controls
export const piperArgs = (role, mood) => mood === 'big' ? ['--length_scale', '0.8', '--noise_scale', '0.8', '--noise_w', '1.0', '--sentence_silence', '0.08'] : ['--length_scale', role === 'lead' ? '0.9' : '0.97', '--noise_scale', '0.72', '--noise_w', '0.9', '--sentence_silence', '0.18'];
async function piperSay(lang, role, text, mood) {
  await piperBin(); const model = await piperVoice(PV[lang][role]);
  const job = pq.then(() => new Promise((res, rej) => { const out = `${PDIR}/t-${crypto.randomUUID()}.wav`, p = spawn(PDIR + '/piper/piper', ['--model', model, '--output_file', out, ...piperArgs(role, mood)], { stdio: ['pipe', 'ignore', 'ignore'] });
    const to = setTimeout(() => p.kill('SIGKILL'), 20000); p.on('error', rej); p.on('exit', c => { clearTimeout(to); try { const b = fs.readFileSync(out); fs.unlinkSync(out); c === 0 && b.length > 1000 ? res(b) : rej(new Error('piper ' + c)); } catch (e) { rej(e); } }); p.stdin.end(text); }));
  pq = job.catch(() => {}); return job;
}
export async function speech(body, fetchImpl = fetch, env = process.env) {
  if (env.VL_TTS === '0') return { ok: false, reason: 'off' };
  const key = String(env.GOOGLE_API_KEY || env.GEMINI_API_KEY || '').trim(), engine = env.TTS_ENGINE || 'piper';
  if (engine === 'piper' || !key) {
    const lang = ['en', 'te', 'hi'].includes(body.lang) ? body.lang : 'en', role = body.role === 'expert' ? 'expert' : 'lead';
    const text = String(body.text || '').replace(/[\u0000-\u001f<>{}`*_#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
    if (text.length < 2) return { ok: false, reason: 'empty' };
    const mood = body.mood === 'big' ? 'big' : '', k = 'p|' + lang + '|' + role + '|' + mood + '|' + text; if (tcache.has(k)) return { ok: true, bytes: tcache.get(k) };
    try { const bytes = await piperSay(lang, role, text, mood).catch(() => piperSay(lang, role === 'lead' ? 'expert' : 'lead', text, mood)); tcache.set(k, bytes); if (tcache.size > 1500) tcache.delete(tcache.keys().next().value); return { ok: true, bytes }; }
    catch (e) { if (!key) return { ok: false, reason: 'piper' }; }
  }
  if (!key) return { ok: false, reason: 'off' };
  const lang = ['en', 'te', 'hi'].includes(body.lang) ? body.lang : 'en', role = body.role === 'expert' ? 'expert' : 'lead';
  const text = String(body.text || '').replace(/[\u0000-\u001f<>{}`*_#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
  if (text.length < 2) return { ok: false, reason: 'empty' };
  const k = lang + '|' + role + '|' + text; if (tcache.has(k)) return { ok: true, bytes: tcache.get(k) };
  if (tflight.has(k)) return tflight.get(k);
  const today = new Date().toISOString().slice(0, 10); if (today !== tday) { tday = today; tused = 0; }
  if (tused >= Number(env.TTS_DAILY || 3000)) return { ok: false, reason: 'daily-cap' };
  tused++;
  const [voice, style] = VOICE[lang][role];
  const p = (async () => {
    try {
      const model = env.TTS_MODEL || 'gemini-2.5-flash-preview-tts';
      const r = await fetchImpl((env.GOOGLE_API_BASE || 'https://generativelanguage.googleapis.com') + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST', signal: AbortSignal.timeout(12000), headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: style + ' ' + text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } })
      });
      const j = await r.json().catch(() => ({}));
      const d = (j.candidates?.[0]?.content?.parts || []).map(x => x.inlineData || x.inline_data).find(Boolean);
      if (!r.ok || !d || !d.data) return { ok: false, reason: 'model', status: r.status };
      const raw = Buffer.from(d.data, 'base64'), mt = String(d.mimeType || d.mime_type || ''), rate = +((/rate=(\d+)/.exec(mt) || [])[1]) || 24000;
      const bytes = /wav|mpeg|mp3|ogg/.test(mt) ? raw : wav(raw, rate);
      tcache.set(k, bytes); let size = 0; for (const v of tcache.values()) size += v.length; while (size > 160e6 && tcache.size) { const f = tcache.keys().next().value; size -= tcache.get(f).length; tcache.delete(f); }
      return { ok: true, bytes };
    } catch (e) { return { ok: false, reason: 'unreachable' }; }
  })().finally(() => tflight.delete(k));
  tflight.set(k, p); return p;
}
