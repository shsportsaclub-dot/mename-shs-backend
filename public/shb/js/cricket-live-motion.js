/**
 * Turn an authoritative ball outcome into a staging plan, never a reconstructed
 * tracking claim. The result always stays readable without a 3D renderer.
 */
export const CRICKET_CLIP_REVISION = '3b97581a870fc89db7b94c9796d98d0ff2102714';
export const CRICKET_CLIPS = Object.freeze({
  Bowling_Pace_Delivery:'bowling-pace-delivery.glb',
  Bowling_Off_Spin:'over-spin.glb', Bowling_Leg_Spin:'over-spin.glb',
  Batting_Stance_Loop:'batting-stance.glb', Batting_Leave:'batting-leave.glb',
  Batting_Cover_Drive:'batting-cover-drive.glb', Batting_Straight_Drive:'batting-straight-drive.glb',
  Batting_On_Drive:'batting-on-drive.glb', Batting_Pull:'batting-pull.glb',
  Batting_Cut:'batting-cut.glb', Batting_Sweep:'batting-sweep.glb',
  Batting_Reverse_Sweep:'batting-reverse-sweep.glb',
  Batting_Back_Foot_Defence:'batting-back-foot-defence.glb', Batting_Front_Foot_Defence:'batting-front-foot-defence.glb',
  Batting_Glance:'over-bat-footwork.glb', Batting_Duck:'over-bat-footwork.glb',
  Keeper_Ready_Loop:'keeper-ready.glb', Keeper_Regulation_Take:'keeper-regulation-take.glb',
  Keeper_Take_Low:'over-field-actions.glb', Keeper_Take_Wide:'over-field-actions.glb',
  Keeper_Dive:'over-field-actions.glb', Keeper_Stumping:'over-field-actions.glb',
  Field_Catch_High:'over-field-actions.glb', Field_Catch_Low:'over-field-actions.glb',
  Field_Pickup_Static:'over-field-actions.glb', Field_Pickup_Moving:'over-field-actions.glb',
  Field_Throw_Underarm:'over-field-actions.glb', Field_Dive_Left:'over-field-actions.glb', Field_Dive_Right:'over-field-actions.glb',
  Batter_Run:'over-movement.glb', Batter_Ground_Bat:'over-movement.glb', Batter_Dismissal_Walk:'over-movement.glb',
  Fielder_Walk_In:'over-movement.glb', Fielder_Sidestep:'over-movement.glb', Fielder_Turn:'over-movement.glb',
  Fielder_Stop:'over-movement.glb', Fielder_Backpedal:'over-movement.glb',
  Bowling_Appeal:'over-officials.glb', Player_Celebration:'over-officials.glb',
  Umpire_Attention:'match-attention.glb', Match_Attention:'match-attention.glb',
  Umpire_Out:'over-officials.glb', Umpire_Four:'over-officials.glb', Umpire_Six:'over-officials.glb',
  Umpire_Wide:'over-officials.glb', Umpire_No_Ball:'over-officials.glb', Umpire_Bye:'over-officials.glb',
  Umpire_Leg_Bye:'over-officials.glb', Umpire_Dead_Ball:'over-officials.glb'
});
export const cricketHumanModel = category => category === 'women' ? '2027-female-fit.glb' : '2027-male-fit.glb';

const SHOTS = Object.freeze({
  'cover drive':'Batting_Cover_Drive','straight drive':'Batting_Straight_Drive',
  'on drive':'Batting_On_Drive',pull:'Batting_Pull',cut:'Batting_Cut',sweep:'Batting_Sweep',
  'reverse sweep':'Batting_Reverse_Sweep',leave:'Batting_Leave','leg glance':'Batting_Glance',
  'front foot defence':'Batting_Front_Foot_Defence','back foot defence':'Batting_Back_Foot_Defence'
});
const name = v => typeof v === 'string' ? v.trim().slice(0,80) : '';
const clean = v => typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s_-]+/g,' ') : '';
const delivery = v => /leg (?:spin|break)|wrist spin/.test(v) ? 'Bowling_Leg_Spin'
  : /off (?:spin|break)|finger spin/.test(v) ? 'Bowling_Off_Spin'
  : /\b(?:pace|fast|medium|seam)\b/.test(v) ? 'Bowling_Pace_Delivery' : null;
const kinds = new Map([
  ['bowled','bowled'],['caught','caught'],['catch','caught'],['caught behind','caught behind'],
  ['caught and bowled','caught and bowled'],['lbw','lbw'],['run out','run out'],['runout','run out'],
  ['stumped','stumped'],['hit wicket','hit wicket']
]);
const SHOT_ZONES = new Set(['long off','long on','cover','extra cover','point','third man','fine leg','square leg','midwicket','mid off','mid on','straight']);
function verifiedZone(f){
  const zone=clean(f.telemetry?.zone);
  return f.telemetry?.authorized===true && SHOT_ZONES.has(zone) ? zone : null;
}
export function planDeliveryMotion(f={}) {
  const batter=name(f.batsman||f.batter),bowler=name(f.bowler),keeper=name(f.keeper);
  const runs=f.runs!==null&&f.runs!==undefined&&f.runs!==''&&Number.isSafeInteger(+f.runs)&&+f.runs>=0?+f.runs:null;
  const beats=[];
  const add=(phase,role,clip,actor='')=>{if(clip&&CRICKET_CLIPS[clip])beats.push({phase,role,clip,actor:actor||null})};
  let kind='unknown', engineKey=null, dismissal=null, actor=batter||null;
  if(f.wicket) {
    kind='wicket';dismissal=kinds.get(clean(f.kind||f.dismissal))||null;actor=name(f.out)||null;
    if(dismissal==='bowled'&&!f.wide&&!f.noball&&(runs===0||runs===null))engineKey='W';
    if(dismissal==='stumped'&&keeper)add('contact','keeper','Keeper_Stumping',keeper);
    if(dismissal==='caught behind'&&keeper)add('contact','keeper','Keeper_Regulation_Take',keeper);
    if(dismissal==='lbw'&&bowler)add('reaction','bowler','Bowling_Appeal',bowler);
    if(dismissal!=='run out'&&!f.wide&&!f.noball)add('reaction','umpire','Umpire_Out',name(f.umpire));
    add('reaction','fielding-team','Player_Celebration',bowler);
    if(actor)add('after','batter','Batter_Dismissal_Walk',actor);
  } else if(f.wide||f.noball) {
    kind=f.wide?'wide':'no-ball';
    if(runs===1)engineKey=f.wide?'wd':'nb';
    add('reaction','umpire',f.wide?'Umpire_Wide':'Umpire_No_Ball',name(f.umpire));
  } else if (f.four===true||f.six===true) {
    const six=f.six===true;
    kind=six?'six':'four';engineKey=six?'6':'4';
    add('contact','batter',SHOTS[clean(f.shotType)]||(six?'Batting_Pull':'Batting_Cover_Drive'),batter);
    add('reaction','umpire',six?'Umpire_Six':'Umpire_Four',name(f.umpire));
  } else if (runs===0) {
    kind='dot';engineKey='0';
    add('ready','keeper','Keeper_Ready_Loop',keeper);
    if (keeper&&f.keeperTake===true)add('contact','keeper','Keeper_Regulation_Take',keeper);
  } else if (runs!==null) {
    kind='runs';
    if(runs<=3&&!f.bye&&!f.legbye&&!f.penalty)engineKey=String(runs);
    if(engineKey){add('running','batter','Batter_Run',batter);add('after','batter','Batter_Ground_Bat',batter)}
  }
  if(engineKey) {
    add('ready','batter','Batting_Stance_Loop',batter);
    add('delivery','bowler',delivery(clean(f.bowlingStyle)),bowler);
  }
  const shotDirection=verifiedZone(f);
  return {kind,runs,actor,dismissal,engineKey,illustrative:true,shotDirection,
    camera: shotDirection?'tracked-outfield':kind==='wicket'?'umpire':'pitch',beats};
}

// The renderer, scoreboard and commentary can share this stable event identity.
// A correction may replace its facts, but an older observation cannot roll it back.
export function createMatchTimeline(matchId){
  const seen=new Map();
  return {accept(f={}){
    const stage=f.phase;
    const id=name(f.id);
    if(!id||!['toss','innings-start','delivery','innings-break','result'].includes(stage))return null;
    const key=String(matchId)+':'+id;
    const revision=f.revision===undefined?0:Number(f.revision);
    if(!Number.isSafeInteger(revision)||revision<0)return null;
    if(seen.has(key)&&revision<=seen.get(key))return null;
    seen.set(key,revision);
    const score=/^\d{1,3}\/\d{1,2}$/.test(String(f.score||''))?f.score:null;
    const out={id:key,stage,revision,score,camera:stage,commentaryFacts:{event:stage}};
    if(stage==='delivery'){
      const plan=planDeliveryMotion(f);
      Object.assign(out,{camera:plan.camera,plan,commentaryFacts:{
        event:plan.kind,runs:plan.runs,batter:name(f.batsman||f.batter),bowler:name(f.bowler),
        out:name(f.out),dismissal:plan.dismissal,shotDirection:plan.shotDirection,score
      }});
    }
    if(stage==='toss')Object.assign(out.commentaryFacts,{tossWinner:name(f.tossWinner),decision:name(f.decision)});
    if(stage==='result'&&typeof f.result==='string')out.commentaryFacts.result=f.result.trim().slice(0,140);
    return out;
  }};
}

if(typeof window!=='undefined') window.SHCricketMotion = Object.freeze({planDeliveryMotion,createMatchTimeline,cricketHumanModel,clips:CRICKET_CLIPS});
