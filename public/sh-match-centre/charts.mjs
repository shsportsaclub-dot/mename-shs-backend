const FORMAT_PROFILES = {
  TEST:        { key: 'TEST',        ballsPerOver: 6, maxOvers: null, inningsCount: 4 },
  ODI:         { key: 'ODI',         ballsPerOver: 6, maxOvers: 50,   inningsCount: 2 },
  T20:         { key: 'T20',         ballsPerOver: 6, maxOvers: 20,   inningsCount: 2 },
  T10:         { key: 'T10',         ballsPerOver: 6, maxOvers: 10,   inningsCount: 2 },
  THE_HUNDRED: { key: 'THE_HUNDRED', ballsPerOver: 5, maxOvers: 20,   inningsCount: 2 },
  '90_BALLS':  { key: '90_BALLS',    ballsPerOver: 6, maxOvers: 15,   inningsCount: 2 },
  SUPER_6:     { key: 'SUPER_6',     ballsPerOver: 6, maxOvers: 5,    inningsCount: 2 },
  SUPER_OVER:  { key: 'SUPER_OVER',  ballsPerOver: 6, maxOvers: 1,    inningsCount: 2 }
};

const BOWLER_CREDITED_DISMISSALS = new Set([
  'bowled',
  'caught',
  'caught and bowled',
  'c & b',
  'c&b',
  'lbw',
  'leg before wicket',
  'stumped',
  'hit wicket',
  'hit-wicket',
  'hitwicket'
]);

const KNOWN_TEAM_DISMISSALS = new Set([
  ...BOWLER_CREDITED_DISMISSALS,
  'run out',
  'runout',
  'retired hurt',
  'retired out',
  'retired',
  'obstructing the field',
  'timed out',
  'handled the ball',
  'hit the ball twice'
]);

export function resolveFormatProfile(rawType = '') {
  const t = String(rawType || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!t) return FORMAT_PROFILES.T20;
  if (t.includes('TEST') || t.includes('FIRST_CLASS') || t.includes('4_DAY') || t.includes('5_DAY')) return FORMAT_PROFILES.TEST;
  if (t.includes('ODI') || t.includes('ONE_DAY') || t.includes('LIST_A') || t.includes('50')) return FORMAT_PROFILES.ODI;
  if (t.includes('HUNDRED') || t === '100') return FORMAT_PROFILES.THE_HUNDRED;
  if (t.includes('90_BALL') || t.includes('90BALL')) return FORMAT_PROFILES['90_BALLS'];
  if (t.includes('T10') || t.includes('10_OVER')) return FORMAT_PROFILES.T10;
  if (t.includes('SUPER_6') || t.includes('SUPER6') || t.includes('SIXES')) return FORMAT_PROFILES.SUPER_6;
  if (t.includes('SUPER_OVER') || t.includes('SUPEROVER')) return FORMAT_PROFILES.SUPER_OVER;
  return FORMAT_PROFILES.T20;
}

export function classifyBallRecord(row, journalDerived = false) {
  if (!row || typeof row !== 'object') return { valid: false, isProviderBall: false, isDerivedBall: false };
  const srcType = String(row.sourceType || row.type || '').toLowerCase();
  if (srcType.includes('score observation') || srcType.includes('score-update') || srcType.includes('score_update')) {
    return { valid: false, isProviderBall: false, isDerivedBall: false };
  }
  if (row.inning == null || row.over == null || row.ball == null) {
    return { valid: false, isProviderBall: false, isDerivedBall: false };
  }
  const hasProviderId = row.id != null && String(row.id).trim() !== '';
  const hasOnlyDerivedKey = !hasProviderId && typeof row._key === 'string' && row._key.length > 0;
  const isProviderBall = hasProviderId && !journalDerived && srcType !== 'derived';
  const isDerivedBall = !isProviderBall && (hasOnlyDerivedKey || journalDerived || srcType === 'derived');
  return { valid: true, isProviderBall, isDerivedBall };
}

export function classifyRoundContext(row) {
  const stage = String(row?.stage || row?.phase || '').trim().toLowerCase();
  const inningStr = String(row?.inning ?? row?.innings ?? row?.scoreboard ?? '').trim().toLowerCase();
  const isSuperOver =
    stage === 'super_over' ||
    stage === 'super-over' ||
    stage === 'superover' ||
    /super\s*over/i.test(inningStr);

  if (isSuperOver) {
    let soRound = Number(row?.superOverRound ?? row?.soRound ?? 0);
    if (!Number.isInteger(soRound) || soRound < 1) {
      const m = inningStr.match(/super\s*over\s*(\d+)/i);
      soRound = m ? Number(m[1]) : 1;
    }
    return { bucket: 'SUPER_OVER', superOverRound: soRound };
  }
  return { bucket: 'REGULAR', superOverRound: 0 };
}

export function extractInningSlot(rawInning, isSuperOver = false) {
  if (typeof rawInning === 'number' && Number.isInteger(rawInning) && rawInning > 0) return rawInning;
  const s = String(rawInning ?? '').trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (n > 0) return n;
  }
  const cleaned = isSuperOver ? s.replace(/super\s*over\s*\d*/ig, '').trim() : s;
  const innMatch = cleaned.match(/(?:innings?|inn)\s*(\d+)\s*$/i) || cleaned.match(/(\d+)\s*(?:st|nd|rd|th)?\s*(?:innings?|inn)/i);
  if (innMatch) return Number(innMatch[1]);
  return null;
}

function extractTeamPrefix(rawInning) {
  return String(rawInning ?? '')
    .replace(/super\s*over\s*\d*/ig, '')
    .replace(/(?:innings?|inn)\s*\d*\s*$/ig, '')
    .trim()
    .toLowerCase();
}

function getBallRevision(row) {
  const raw = row?.revision ?? row?.rev ?? row?.version ?? row?.updatedAt ?? row?.ts ?? null;
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function parseOversToBalls(oVal, ballsPerOver) {
  if (oVal == null || oVal === '') return { valid: false, totalBalls: 0, invalidBallPos: false };
  const str = String(oVal).trim();
  if (!/^\d+(\.\d+)?$/.test(str)) return { valid: false, totalBalls: 0, invalidBallPos: true };
  const [ovPart, ballPart] = str.split('.');
  const completedOvers = Number(ovPart);
  if (!Number.isInteger(completedOvers) || completedOvers < 0) return { valid: false, totalBalls: 0, invalidBallPos: true };
  if (ballPart == null) return { valid: true, totalBalls: completedOvers * ballsPerOver, invalidBallPos: false };
  const remBalls = Number(ballPart);
  if (!Number.isInteger(remBalls) || remBalls < 0 || remBalls >= ballsPerOver) {
    return { valid: false, totalBalls: 0, invalidBallPos: true };
  }
  return { valid: true, totalBalls: completedOvers * ballsPerOver + remBalls, invalidBallPos: false };
}

function calcRRR(runs, target, ballsBowled, maxOvers, ballsPerOver) {
  if (runs == null || target == null || maxOvers == null || !Number.isFinite(target) || target <= 0) return null;
  const totalMaxBalls = maxOvers * ballsPerOver;
  const ballsRemaining = totalMaxBalls - ballsBowled;
  const runsNeeded = target - runs;
  if (runsNeeded <= 0) return 0;
  if (ballsRemaining <= 0) return null;
  return Number(((runsNeeded / ballsRemaining) * ballsPerOver).toFixed(2));
}

function getBallRuns(b) {
  if (typeof b.runs === 'number' && Number.isFinite(b.runs)) return b.runs;
  if (typeof b.r === 'number' && Number.isFinite(b.r)) return b.r;
  const bat = Number(b.batsmanRuns ?? b.runsBat ?? 0) || 0;
  const ext = Number(b.extras ?? b.extraRuns ?? 0) || 0;
  return bat + ext;
}

function getExtraType(b) {
  return String(b.xtype ?? b.extraType ?? '').trim().toLowerCase();
}

function isLegalDelivery(b) {
  if (b.legal === false) return false;
  if (b.wide || b.noball || b.noBall || b.wd || b.nb) return false;
  const extType = getExtraType(b);
  if (extType === 'wide' || extType === 'w' || extType === 'wd' || extType === 'noball' || extType === 'no-ball' || extType === 'nb') return false;
  return true;
}

function getRawDismissalKind(b) {
  return String(b.kind ?? b.wicketType ?? b.dismissal ?? '').trim().toLowerCase();
}

function isWicketDelivery(b) {
  if (b.wicket === false || b.isWicket === false || b.w === 0 || b.w === false) return false;
  if (b.wicket === true || b.isWicket === true || b.w === 1 || b.w === true) return true;
  if (b.playerOut != null && String(b.playerOut).trim() !== '') return true;
  const rawKind = getRawDismissalKind(b);
  return KNOWN_TEAM_DISMISSALS.has(rawKind);
}

function isBowlerConcededRuns(b) {
  const extType = getExtraType(b);
  return extType !== 'lb' && extType !== 'legbye' && extType !== 'leg-bye' && extType !== 'b' && extType !== 'bye';
}

function isBowlerCreditedWicket(b) {
  if (!isWicketDelivery(b)) return false;
  const wt = getRawDismissalKind(b);
  return BOWLER_CREDITED_DISMISSALS.has(wt);
}

function extractBowlerInfo(b) {
  const raw = b.bowler ?? b.bowlerName ?? null;
  if (!raw) return { id: null, name: 'Unknown Bowler' };
  if (typeof raw === 'string') return { id: null, name: raw.trim() || 'Unknown Bowler' };
  return {
    id: raw.id != null ? String(raw.id) : null,
    name: String(raw.name || raw.fullName || 'Unknown Bowler').trim()
  };
}

function extractPitchZone(b) {
  const length = b.lengthZone ?? b.length ?? b.pitchLength ?? b.deliveryLength ?? null;
  const line = b.lineZone ?? b.line ?? b.pitchLine ?? null;
  const zone = b.zone ?? b.wagonZone ?? b.pitchZone ?? null;
  const cleanL = length ? String(length).trim().toLowerCase() : null;
  const cleanLine = line ? String(line).trim().toLowerCase() : null;
  const cleanZ = zone != null ? String(zone).trim() : null;
  if (!cleanL && !cleanLine && !cleanZ) return null;
  return {
    length: cleanL,
    line: cleanLine,
    zone: cleanZ,
    label: [cleanL, cleanLine, cleanZ].filter(Boolean).join(' / ')
  };
}

export function buildJournalDerivedViews(journal) {
  if (!journal || typeof journal !== 'object') {
    return {
      ok: false,
      format: FORMAT_PROFILES.T20,
      scorecard: { list: [], superOverRounds: {} },
      charts: { manhattan: [], worm: [], runRate: [], comparison: { overByOver: [], ballByBall: [] }, superOverRounds: {} },
      counts: { providerBalls: 0, derivedBalls: 0, excludedRows: 0, revisedBalls: 0, staleRevisionsIgnored: 0 }
    };
  }

  const profile = resolveFormatProfile(journal.type || journal.mi?.matchType || journal.sc?.matchType);
  const rawBalls = Array.isArray(journal.balls) ? journal.balls : [];
  const rawScores = Array.isArray(journal.score) ? journal.score : [];
  const matchId = String(journal.id || 'match');

  const teamSlotByName = new Map();
  for (const s of rawScores) {
    if (!s || s.inning == null) continue;
    const rCtx = classifyRoundContext(s);
    if (rCtx.bucket === 'REGULAR') {
      const slot = extractInningSlot(s.inning, false);
      const team = extractTeamPrefix(s.inning);

if (slot && team && !teamSlotByName.has(team)) teamSlotByName.set(team, slot);
}
}
const miTeams = Array.isArray(journal.mi?.teams) ? journal.mi.teams : [];
miTeams.forEach((t, idx) => {
const norm = String(t || '').trim().toLowerCase();
if (norm && !teamSlotByName.has(norm)) teamSlotByName.set(norm, idx + 1);
});
const roundBallSlots = new Map();
for (const row of rawBalls) {
const cls = classifyBallRecord(row, !!journal.derived);
if (!cls.valid) continue;
const rCtx = classifyRoundContext(row);
const rKey = rCtx.bucket + '::' + rCtx.superOverRound;
if (!roundBallSlots.has(rKey)) roundBallSlots.set(rKey, new Set());
const slot = extractInningSlot(row.inning ?? row.innings ?? row.scoreboard, rCtx.bucket === 'SUPER_OVER');
if (slot) roundBallSlots.get(rKey).add(slot);
}
const roundScoreOrder = new Map();
for (const s of rawScores) {
if (!s || s.inning == null) continue;
const rCtx = classifyRoundContext(s);
const rKey = rCtx.bucket + '::' + rCtx.superOverRound;
if (!roundScoreOrder.has(rKey)) roundScoreOrder.set(rKey, []);
const arr = roundScoreOrder.get(rKey);
const norm = String(s.inning).trim().toLowerCase();
if (!arr.includes(norm)) arr.push(norm);
}
const grouped = new Map();
function ensureGroup(bucket, superOverRound, slot, label) {
const gKey = bucket + '::' + superOverRound + '::' + slot;
if (!grouped.has(gKey)) {
grouped.set(gKey, {
key: gKey,
inningNumber: slot,
inning: label || ('Inning ' + slot),
bucket,
superOverRound,
balls: [],
scores: []
});
} else if (label && /^Inning\s+\d+$/i.test(grouped.get(gKey).inning) && !/^\d+$/.test(String(label).trim())) {
grouped.get(gKey).inning = label;
}
return grouped.get(gKey);
}
for (const s of rawScores) {
if (!s || s.inning == null) continue;
const rCtx = classifyRoundContext(s);
const rKey = rCtx.bucket + '::' + rCtx.superOverRound;
let slot = Number.isInteger(s.inningNumber) && s.inningNumber > 0 ? s.inningNumber : extractInningSlot(s.inning, rCtx.bucket === 'SUPER_OVER');
if (!slot) {
const team = extractTeamPrefix(s.inning);
if (team && teamSlotByName.has(team)) slot = teamSlotByName.get(team);
}
if (!slot) {
const ballSlots = [...(roundBallSlots.get(rKey) || [])];
const orderList = roundScoreOrder.get(rKey) || [];
const idx = orderList.indexOf(String(s.inning).trim().toLowerCase());
if (ballSlots.length === 1 && orderList.length === 1) slot = ballSlots[0];
else slot = (idx >= 0 ? idx + 1 : 1);
}
const grp = ensureGroup(rCtx.bucket, rCtx.superOverRound, slot, String(s.inning).trim());
grp.scores.push(s);
}
let excludedRows = 0;
let revisedBalls = 0;
let staleRevisionsIgnored = 0;
const dedupedBalls = new Map();
for (let i = 0; i < rawBalls.length; i++) {
const row = rawBalls[i];
const cls = classifyBallRecord(row, !!journal.derived);
if (!cls.valid) {
excludedRows++;
continue;
}
const rCtx = classifyRoundContext(row);
const rawInn = row.inning ?? row.innings ?? row.scoreboard;
const slot = extractInningSlot(rawInn, rCtx.bucket === 'SUPER_OVER') || 1;
const srcTag = cls.isProviderBall ? 'provider' : 'derived';
const identity = row.id != null ? 'id:' + String(row.id) : (row._key ? 'key:' + String(row._key) : 'pos:' + row.over + ':' + row.ball);
const dedupeKey = [matchId, rCtx.bucket, rCtx.superOverRound, slot, srcTag, identity].join('|');
const incomingRev = getBallRevision(row);
if (dedupedBalls.has(dedupeKey)) {
const existing = dedupedBalls.get(dedupeKey);
if (incomingRev != null && existing.rev != null && incomingRev < existing.rev) {
staleRevisionsIgnored++;
continue;
}
revisedBalls++;
}
dedupedBalls.set(dedupeKey, { row, cls, rCtx, slot, rawInn, rev: incomingRev });
}
let providerBalls = 0;
let derivedBalls = 0;
for (const { row, cls, rCtx, slot, rawInn } of dedupedBalls.values()) {
if (cls.isProviderBall) providerBalls++;
else if (cls.isDerivedBall) derivedBalls++;
const label = typeof rawInn === 'string' && !/^\d+$/.test(rawInn.trim()) ? rawInn.trim() : null;
const grp = ensureGroup(rCtx.bucket, rCtx.superOverRound, slot, label);
grp.balls.push({ ...row, _isProviderBall: cls.isProviderBall, _isDerivedBall: cls.isDerivedBall });
}
const scorecardObj = { list: [], superOverRounds: {} };
const manhattan = [];
const worm = [];
const runRate = [];
const superOverRounds = {};
const sortedGroups = [...grouped.values()].sort((a, b) => {
if (a.bucket !== b.bucket) return a.bucket === 'REGULAR' ? -1 : 1;
if (a.superOverRound !== b.superOverRound) return a.superOverRound - b.superOverRound;
return a.inningNumber - b.inningNumber;
});
for (const grp of sortedGroups) {
const effectiveProfile = grp.bucket === 'SUPER_OVER' ? FORMAT_PROFILES.SUPER_OVER : profile;
const effBpo = effectiveProfile.ballsPerOver;
const effMaxOvers = effectiveProfile.maxOvers;
const latestSnap = grp.scores.length ? grp.scores[grp.scores.length - 1] : null;
const confirmedRuns = latestSnap && latestSnap.r != null && Number.isFinite(Number(latestSnap.r)) ? Number(latestSnap.r) : null;
const confirmedWickets = latestSnap && latestSnap.w != null && Number.isFinite(Number(latestSnap.w)) ? Number(latestSnap.w) : null;
const confirmedOvers = latestSnap && latestSnap.o != null ? String(latestSnap.o) : null;
const confirmedTarget = latestSnap && latestSnap.target != null && Number.isFinite(Number(latestSnap.target)) && Number(latestSnap.target) > 0
? Number(latestSnap.target)
: null;
let ballSumRuns = 0;
let ballSumWickets = 0;
let invalidBallDetected = false;
const overMap = new Map();
const bowlerMap = new Map();
const ballTimeline = [];
const seenLegalStageKeys = new Set();
let runningR = 0;
let runningW = 0;
let runningLegalBalls = 0;
let timelineGapOrDuplicate = false;
for (const b of grp.balls) {
const ovZero = Number(b.over);
const ballPos = Number(b.ball);
const isBallInvalid = !Number.isInteger(ovZero) || ovZero < 0 || !Number.isInteger(ballPos) || ballPos < 1 || ballPos > effBpo;
if (isBallInvalid) invalidBallDetected = true;
const chartOver = Number.isInteger(ovZero) && ovZero >= 0 ? ovZero + 1 : null;
const runs = getBallRuns(b);
const wkt = isWicketDelivery(b) ? 1 : 0;
const legal = isLegalDelivery(b);
const bowlerRuns = isBowlerConcededRuns(b) ? runs : 0;
const bowlerWkt = isBowlerCreditedWicket(b) ? 1 : 0;
const bowler = extractBowlerInfo(b);
const pitchZone = extractPitchZone(b);
ballSumRuns += runs;
ballSumWickets += wkt;
if (!isBallInvalid && !invalidBallDetected) {
runningR += runs;
runningW += wkt;
const stageKey = chartOver + '.' + ballPos;
let isDuplicateSlot = false;
if (legal) {
runningLegalBalls += 1;
const expectedLegalBalls = ovZero * effBpo + ballPos;
if (seenLegalStageKeys.has(stageKey)) {
isDuplicateSlot = true;
timelineGapOrDuplicate = true;
} else {
seenLegalStageKeys.add(stageKey);
}
if (runningLegalBalls !== expectedLegalBalls) {
timelineGapOrDuplicate = true;
}
}
const crrAtBall = runningLegalBalls > 0 ? Number(((runningR / runningLegalBalls) * effBpo).toFixed(2)) : null;
const rrrAtBall = confirmedTarget != null ? calcRRR(runningR, confirmedTarget, runningLegalBalls, effMaxOvers, effBpo) : null;
const verifiedStage = legal && !isDuplicateSlot && !timelineGapOrDuplicate;
ballTimeline.push({
id: b.id != null ? String(b.id) : (b._key ? String(b._key) : null),
over: chartOver,
ball: ballPos,
legal,
verifiedStage,
stageKey,
legalBalls: runningLegalBalls,
runs,
wicket: wkt,
cumulativeRuns: runningR,
cumulativeWickets: runningW,
crr: crrAtBall,
rrr: rrrAtBall,
bowler: bowler.name,
pitchZone
});
}
if (chartOver != null) {
if (!overMap.has(chartOver)) {
overMap.set(chartOver, {
over: chartOver,
runs: 0,
wickets: 0,
legalBalls: 0,
legalBallPositions: new Set(),
duplicateBallSlot: false,
cumulativeRuns: null,
cumulativeWickets: null,
crr: null,
rrr: null,
bowlers: [],
zones: {},
hasInvalidBall: false
});
}
const ovEntry = overMap.get(chartOver);
ovEntry.runs += runs;
ovEntry.wickets += wkt;
if (legal) {
ovEntry.legalBalls += 1;
if (ovEntry.legalBallPositions.has(ballPos)) {
ovEntry.duplicateBallSlot = true;
} else {
ovEntry.legalBallPositions.add(ballPos);
}
}
if (bowler.name && !ovEntry.bowlers.includes(bowler.name)) ovEntry.bowlers.push(bowler.name);
if (pitchZone?.label) {
ovEntry.zones[pitchZone.label] = (ovEntry.zones[pitchZone.label] || 0) + 1;
}
if (isBallInvalid) ovEntry.hasInvalidBall = true;
}
if (!bowlerMap.has(bowler.name)) {
bowlerMap.set(bowler.name, { name: bowler.name, id: bowler.id, balls: 0, runs: 0, wickets: 0, overs: [], zones: {} });
}
const bStat = bowlerMap.get(bowler.name);
if (legal) bStat.balls += 1;
bStat.runs += bowlerRuns;
bStat.wickets += bowlerWkt;
if (chartOver != null && !bStat.overs.includes(chartOver)) bStat.overs.push(chartOver);
if (pitchZone?.label) {
bStat.zones[pitchZone.label] = (bStat.zones[pitchZone.label] || 0) + 1;
}
}
const sortedOvers = [...overMap.values()].sort((a, b) => a.over - b.over);
let ovCumR = 0;
let ovCumW = 0;
let ovCumLegalBalls = 0;
let prevOverNum = 0;
let priorDataGap = false;
for (const ovEntry of sortedOvers) {
if (ovEntry.hasInvalidBall || invalidBallDetected) {
ovEntry.cumulativeRuns = null;
ovEntry.cumulativeWickets = null;
ovEntry.crr = null;
ovEntry.rrr = null;
} else {
if (ovEntry.over !== prevOverNum + 1) {
priorDataGap = true;
}
ovCumR += ovEntry.runs;
ovCumW += ovEntry.wickets;
ovCumLegalBalls += ovEntry.legalBalls;
ovEntry.cumulativeRuns = ovCumR;
ovEntry.cumulativeWickets = ovCumW;
ovEntry.crr = ovCumLegalBalls > 0 ? Number(((ovCumR / ovCumLegalBalls) * effBpo).toFixed(2)) : null;
const isCompleteUniqueOver =
!ovEntry.duplicateBallSlot &&
ovEntry.legalBallPositions.size === effBpo &&
ovEntry.legalBalls === effBpo;
const expectedCumLegalBalls = ovEntry.over * effBpo;
const isContiguousSeries = !priorDataGap && ovCumLegalBalls === expectedCumLegalBalls;
ovEntry.rrr = (isCompleteUniqueOver && isContiguousSeries && confirmedTarget != null)
? calcRRR(ovCumR, confirmedTarget, ovCumLegalBalls, effMaxOvers, effBpo)
: null;
if (!isCompleteUniqueOver) {
priorDataGap = true;
}
prevOverNum = ovEntry.over;
}
}
const sanitizedOvers = sortedOvers.map(({ legalBallPositions, duplicateBallSlot, ...rest }) => rest);
const reconciledDelta = confirmedRuns != null ? confirmedRuns - ballSumRuns : 0;
let rrr = null;
if (!invalidBallDetected && latestSnap && confirmedRuns != null && confirmedTarget != null && effMaxOvers != null) {
const parsedO = parseOversToBalls(confirmedOvers, effBpo);
if (parsedO.valid && !parsedO.invalidBallPos) {
rrr = calcRRR(confirmedRuns, confirmedTarget, parsedO.totalBalls, effMaxOvers, effBpo);
}
}
const entry = {
key: grp.key,
inningNumber: grp.inningNumber,
inning: grp.inning,
bucket: grp.bucket,
superOverRound: grp.superOverRound,
format: effectiveProfile.key,
ballsPerOver: effBpo,
maxOvers: effMaxOvers,
confirmed: { inning: latestSnap?.inning ?? grp.inning, runs: confirmedRuns, wickets: confirmedWickets, overs: confirmedOvers, target: confirmedTarget },
ballTotals: { runs: ballSumRuns, wickets: ballSumWickets, count: grp.balls.length, reconciledDelta },
invalidBallDetected,
rrr,
overs: sanitizedOvers,
ballTimeline,
bowlers: [...bowlerMap.values()]
};
scorecardObj.list.push(entry);
const chartBlock = {
inningNumber: grp.inningNumber,
inning: grp.inning,
bucket: grp.bucket,
superOverRound: grp.superOverRound,
rrr,
confirmed: entry.confirmed,
ballTotals: entry.ballTotals,
reconciledDelta,
bars: sanitizedOvers.map(o => ({ over: o.over, runs: o.runs, wickets: o.wickets, bowlers: o.bowlers, zones: o.zones })),
points: sanitizedOvers.map(o => ({ over: o.over, legalBalls: (o.over-1)*effBpo + o.legalBalls, runs: o.cumulativeRuns, wickets: o.cumulativeWickets, wicketCount:o.wickets, crr: o.crr, rrr: o.rrr }))
};
if (grp.bucket === 'REGULAR') {
scorecardObj['innings' + grp.inningNumber] = entry;
manhattan.push({ inningNumber: grp.inningNumber, inning: grp.inning, bars: chartBlock.bars, reconciledDelta });
worm.push({ inningNumber: grp.inningNumber, inning: grp.inning, points: chartBlock.points, confirmed: entry.confirmed, reconciledDelta });
runRate.push({ inningNumber: grp.inningNumber, inning: grp.inning, rrr, points: sanitizedOvers.map(o => ({ over: o.over, crr: o.crr, rrr: o.rrr })) });
} else {
const rKey = String(grp.superOverRound || 1);
if (!superOverRounds[rKey]) superOverRounds[rKey] = { round: Number(rKey), innings: [] };
superOverRounds[rKey].innings.push(chartBlock);
if (!scorecardObj.superOverRounds[rKey]) scorecardObj.superOverRounds[rKey] = {};
scorecardObj.superOverRounds[rKey]['innings' + grp.inningNumber] = entry;
}
}
const inn1 = scorecardObj.innings1 || null;
const inn2 = scorecardObj.innings2 || null;
const overByOverComparison = [];
const ballByBallComparison = [];
if (inn1 || inn2) {
const maxOv = Math.max(
inn1?.overs?.at(-1)?.over || 0,
inn2?.overs?.at(-1)?.over || 0
);
const inn1OvMap = new Map((inn1?.overs || []).map(o => [o.over, o]));
const inn2OvMap = new Map((inn2?.overs || []).map(o => [o.over, o]));
for (let ov = 1; ov <= maxOv; ov++) {
const o1 = inn1OvMap.get(ov) || null;
const o2 = inn2OvMap.get(ov) || null;
overByOverComparison.push({
over: ov,
innings1: o1 ? {
runs: o1.cumulativeRuns,
wickets: o1.cumulativeWickets,
overRuns: o1.runs,
crr: o1.crr,
bowlers: o1.bowlers,
zones: o1.zones
} : null,
innings2: o2 ? {
runs: o2.cumulativeRuns,
wickets: o2.cumulativeWickets,
overRuns: o2.runs,
crr: o2.crr,
rrr: o2.rrr,
bowlers: o2.bowlers,
zones: o2.zones
} : null,
runsDiffAtStage: (o1?.cumulativeRuns != null && o2?.cumulativeRuns != null) ? (o2.cumulativeRuns - o1.cumulativeRuns) : null
});
}
// Only include verified contiguous legal delivery stages (exclude duplicate slots or post-gap checkpoints)
const inn1VerifiedMap = new Map((inn1?.ballTimeline || []).filter(b => b.verifiedStage).map(b => [b.stageKey, b]));
const inn2VerifiedMap = new Map((inn2?.ballTimeline || []).filter(b => b.verifiedStage).map(b => [b.stageKey, b]));
const allStageKeys = [...new Set([...inn1VerifiedMap.keys(), ...inn2VerifiedMap.keys()])].sort((a, b) => {
const [ao, ab] = a.split('.').map(Number);
const [bo, bb] = b.split('.').map(Number);
return ao !== bo ? ao - bo : ab - bb;
});
for (const sk of allStageKeys) {
const b1 = inn1VerifiedMap.get(sk) || null;
const b2 = inn2VerifiedMap.get(sk) || null;
ballByBallComparison.push({
stage: sk,
innings1: b1 ? {
id: b1.id,
runs: b1.cumulativeRuns,
wickets: b1.cumulativeWickets,
crr: b1.crr,
bowler: b1.bowler,
pitchZone: b1.pitchZone
} : null,
innings2: b2 ? {
id: b2.id,
runs: b2.cumulativeRuns,
wickets: b2.cumulativeWickets,
crr: b2.crr,
rrr: b2.rrr,
bowler: b2.bowler,
pitchZone: b2.pitchZone
} : null
});
}
}
return {
ok: true,
format: profile,
scorecard: scorecardObj,
charts: {
manhattan,
worm,
runRate,
comparison: {
overByOver: overByOverComparison,
ballByBall: ballByBallComparison
},
superOverRounds
},
counts: { providerBalls, derivedBalls, excludedRows, revisedBalls, staleRevisionsIgnored }
};
}
function extractValidatedJournal(rawResponse, expectedMatchId) {
if (!rawResponse || typeof rawResponse !== 'object') {
throw new Error('INVALID_JOURNAL_PAYLOAD');
}
if (rawResponse.ok === false) {
throw new Error(rawResponse.error || 'JOURNAL_API_ERROR');
}
// Support /api/match-journal envelope ({ ok: true, journal: {...} }) or direct journal object
const journal = ('journal' in rawResponse) ? rawResponse.journal : rawResponse;
if (!journal || typeof journal !== 'object') {
throw new Error('EMPTY_JOURNAL_PAYLOAD');
}
const jId = journal.id != null ? String(journal.id).trim() : '';
if (!jId || jId !== expectedMatchId) {
throw new Error('MATCH_ID_MISMATCH');
}
if (!Array.isArray(journal.balls) && !Array.isArray(journal.score)) {
throw new Error('MALFORMED_JOURNAL_STRUCTURE');
}
return journal;
}
// Isolated Journal Fetch Manager with Generation Tokens & Promise.race Hard Deadline
export function createJournalSyncManager({
fetcher,
baseDelayMs = 4000,
maxDelayMs = 60000,
timeoutMs = 8000,
onStateChange = () => {}
}) {
let activeMatchId = null;
let requestToken = 0;
let activeController = null;
let retryTimer = null;
let attempt = 0;
let lastGoodMatchId = null;
let lastGoodView = null;
function emit(token, patch) {
if (token !== requestToken) return;
onStateChange({
matchId: activeMatchId,
token,
view: lastGoodMatchId === activeMatchId ? lastGoodView : null,
...patch
});
}
function clearPending() {
if (retryTimer) {
clearTimeout(retryTimer);
retryTimer = null;
}
if (activeController) {
activeController.abort();
activeController = null;
}
}
async function pollOnce(targetMatchId, token) {
if (!targetMatchId || targetMatchId !== activeMatchId || token !== requestToken) return;
if (activeController) activeController.abort();
const controller = new AbortController();
activeController = controller;
let deadlineTimer = null;
const deadlinePromise = new Promise((_, reject) => {
deadlineTimer = setTimeout(() => {
try {
controller.abort(new Error('JOURNAL_TIMEOUT'));
} catch {}
reject(new Error('JOURNAL_TIMEOUT'));
}, timeoutMs);
});
try {
const fetchPromise = Promise.resolve().then(() =>
fetcher(targetMatchId, { signal: controller.signal, token })
);
const rawResponse = await Promise.race([fetchPromise, deadlinePromise]);
clearTimeout(deadlineTimer);
// Ignore late resolution if match or generation token changed
if (targetMatchId !== activeMatchId || token !== requestToken) return;
const journal = extractValidatedJournal(rawResponse, targetMatchId);
const view = buildJournalDerivedViews(journal);
lastGoodMatchId = targetMatchId;
lastGoodView = view;
attempt = 0;
emit(token, {
status: 'ok',
stale: false,
statusLabel: null,
nextRetryMs: baseDelayMs,
view
});
if (targetMatchId === activeMatchId && token === requestToken) {
retryTimer = setTimeout(() => pollOnce(targetMatchId, token), baseDelayMs);
}
} catch (err) {
clearTimeout(deadlineTimer);
// Ignore errors/retries from stale generation tokens or old matches
if (targetMatchId !== activeMatchId || token !== requestToken) return;
attempt += 1;
const backoffMs = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
const hasCachedForMatch = lastGoodMatchId === targetMatchId && lastGoodView != null;
emit(token, {
status: 'delayed',
stale: hasCachedForMatch,
statusLabel: hasCachedForMatch ? 'అప్‌డేట్ ఆలస్యం' : null,
error: err?.message || 'FETCH_FAILED',
nextRetryMs: backoffMs,
view: hasCachedForMatch ? lastGoodView : null
});
if (targetMatchId === activeMatchId && token === requestToken) {
retryTimer = setTimeout(() => pollOnce(targetMatchId, token), backoffMs);
}
}
}
function setMatch(nextMatchId) {
const normalized = nextMatchId ? String(nextMatchId).trim() : null;
clearPending();
requestToken += 1;
const token = requestToken;
activeMatchId = normalized;
attempt = 0;
if (lastGoodMatchId !== normalized) {
lastGoodMatchId = null;
lastGoodView = null;
}
if (!normalized) {
emit(token, { status: 'idle', stale: false, statusLabel: null, nextRetryMs: null, view: null });
return token;
}
emit(token, { status: 'loading', stale: false, statusLabel: null, nextRetryMs: null, view: null });
pollOnce(normalized, token);
return token;
}
function stop() {
clearPending();
requestToken += 1;
activeMatchId = null;
}
return {
setMatch,
stop,
getCurrentView: () => (lastGoodMatchId === activeMatchId ? lastGoodView : null)
};
}