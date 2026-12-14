// A source-backed scale correction, not a face, kit or identity approval.
// Cricket West Indies lists Holder as 6 ft 7 in, equivalent to 200.66 cm.
// https://www.windiescricket.com/players/jason-holder-3425/
export function verifiedBowlerStatureCm(fixtureId, playerId) {
  return fixtureId === 'ykm70b73b6564' && playerId === 'ykp7eda546d6d' ? 200.66 : null;
}
