const plays=new Set(['dot','runs','four','six','wicket','wide','no-ball','bye','leg-bye']);
const phases=new Set(['toss','innings-start','innings-break','tea','lunch','drinks','stumps','rain','resumed','result','delay','bad-light']);
const shots={'cover drive':'Batting_Cover_Drive','straight drive':'Batting_Straight_Drive','on drive':'Batting_On_Drive',pull:'Batting_Pull',cut:'Batting_Cut',sweep:'Batting_Sweep','reverse sweep':'Batting_Reverse_Sweep','front foot defence':'Batting_Front_Foot_Defence','back foot defence':'Batting_Back_Foot_Defence',glance:'Batting_Glance',duck:'Batting_Duck',leave:'Batting_Leave'};
const officials={four:'Umpire_Four',six:'Umpire_Six',wide:'Umpire_Wide','no-ball':'Umpire_No_Ball',bye:'Umpire_Bye','leg-bye':'Umpire_Leg_Bye'};
const dismissals=new Set(['bowled','caught','caught behind','caught and bowled','lbw','stumped','run out','hit wicket','obstructing the field','hit the ball twice','timed out']);
const zones=new Set(['slip','gully','third-man','fine-leg','point','cover','extra-cover','mid-off','mid-on','mid-wicket','square-leg','deep-cover','long-on','long-off','straight','behind']);
const clean=(x,n=120)=>typeof x==='string'?x.replace(/[<>\u0000-\u001f]/g,' ').trim().slice(0,n):'';
const key=x=>clean(x,60).toLowerCase().replace(/[_-]/g,' ').replace(/\s+/g,' ');
const dash=x=>key(x).replace(/ /g,'-');
function bowling(x){
 const s=key(x);
 if(/\b(?:off\s?spin|offbreak|off break)\b/.test(s))return 'Bowling_Off_Spin';
 if(/\b(?:leg\s?spin|legbreak|leg break)\b/.test(s))return 'Bowling_Leg_Spin';
 if(/\b(?:pace|fast|medium|seam)\b/.test(s))return 'Bowling_Pace_Delivery';
 return null;
}
export function planDelivery(input){
 if(!input||input.verified===false)return null;
 const id=clean(input.id,210),phase=dash(input.phase||'delivery');
 if(!id||(!phases.has(phase)&&phase!=='delivery'))return null;
 const kind=dash(input.kind),d=key(input.dismissal);
 if(phase==='delivery'&&!plays.has(kind))return null;
 const event={
  id,revision:Number.isSafeInteger(input.revision)&&input.revision>=0?input.revision:0,phase,
  kind:phase==='delivery'?kind:'',status:clean(input.status),score:typeof input.score==='number'&&Number.isFinite(input.score)?input.score:clean(input.score,24),
  over:typeof input.over==='number'&&Number.isFinite(input.over)?input.over:clean(input.over,28),
  runs:Number.isSafeInteger(input.runs)&&input.runs>=0?input.runs:null,
  batter:clean(input.batter),bowler:clean(input.bowler),nonStriker:clean(input.nonStriker),keeper:clean(input.keeper),fielder:clean(input.fielder),
  bowlingStyle:clean(input.bowlingStyle,50),dismissal:kind==='wicket'&&dismissals.has(d)?d:'',
  shotZone:null,batClip:null,bowlClip:null,keeperClip:null,fieldClip:null,umpireClip:null,celebrate:false,runnerClip:null,
 };
 if(phase!=='delivery')return event;
 const tr=input.telemetry,zone=dash(tr?.zone??tr?.direction);
 if(tr?.authorized===true) {
  if(zones.has(zone)){event.shotZone=zone;event.telemetry={authorized:true,zone};}
  event.batClip=Object.hasOwn(shots,key(tr.shotType))?shots[key(tr.shotType)]:null;
 }
 event.bowlClip=bowling(input.bowlingStyle);
 if(kind==='wicket'){
  if(event.dismissal){
   event.umpireClip='Umpire_Out';event.celebrate=true;
   if(event.dismissal==='caught behind'&&event.keeper)event.keeperClip='Keeper_Regulation_Take';
   if(event.dismissal==='stumped'&&event.keeper)event.keeperClip='Keeper_Stumping';
   if(event.dismissal==='caught'&&event.fielder)event.fieldClip='Field_Catch_High';
  }
 } else {
  event.umpireClip=officials[kind]??null;
  if(kind==='runs'&&[1,2,3].includes(event.runs))event.runnerClip='Batter_Run';
 }
 return event;
}
export function createDirector(){
 const seen=new Map();
 let terminal=false;
 return {accept(raw){
  const e=planDelivery(raw);
  if(!e||terminal&&e.phase==='delivery'&&!seen.has(e.id))return null;
  const last=seen.get(e.id);
  if(last!==undefined&&last>=e.revision)return null;
  if(seen.size>=4096)seen.delete(seen.keys().next().value);
  seen.set(e.id,e.revision);
  if(e.phase==='result')terminal=true;
  return e;
 }};
}
