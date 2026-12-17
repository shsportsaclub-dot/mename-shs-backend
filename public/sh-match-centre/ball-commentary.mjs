// Only structured delivery outcomes, not provider prose.
const integer=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:
 typeof v==='string'&&/^\d+$/.test(v)&&Number.isSafeInteger(+v)?+v:null;
const label=v=>typeof v==='string'&&/^[\p{L}\p{M}\p{N} .’'_-]{1,100}$/u.test(v.trim())?v.trim():'';
const actor=v=>label(typeof v==='string'?v:v?.name);
export const overKey=b=>JSON.stringify([b?.inning,Number(b?.over)]);
const deliveryRun=b=>integer(b.runs)??integer(b.r)??(
 (integer(b.batsmanRuns??b.runsBat)!=null&&integer(b.extras??b.extraRuns)!=null)
  ?integer(b.batsmanRuns??b.runsBat)+integer(b.extras??b.extraRuns):null);
const extraKind=b=>{
 const x=String(b.xtype??b.extraType??'').toLowerCase();
 if(b.wide===true||b.wd===true||['wide','w','wd'].includes(x))return'wd';
 if(b.noBall===true||b.noball===true||b.nb===true||['no-ball','noball','nb'].includes(x))return'nb';
 if(['lb','legbye','leg-bye'].includes(x))return'lb';
 if(['b','bye'].includes(x))return'b';
 return '';
};
const legal=b=>b.legal!==false&&!['wd','nb'].includes(extraKind(b));
const wicket=b=>b.wicket===true||b.isWicket===true||b.w===1||b.w===true;
const modes={
 'bowled':['Bowled','బౌల్డ్'],'caught':['Caught','క్యాచ్'],'caught and bowled':['Caught and bowled','కాట్ అండ్ బౌల్డ్'],
 'lbw':['LBW','ఎల్బీడబ్ల్యూ'],'run out':['Run out','రన్ అవుట్'],'runout':['Run out','రన్ అవుట్'],
 'stumped':['Stumped','స్టంప్డ్'],'hit wicket':['Hit wicket','హిట్ వికెట్'],'retired out':['Retired out','రిటైర్డ్ అవుట్'],
 'obstructing the field':['Obstructing the field','ఫీల్డింగ్‌కు ఆటంకం'],'timed out':['Timed out','టైమ్డ్ అవుట్']
};
export function ballWords(b){
 const bowler=actor(b.bowler),batter=actor(b.batsman)||actor(b.batter)||actor(b.striker);
 const from=bowler&&batter?bowler+' to '+batter:bowler||batter||'Delivery';
 const to=bowler&&batter?bowler+' నుంచి '+batter+'కు':bowler||batter||'బంతి';
 const runs=deliveryRun(b), x=extraKind(b), w=wicket(b);
 const rawKind=String(b.kind??b.wicketType??'').trim().toLowerCase().replace(/[-_]+/g,' ');
 const dismissal=Object.hasOwn(modes,rawKind)?modes[rawKind]:['Wicket','వికెట్'];
 const fielder=actor(b.fielder)||actor(b.caughtBy)||actor(b.runOutBy);
 const credit=w&&!!fielder&&/^(caught|run ?out|stumped)$/.test(rawKind);
 const suffix=credit?' ('+fielder+')':'';
 const ex=x==='wd'?[runs>1?runs+' wides':'wide',runs>1?runs+' వైడ్లు':'వైడ్']:
  x==='nb'?['no-ball','నోబాల్']:x==='lb'?[runs===1?'1 leg bye':runs==null?'leg bye':runs+' leg byes',runs==null?'లెగ్ బై':runs+' లెగ్ బైలు']:
  x==='b'?[runs===1?'1 bye':runs==null?'bye':runs+' byes',runs==null?'బై':runs+' బైలు']:null;
 const boundary=x!=='wd'&&x!=='lb'&&x!=='b'&&b.four===true&&b.six!==true?'4':
  x!=='wd'&&x!=='lb'&&x!=='b'&&b.six===true&&b.four!==true?'6':null;
 const hit=boundary==='4'?['FOUR!','ఫోర్!']:boundary==='6'?['SIX!','సిక్స్!']:null;
 const also=x==='nb'&&runs>1&&!hit?[runs+' total runs','మొత్తం '+runs+' పరుగులు']:null;
 const phrases=runs===null?['Outcome unavailable','ఫలితం ఇంకా నమోదు కాలేదు']:runs===0?['no run','పరుగు లేదు']:runs===1?['1 run','ఒక పరుగు']:[runs+' runs',runs+' పరుగులు'];
 const en=w?'OUT! '+dismissal[0]+suffix+(ex?' · '+ex[0]:'')+'.':
  hit?(ex?hit[0]+' · '+ex[0]+'.':hit[0]):(ex?ex[0]+(also?' · '+also[0]:''):phrases[0])+'.';
 const te=w?'ఔట్! '+dismissal[1]+suffix+(ex?' · '+ex[1]:'')+'.':
  hit?(ex?hit[1]+' · '+ex[1]+'.':hit[1]):(ex?ex[1]+(also?' · '+also[1]:''):phrases[1])+'.';
 return {en:from+', '+en,te:to+' · '+te,credit,
  badge:w?'W':x==='wd'?'WD':x==='nb'?'NB':boundary??(runs==null?'—':String(runs)),
  tone:w?'w':x==='wd'||x==='nb'?'x':boundary==='4'?'four':boundary==='6'?'six':''};
}
function regular(b){
 const innings=String(b?.inning??'').trim();
 return /^(?:[1-4]|.+\binnings?\s*[1-4])$/i.test(innings)&&
  !/super[\s_-]*over/i.test(String(b.stage??b.phase??b.inning??''))&&
  !(Number(b.superOverRound??b.soRound)>0)&&integer(b.over)!==null;
}
export function deliveryContext(rows){
 const out=new Map();let previous=null,streak=0;
 for(const b of rows){
  const same=regular(b)&&previous&&overKey(previous)===overKey(b)&&integer(b.ball)===integer(previous.ball)+1;
  const confirmedLegal=(b.legal===true||
   ((b.wide===false||b.wd===false)&&(b.noball===false||b.noBall===false||b.nb===false)))&&legal(b);
  if(regular(b)&&confirmedLegal&&!wicket(b)&&deliveryRun(b)===0&&!extraKind(b)&&integer(b.ball)>0)streak=same?streak+1:1;
  else streak=0;
  const en=[],te=[];
  if(streak>=3){en.push(streak+' consecutive dot balls.');te.push(streak+' వరుస డాట్ బంతులు.');}
  const needed=integer(b.runsNeeded),left=integer(b.ballsRemaining);
  if(regular(b)&&needed>0&&left>0){
   en.push(needed+' needed from '+left+(left===1?' ball.':' balls.'));
   te.push(left+' బంతుల్లో '+needed+' పరుగులు కావాలి.');
  }
  if(en.length)out.set(b,{en:en.join(' '),te:te.join(' '),dotStreak:streak>=3?streak:null,
   chase:regular(b)&&needed>0&&left>0?{needed,left}:null});
  previous=b;
 }
 return out;
}
export function completeOvers(rows,bpo){
 const groups=new Map(),out=new Map();
 if(![5,6].includes(bpo))return out;
 for(const b of rows??[]){
  if(!regular(b))continue;
  const k=overKey(b), group=groups.get(k)??[];
  group.push(b);groups.set(k,group);
 }
 for(const group of groups.values()){
  const lawful=group.filter(legal), indices=lawful.map(b=>integer(b.ball));
  if(lawful.length!==bpo||indices.some((n,i)=>n!==i+1)||
    group.some(b=>integer(b.ball)==null||integer(b.ball)<1||integer(b.ball)>bpo||deliveryRun(b)==null))continue;
  const latest=group.at(-1);
  if(!legal(latest)||integer(latest.ball)!==bpo)continue;
  const totals=/^\s*(\d{1,5})\s*[-/]\s*(\d{1,2})\s*$/.exec(String(latest.score??''));
  out.set(latest,{over:Number(latest.over)+1,runs:group.reduce((s,b)=>s+deliveryRun(b),0),
   wickets:group.filter(wicket).length,score:totals?totals[1]+'/'+totals[2]:null});
 }
 return out;
}
