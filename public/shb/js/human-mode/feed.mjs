// Canonical Human Mode input, not a provider adapter. sequence is a one-based
// monotone delivery record index (including extras), never cricket over.ball.
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const id = value => typeof value === 'string' && value.trim() ? value.trim() : null;
const inning = value => id(value) ?? (count(value) === null ? null : String(value));
const flag = value => typeof value === 'boolean' ? value : null;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function normalizeBallEvent(raw) {
  if (!record(raw)) return null;
  const matchId = id(raw.matchId);
  const inningsId = inning(raw.inningsId);
  const eventId = id(raw.eventId);
  if (!matchId || !inningsId || !eventId) return null;
  const revision = raw.revision == null ? 0 : count(raw.revision);
  if (revision === null) return null;
  const extras = record(raw.extras) ? Object.freeze({
    wide: count(raw.extras.wide), noBall: count(raw.extras.noBall),
    bye: count(raw.extras.bye), legBye: count(raw.extras.legBye),
    penalty: count(raw.extras.penalty),
  }) : null;
  const dismissal = record(raw.dismissal) ? Object.freeze({
    kind: id(raw.dismissal.kind), playerId: id(raw.dismissal.playerId),
    fielderId: id(raw.dismissal.fielderId),
  }) : flag(raw.dismissal);
  return Object.freeze({
    matchId, inningsId, eventId,
    sequence: count(raw.sequence) > 0 ? raw.sequence : null, revision,
    over: count(raw.over), ball: count(raw.ball), runs: count(raw.runs), batRuns: count(raw.batRuns),
    boundary: raw.boundary === 'four' || raw.boundary === 'six' || raw.boundary === false ? raw.boundary : null,
    extras, dismissal, legalDelivery: flag(raw.legalDelivery),
    batterId: id(raw.batterId), nonStrikerId: id(raw.nonStrikerId), bowlerId: id(raw.bowlerId),
  });
}

// The active match/innings are an immutable scope. Construct a new instance for
// a new innings. For a mid-innings join, supply an independently trusted starting cursor.
export function createEventFeed({matchId, inningsId, nextSequence = 1} = {}) {
  const fixture = id(matchId), innings = inning(inningsId);
  if (!fixture || !innings || count(nextSequence) === null || nextSequence < 1)
    throw new TypeError('Exact fixture, innings and positive starting sequence are required');
  const bySequence = new Map(), byId = new Map();
  let next = nextSequence;
  function ingest(raw) {
    const event = normalizeBallEvent(raw);
    if (!event) return {status:'invalid'};
    if (event.matchId !== fixture || event.inningsId !== innings) return {status:'wrong-fixture'};
    const {sequence, eventId, revision} = event;
    if (sequence === null) return {status:'unordered'};
    const old = bySequence.get(sequence);
    if (old && old.eventId !== eventId || byId.has(eventId) && byId.get(eventId) !== sequence)
      return {status:'unordered'};
    if (old) {
      if (revision < old.revision) return {status:'duplicate',event:old};
      if (revision === old.revision)
        return JSON.stringify(event) === JSON.stringify(old) ? {status:'duplicate',event:old} : {status:'unordered'};
      bySequence.set(sequence,event);
      return {status:'correction',event,ready:[]};
    }
    if (sequence < next) return {status:'unordered'};
    bySequence.set(sequence,event);
    byId.set(eventId,sequence);
    if (sequence > next) return {status:'gap',event,ready:[]};
    const ready = [];
    while (bySequence.has(next)) ready.push(bySequence.get(next++));
    return {status:'accepted',event,ready};
  }
  return Object.freeze({ingest});
}
