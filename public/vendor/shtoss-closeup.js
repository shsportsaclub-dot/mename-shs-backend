// Toss is a presentation of confirmed scorefeed facts, not an animated guess.
const key = name => String(name || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const tossChoice = choice => {
  const c = String(choice || '').trim();
  return /^(?:bat|batting)(?: first)?$/i.test(c) ? 'bat' :
    /^(?:bowl|bowling|field|fielding)(?: first)?$/i.test(c) ? 'bowl' : null;
};
export function readConfirmedToss(match, info) {
  const team = label => {
    const k=key(label);
    if(!k)return null;
    const options=(match?.teams||[]).filter(t => key(t.name)===k || key(t.short)===k);
    return options.length===1 ? options[0].name : null;
  };
  const winner=team(info?.tossWinner), choice=tossChoice(info?.tossChoice);
  if(winner && choice)return {winner,choice};
  for(const status of [match?.status,info?.status,info?.note]){
    const m=/^(.+?)\s*,?\s+(?:won the toss(?: and)?\s+)?(?:elected|opted|opt|chose|decided) to (bat|bowl|field)(?: first)?[.!]?$/i.exec(String(status||'').trim());
    const w=m&&team(m[1]);
    if(w)return {winner:w,choice:tossChoice(m[2])};
  }
  return null;
}
export const tossInPlay = (match, innings, balls, reportedScore = []) => {
  const progress = s => {
    const t = s?.totals || s || {};
    return ['o','r','w','overs','runs','wickets','balls'].some(k => (parseFloat(t[k]) || 0)>0);
  };
  return !!(match?.ended || balls?.length || [match?.score, innings, reportedScore].some(s =>
    Array.isArray(s) && (s.length>1 || s.some(progress))));
};
export function tossPortraitEligible({matchId,requestId,match,info,innings,balls}) {
  const names = match?.teams?.map(t => key(t?.name)) || [];
  const winner = key(info?.tossWinner);
  return !!(matchId && matchId===requestId && matchId===match?.id && (!info?.id || info.id===matchId) &&
    names.length===2 && names[0] && names[1] && names[0]!==names[1] && winner && names.includes(winner) &&
    tossChoice(info?.tossChoice) && !tossInPlay(match,innings,balls,info?.score));
}
export const tossPortraitModels = count => count>=3 ? [1,2] : count===2 ? [0,1] : null;
export function tossPortraitFov(aspect) {
  return Math.min(64,Math.max(23,2*Math.atan(Math.tan(33*Math.PI/360)/Math.max(.55,aspect))*180/Math.PI));
}
