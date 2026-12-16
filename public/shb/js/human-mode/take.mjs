const idOf = (value, fallback) => typeof value==='string'&&value ? value :
  typeof value?.id==='string'&&value.id ? value.id : fallback;
const word=value=>String(value??'').trim().toLowerCase().replace(/[ _]+/g,'-');
function tracked(evidence){
  const {trace,source,verified}=evidence;
  return verified===true&&typeof source==='string'&&source.trim().length>0&&
    Array.isArray(trace)&&trace.length>=2&&trace.length<=7200&&trace.every((p,i)=>p&&
      Number.isFinite(p.atMs)&&p.atMs>=0&&p.atMs<=30000&&(!i||p.atMs>trace[i-1].atMs)&&
      [p.x,p.y,p.z].every(Number.isFinite));
}
function signature(e){
  const key=String(e.id??e.eventId??e.deliveryId??'');let hash=2166136261;
  for(const c of key)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return hash>>>0;
}
export function planTake(event,{mode='LIVE'}={}){
  if(!event||typeof event!=='object')throw new TypeError('event required');
  if(!['LIVE','REHEARSAL'].includes(mode))throw new TypeError('unsupported mode');
  const facts=event.evidence??{},actors=event.actors??{},cues=[];
  const add=(atMs,phase,actor,action,camera,audio)=>cues.push(Object.freeze({atMs,phase,actor,action,camera,...(audio?{audio}:{})}));
  if(mode==='LIVE'){
    if(!tracked(facts)){add(0,'score','broadcast','show-score','scoreboard');return Object.freeze({event,mode,coverage:'score-only',cues:Object.freeze(cues),durationMs:0});}
    const end=facts.trace.at(-1).atMs;
    add(0,'tracking','ball','measured-trajectory','square');
    if(facts.contactVerified===true||facts.verifiedContact===true){
      const at=facts.contactAtMs;
      if(Number.isFinite(at)&&at>=0&&at<=end)add(at,'contact','ball','measured-contact','square');
    }
    add(end,'score','broadcast','show-score','scoreboard');
    return Object.freeze({event,mode,coverage:'tracked-ball',cues:Object.freeze(cues),durationMs:end});
  }
  const rng=signature(event),boundary=event.boundary===4||event.boundary===6?event.boundary:null;
  const dismissal=word(event.dismissal);
  const bowling=word(facts.bowlingProfile?.kind??facts.bowlingProfile??event.bowlingProfile)||['fast','off-spin','leg-spin'][rng%3];
  const slow=/spin|break|off|leg|orthodox/.test(bowling);
  const shot=word(facts.shotType??event.shotType)||
    (boundary===6?['lofted-drive','pull','slog-sweep'][rng%3]:boundary===4?['cover-drive','late-cut','straight-drive'][rng%3]:'forward-defence');
  const bat=idOf(actors.striker,'striker'),ns=idOf(actors.nonStriker,'non-striker'),bowl=idOf(actors.bowler,'bowler'),keeper=idOf(actors.keeper,'keeper'),fielder=idOf(actors.fielder,'fielder');
  const load=slow?850:1500,plant=load+380,release=plant+180,contact=release+(slow?820:535);
  add(0,'setup',bat,'guard','wide');add(0,'setup',ns,'back-up-ready','wide');
  add(0,'approach',bowl,slow?'walk-in-'+bowling:'run-up-'+bowling,'bowler');
  add(load,'gather',bowl,'gather-'+bowling,'bowler');
  add(plant,'plant',bowl,'front-foot-plant','bowler');
  add(plant,'ready',keeper,'crouch','bowler');
  add(release,'release',bowl,'release-'+bowling,'square','release');
  add(release+170,'recovery',bowl,'follow-through-'+bowling,'square');
  const miss=/^(bowled|lbw|stumped|hit-wicket)$/.test(dismissal);
  if(!miss&&shot!=='leave'&&shot!=='withdraw') add(contact,'contact',bat,shot,'batter','bat-contact');
  else add(contact,'ready',bat,miss?'beaten':shot,'batter');
  const runs=boundary?0:(Number.isInteger(event.batRuns)?event.batRuns:(!event.extras&&!miss&&event.isLegal!==false?event.teamRuns:0));
  const count=Number.isInteger(runs)?Math.max(0,Math.min(4,runs)):0;
  const legs=dismissal==='run-out'?Math.max(1,count):count;
  for(let n=0;n<legs;n++){
    const at=contact+360+n*3050,dir=n%2===0?'opposite':'original';
    add(at,'running',bat,'run-to-'+dir,'wide');add(at,'running',ns,'run-to-'+dir,'wide');
    add(at+2830,'grounding',bat,'ground-bat','crease');add(at+2830,'grounding',ns,'ground-bat','crease');
  }
  if(legs){
    add(contact+360,'chase',fielder,'ground-chase','wide');
    add(contact+1300,'pickup',fielder,'ground-pickup','fielder');
    add(contact+1880,'throw',fielder,'return-throw','fielder');
    add(contact+2820,'receive',keeper,'receive-return','keeper');
  }
  let result=contact+1120+legs*3050;
  if(dismissal){
    const who=dismissal==='caught'||dismissal==='run-out'?fielder:dismissal==='stumped'?keeper:bowl;
    add(result,'dismissal',who,dismissal,dismissal==='run-out'?'crease':'square');result+=520;
  }else if(boundary){
    add(result,'boundary',fielder,boundary===6?'track-over-rope':'chase-to-rope','wide');result+=320;
  }else if(!legs){add(contact+620,'receive',keeper,'rise-and-gather','keeper');}
  add(result,'recover',keeper,'reset-stance','wide');
  add(result+280,'score','broadcast','show-score','scoreboard');
  cues.sort((a,b)=>a.atMs-b.atMs);
  return Object.freeze({event,mode,coverage:'rehearsal',cues:Object.freeze(cues),durationMs:result+280});
}
