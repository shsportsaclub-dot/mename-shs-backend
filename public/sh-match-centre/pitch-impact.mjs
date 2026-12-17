const FORMATS=new Map(Object.entries({TEST:'TEST',ODI:'ODI',T20:'T20',T20I:'T20',T10:'T10',THE_HUNDRED:'THE_HUNDRED',HUNDRED:'THE_HUNDRED','90_BALLS':'90_BALLS',SUPER_6:'SUPER_6'}));
const asId=v=>typeof v==='string'?v.trim():'';
const asTime=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?Date.parse(v):NaN;
const asFormat=v=>FORMATS.get(asId(v).toUpperCase().replace(/[\s-]+/g,'_'))??null;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const max=a=>a.length?Math.max(...a):null;
const min=a=>a.length?Math.min(...a):null;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const verified=x=>x?.verified===true&&Boolean(asId(x.source));
const PITCH_VALUES={soil:new Map([['RED','Red Soil'],['BLACK','Black Soil'],['MIXED','Mixed Soil']]),surface:new Map([['GRASSY','Grassy'],['WET','Wet'],['DRY','Dry'],['BALANCED','Balanced']]),turf:new Map([['NATURAL','Natural Turf'],['ARTIFICIAL','Artificial Turf']])};
const ROLE={
  batter:new Set(['BATTER','BATSMAN','BAT','WICKETKEEPER','WICKET_KEEPER','KEEPER','WK','WK_BATTER','WICKETKEEPER_BATTER','WICKET_KEEPER_BATTER','ALLROUNDER','ALL_ROUNDER','BATTING_ALL_ROUNDER','BOWLING_ALL_ROUNDER','AR']),
  bowler:new Set(['BOWLER','BOWL','ALLROUNDER','ALL_ROUNDER','BATTING_ALL_ROUNDER','BOWLING_ALL_ROUNDER','AR'])
};
const roleKey=v=>asId(v).toUpperCase().replace(/[\s-]+/g,'_');
export const IMPACT_RULES=Object.freeze({days:365,minMatches:3,minBalls:30,maxPicks:3});
export function buildPitchImpact({venueId,format,before,asOf=before,archive=[],confirmedXI=[],pitchEvidence={}}={}){
  const venue=asId(venueId), fmt=asFormat(format), cutoff=asTime(before), evidenceCutoff=asTime(asOf), days=IMPACT_RULES.days;
  const historical=[], knownIds=new Map();
  if(venue&&fmt&&Number.isFinite(cutoff)){
    for(const m of Array.isArray(archive)?archive:[]){
      const id=asId(m?.matchId), ended=asTime(m?.endedAt);
      if(!id||!verified(m)||asId(m.venueId)!==venue||asFormat(m.format)!==fmt||m.completed!==true||!(ended<cutoff))continue;
      knownIds.set(id,knownIds.has(id)?null:{...m,ended});
    }
    historical.push(...[...knownIds.values()].filter(Boolean));
  }
  historical.sort((a,b)=>b.ended-a.ended||asId(a.matchId).localeCompare(asId(b.matchId)));
  const innings=m=>Array.isArray(m.innings)?m.innings.filter(i=>i?.complete===true&&i.isSuperOver===false&&count(i.number)&&i.number>0&&count(i.runs)&&asId(i.teamId)):[];
  const first=[], all=[], defenses=[], chases=[]; let recordMatches=0;
  for(const m of historical){
    const rows=innings(m), unique=rows.filter(i=>rows.filter(j=>i.number===j.number).length===1);
    if(unique.length)recordMatches++;
    const a=unique.find(i=>i.number===1), b=unique.find(i=>i.number===(fmt==='TEST'?4:2));
    if(a)first.push(a.runs);
    for(const i of unique)all.push(i.runs);
    if(!b||m.resultKind!=='WIN'||m.targetAdjusted!==false)continue;
    if(fmt==='TEST'){
      if(asId(m.winnerTeamId)===b.teamId&&count(b.target)&&b.target>0&&b.runs>=b.target)chases.push(b.runs);
    }else if(a&&a.teamId!==b.teamId){
      if(m.winnerTeamId===a.teamId&&a.runs>b.runs)defenses.push(a.runs);
      if(m.winnerTeamId===b.teamId&&b.runs>a.runs)chases.push(b.runs);
    }
  }
  const pitch={};
  for(const key of ['soil','surface','turf']){
    const e=pitchEvidence?.[key], stamp=asTime(e?.observedAt);
    const token=asId(e?.value).toUpperCase().replace(/\s+(?:SOIL|TURF)$/, '');
    const label=PITCH_VALUES[key].get(token);
    if(venue&&verified(e)&&asId(e.venueId)===venue&&label&&stamp<=evidenceCutoff&&(key!=='surface'||asId(e.matchId)&&asId(e.matchId)===asId(pitchEvidence?.matchId))){
      pitch[key]={value:label,source:asId(e.source),observedAt:e.observedAt};
    }
  }
  const recent=historical.filter(m=>m.ended>=cutoff-days*86_400_000);
  const xi=Array.isArray(confirmedXI)?confirmedXI:[];
  const xiIds=new Map();
  for(const p of xi){
    const playerId=asId(p?.playerId);
    if(!playerId||p.confirmed!==true||!asId(p.name))continue;
    xiIds.set(playerId,xiIds.has(playerId)?null:p);
  }
  const players=[...xiIds.values()].filter(Boolean);
  function rank(category){
    const isBat=category==='batter', primary=isBat?'runs':'wickets', ballsKey=isBat?'ballsFaced':'ballsBowled';
    const candidates=[];
    for(const p of players){
      if(!ROLE[category].has(roleKey(p.role)))continue;
      let sample=0,balls=0,total=0;
      for(const m of recent){
        if(!Array.isArray(m.playerStats))continue;
        const rows=m.playerStats.filter(s=>s?.playerId===p.playerId);
        if(rows.length!==1)continue;
        const s=rows[0];
        if(!count(s[primary])||!count(s[ballsKey])||s[ballsKey]===0&&s[primary]===0)continue;
        sample++; balls+=s[ballsKey]; total+=s[primary];
      }
      if(sample<IMPACT_RULES.minMatches||balls<IMPACT_RULES.minBalls)continue;
      candidates.push({playerId:p.playerId,name:asId(p.name),role:asId(p.role),team:asId(p.team),sample,balls,total,perMatch:total/sample});
    }
    // Tied performance shares a rank. IDs only make tied ordering deterministic.
    candidates.sort((a,b)=>b.perMatch-a.perMatch||b.sample-a.sample||a.playerId.localeCompare(b.playerId));
    // Do not choose among a performance tie that crosses the Top 3 cutoff.
    let limit=IMPACT_RULES.maxPicks;
    if(candidates.length>limit){
      const score=candidates[limit-1].perMatch;
      if(candidates[limit].perMatch===score)limit=candidates.findIndex(x=>x.perMatch===score);
    }
    return candidates.slice(0,limit).map((p,i)=>({...p,rank:i&&p.perMatch===candidates[i-1].perMatch?candidates.findIndex(x=>x.perMatch===p.perMatch)+1:i+1}));
  }
  const impactBatters=rank('batter'),impactBowlers=rank('bowler');
  return {venueId:venue||null,format:fmt,sample:{completed:recordMatches,firstInnings:first.length,innings:all.length,defenses:defenses.length,chases:chases.length,recent:recent.length,confirmedXI:players.length,firstDate:historical.at(-1)?.endedAt??null,lastDate:historical[0]?.endedAt??null},
    records:{averageFirstInnings:mean(first),lowestDefended:min(defenses),highestTotal:max(all),highestChase:max(chases)},
    pitch,impactBatters,impactBowlers};
}
