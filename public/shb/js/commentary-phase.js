const label={tea:'Tea break',lunch:'Lunch break',innings:'Innings break',stumps:'Stumps',drinks:'Drinks break',stopped:'Play stopped',delayed:'Start delayed',live:'Play resumed',result:'Result'};
const clean=x=>typeof x==='string'?x.trim().replace(/\s+/g,' ').slice(0,350):'';
const explicit=[
 ['tea',/^tea(?:\s+(?:break|interval))?(?=$|[ :,-])/i],['lunch',/^lunch(?:\s+(?:break|interval))?(?=$|[ :,-])/i],['innings',/^(?:innings?\s+(?:break|interval)|between innings)\b/i],['drinks',/^drinks(?:\s+break)?(?=$|[ :,-])/i],['stopped',/^(?:rain delay|bad light|play (?:stopped|suspended)|interruption)\b/i],['delayed',/^(?:toss delayed|start delayed|delayed start)\b/i],['live',/^(?:play (?:has )?resum(?:ed|es)|match (?:has )?resum(?:ed|es)|session\s+\d{1,2}\s+in progress|live|in play|play in progress)(?=$|[ :,-])/i]
];
export function providerPhase(m){
 const txt=clean(m?.status)||clean(m?.note),s=txt.replace(/\s*[–—]\s*/g,' - '),day=Number(/\bday\s*(\d{1,2})\b/i.exec(s)?.[1])||null;
 const state=s.replace(/^day\s*\d{1,2}\s*(?:[:,-]|\s)\s*/i,''),make=kind=>({kind,day,label:label[kind],paused:kind!=='result'&&kind!=='live'});
 if(/^(?:day\s*\d{1,2}\s+closed|end of day\b)/i.test(s)||/^(?:stumps\b|close of play\b|end of day\b)/i.test(state))return make('stumps');
 for(const [kind,re] of explicit)if(re.test(state)){
  if(kind==='delayed'&&m?.recordedBall===true)return null;
  return make(kind);
 }
 if(!/\btoss\b|\b(?:will|to) win\b/i.test(s)&&((m?.ended===true&&!/^(?:match not started|scheduled|upcoming|starts?\b)/i.test(s))||/\bwon (?:by|the match)\b|\bmatch (?:drawn|tied|abandoned|completed|concluded)\b|\bno result\b|^(?:drawn|tied|abandoned)\b/i.test(s)))return make('result');
 return null;
}
export function createMatchPhaseTracker(){
 let id='',phase=null,ordinal=0;
 return {update(m,matchId,n=0){
  if(!m||!matchId)return {phase:null,announce:false,ordinal};
  if(id!==matchId){id=matchId;phase=null;ordinal++;}
  const next=providerPhase(m),prev=phase;
  if(!next&&prev?.kind==='delayed'&&m.recordedBall===true){phase=null;ordinal++;return {phase,announce:false,ordinal};}
  if(!next||prev?.kind==='result'||(prev?.kind===next.kind&&(next.kind!=='stumps'||!next.day||next.day===prev.day)&&(next.kind!=='innings'||!n||n===prev.inningsCount)))return {phase,announce:false,ordinal};
  phase={...next,inningsCount:n};ordinal++;
  return {phase,ordinal,announce:next.kind!=='live'||!!prev?.paused||/^play (?:has )?resum(?:ed|es)\b/i.test(clean(m.status))};
 }};
}
export function phaseLine(phase){return ({tea:'The players are taking the tea break.',lunch:'The players are taking the lunch break.',innings:'The innings has ended. It is the innings break.',stumps:'That is stumps for the day.',drinks:'The players are taking a drinks break.',stopped:'Play has been stopped.',delayed:'The start is delayed.',live:'Play has resumed.'})[phase?.kind]||'';}
