// Which matches draw the most viewers: used to decide what goes live on YouTube first (and what the app lists first
// among matches of the same kind). Lower = bigger draw. Main-market matches (India, big-nation internationals, ICC
// events, the famous franchise leagues such as Big Bash, ILT20, SA20, IPL, PSL, CPL, The Hundred, MLC) always rank
// ahead of associate, minor domestic, youth and A-team matches, whatever their format.
// tools/yt-autolive/autolive.mjs keeps a copy of drawRank (it is downloaded on its own): keep the two the same.
export const BIG_NATIONS = ['india', 'pakistan', 'australia', 'england', 'south africa', 'new zealand', 'sri lanka', 'bangladesh', 'west indies', 'afghanistan'];
// famous league franchises by team name: the data provider often sends only the team names (no series)
export const FRANCH = /^(adelaide strikers|brisbane heat|hobart hurricanes|melbourne renegades|melbourne stars|perth scorchers|sydney sixers|sydney thunder|chennai super kings|mumbai indians|royal challengers|kolkata knight riders|sunrisers hyderabad|rajasthan royals|delhi capitals|punjab kings|lucknow super giants|gujarat titans|karachi kings|lahore qalandars|islamabad united|peshawar zalmi|quetta gladiators|multan sultans|paarl royals|pretoria capitals|joburg super kings|durban'?s? super giants|mi cape town|sunrisers eastern cape|abu dhabi knight riders|desert vipers|dubai capitals|gulf giants|mi emirates|sharjah warriors|trinbago knight riders|guyana amazon warriors|barbados royals|jamaica tallawahs|st lucia kings|saint lucia kings|antigua (and|&) barbuda falcons|st kitts (and|&) nevis patriots|seattle orcas|texas super kings|washington freedom|san francisco unicorns|los angeles knight riders|mi new york)\b/i;
export const LEAGUES = /(indian premier|\bipl\b|big bash|\bbbl\b|pakistan super|\bpsl\b|caribbean premier|\bcpl\b|\bsa20\b|international league t20|\bilt20\b|the hundred|major league cricket|\bmlc\b|bangladesh premier|\bbpl\b|lanka premier|\blpl\b|abu dhabi t10|super smash|vitality blast|t20 blast|global t20|women'?s premier league|\bwpl\b|\bwbbl\b)/i;
const ICC = /(world cup|champions trophy|world test championship|asia cup)/i;
const NOT_TOP = /(qualifier|qualifying|playoff|play-off|challenge league|cwc league|division|regional|sub.?regional)/i;
const low = s => String(s || '').toLowerCase();
const base = n => n.replace(/\s+(women|w|a|u19|u-19|under.?19|xi|emerging)\b.*$/, '').trim();
const teamsOf = m => (m.teams || []).map(t => low(t && t.name));

// rank of the competition and teams alone (format not counted)
export function baseRank(m) {
  const teams = teamsOf(m), series = low(m.series || m.seriesName);
  const bigCount = teams.filter(n => BIG_NATIONS.includes(base(n))).length;
  const women = !!m.women || /\bwomen\b/.test(series) || teams.some(n => /\bwomen\b/.test(n));
  const youth = /(u19|u-19|under.?19|youth|academy)/.test(series) || teams.some(n => /(u19|u-19|under.?19)/.test(n));
  const second = teams.some(n => /\s(a|xi|emerging)$/.test(n.replace(/\s+women$/, '')));   // England A, South Africa XI, India Emerging
  const india = teams.some(n => /^india\b/.test(n)), pak = teams.some(n => /^pakistan\b/.test(n));
  const icc = ICC.test(series) && !NOT_TOP.test(series), league = LEAGUES.test(series) || teams.filter(n => FRANCH.test(n)).length === 2;
  let s;
  if (india && pak) s = 0;                       // India–Pakistan: biggest draw
  else if (india) s = 6;                         // India in it
  else if (/indian premier|\bipl\b/.test(series)) s = 6;
  else if (icc && bigCount >= 1) s = 8;          // ICC event with a big nation
  else if (bigCount === 2) s = 12;               // two big nations
  else if (league) s = 16;                       // famous franchise league
  else if (icc) s = 20;                          // ICC event, two smaller nations
  else if (bigCount === 1) s = 22;
  else s = 40;                                   // associate / minor domestic
  if (second) s += 14;
  if (women) s += 16;
  if (youth) s += 26;
  return s;
}
export const isTestLike = m => /test|first.?class|\bfc\b|multi.?day|\d.?day/.test(low(m.type || m.matchType));
// full rank: T20/T10 first, then ODI, then Tests (slow, one stream is enough)
export function drawRank(m) {
  const t = low(m.type || m.matchType);
  return baseRank(m) + (/t20|t10|hundred/.test(t) ? 0 : /odi|list/.test(t) ? 6 : 14);
}
// a main-market match: always streamed first, YouTube lives listed ahead of time, quota kept for it
export const MAIN_RANK = 22;
export const isMain = m => baseRank(m) <= MAIN_RANK;
