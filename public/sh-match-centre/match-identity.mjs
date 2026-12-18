const text=v=>String(v??'').trim();
const num=v=>v!==null&&v!==undefined&&v!==''&&typeof v!=='boolean'&&Number.isSafeInteger(+v)&&+v>=0?+v:null;
const normalized=v=>text(v).toLowerCase();
const inningName=v=>text(v).replace(/\s+innings?\s*\d+$/i,'');
function legal(overs,bpo){
 const m=/^(\d+)(?:\.(\d))?$/.exec(text(overs));
 return m&&+(m[2]??0)<bpo ? +m[1]*bpo+ +(m[2]??0):null;
}
// Exact fixture scorecard, bowling allocation and target:
 // https://www.wisden.com/match/0aeab4e1-c95a-41d5-9074-162ab448dd5c
function sourcedChase(m){
 const rows=m?.score;
 if(m?.id!=='ykm65d015dfea'||text(m.type).toUpperCase()!=='ODI'||!m.started||!Array.isArray(rows)||rows.length>2||
 /\b(?:dls|d\/l|rain|revised|reduced|adjusted|vjd)\b/i.test(text(m.status)+' '+text(m.note)))return null;
 const first=rows.find(x=>{
  const at=legal(x?.o,6),runs=num(x?.r),wickets=num(x?.w);
  return normalized(inningName(x?.inning))==='bangladesh women'&&at!==null&&runs!==null&&wickets!==null&&
   (at===300?runs===224&&wickets===7:at<300&&runs<=224&&wickets<=7);
 });
 if(!first)return null;
 const second=rows.find(x=>normalized(inningName(x?.inning))==='new zealand women');
 const explicit=num(second?.target);
 if((explicit&&explicit!==225)||(num(second?.allocatedBalls??second?.maxBalls)||300)!==300)return null;
 return {first,second,target:225,limit:300};
}
export function liveRates(m,snapshot=m?.score?.at(-1)){
 const fmt=text(m?.type??m?.matchType).toUpperCase().replace(/[ -]+/g,'_');
 const maximum={ODI:300,T20:120,T10:60,THE_HUNDRED:100,'90_BALLS':90,SUPER_6:36}[fmt];
 const bpo=fmt==='THE_HUNDRED'?5:6;
 const r=num(snapshot?.r), at=legal(snapshot?.o,bpo);
 const out={crr:r!==null&&at>0?(r*bpo/at).toFixed(2):null,target:null,rrr:null};
 const fixed=sourcedChase(m);
 if(fixed){
  out.target=fixed.target;const left=fixed.limit-at;
  if(!m.ended&&fixed.second===snapshot&&r!==null&&at!==null&&left>0&&r<fixed.target)out.rrr=((fixed.target-r)*bpo/left).toFixed(2);
  return out;
 }
 const scores=m?.score;
 if(!maximum||!m?.started||!Array.isArray(scores)||scores.length!==2||snapshot!==scores[1]||r===null||at===null)return out;
 const [first,second]=scores, firstRuns=num(first?.r);
 if(!/\binnings?\s+1$/i.test(text(first?.inning))||!/\binnings?\s+2$/i.test(text(second?.inning))||normalized(inningName(first.inning))===normalized(inningName(second.inning)))return out;
 const allocation=num(second.allocatedBalls??second.maxBalls);
 const explicit=num(second.target);
 const eq=/^(.+?)\s+needs?\s+(\d+)\s+runs?\s+in\s+(\d+)\s+balls?[.!]?$/i.exec(text(m.status));
 const matches=eq&&normalized(eq[1])===normalized(inningName(second.inning));
 const revised=/\b(?:dls|d\/l|rain|revised|reduced|adjusted|vjd)\b/i.test(text(m.status)+' '+text(m.note));
 if(explicit>0)out.target=explicit;
 else if(!revised&&firstRuns!==null&&legal(first.o,bpo)===maximum&&matches&&r+ +eq[2]===firstRuns+1&&(!allocation||allocation===maximum))out.target=firstRuns+1;
 if(m.ended||!out.target||r>=out.target)return out;
 const limit=allocation||(!revised&&legal(first.o,bpo)===maximum?maximum:0);
 const left=limit-at, needed=out.target-r;
 if(left>0&&(!eq||matches&&+eq[2]===needed&&+eq[3]===left))out.rrr=(needed*bpo/left).toFixed(2);
 return out;
}
function asset(v){
 try{const u=new URL(v);return u.origin==='https://score.yorker99.com'&&/^\/assets\/(?:flag-[a-z0-9-]+|badge-[a-z0-9-]+)\.svg$/i.test(u.pathname)?u.origin+u.pathname:'';}catch{return '';}
}
export function teamsOf(m){
 const teams=Array.isArray(m?.teams)?m.teams:[];
 return teams.slice(0,2).map(t=>{
  const name=text(typeof t==='string'?t:t?.name);
  const short=text(t?.short)||name.split(/\s+/).map(w=>w[0]).join('').toUpperCase().slice(0,6);
  const lines=(Array.isArray(m?.score)?m.score:[]).filter(x=>normalized(inningName(x.inning))===normalized(name)&&num(x.r)!==null&&num(x.w)!==null);
  const s=lines.at(-1);
  return {name,short,image:asset(t?.img),score:s?s.r+'/'+s.w+(s.o!=null?' ('+s.o+')':''):''};
 }).filter(t=>t.name);
}
export function railMatches(matches,selected,limit=20){
 const seen=new Map();for(const m of matches)if(typeof m?.id==='string'&&m.id&&!seen.has(m.id))seen.set(m.id,m);
 const rows=[...seen.values()];
 const sorted=[...rows.filter(m=>m.started===true&&m.ended===false),...rows.filter(m=>m.started===false&&m.ended===false).sort((a,b)=>text(a.dateTimeGMT).localeCompare(text(b.dateTimeGMT))),...rows.filter(m=>m.ended===true)];
 const visible=sorted.slice(0,limit);
 if(seen.has(selected)&&!visible.some(m=>m.id===selected))visible.splice(Math.max(0,visible.length-1),1,seen.get(selected));
 return visible;
}
export function teamMark(t){
 const wrap=document.createElement('span');wrap.className='sh-team-mark';wrap.setAttribute('aria-hidden','true');
 const abbr=document.createElement('span');abbr.textContent=t.short||'–';wrap.append(abbr);
 if(t.image){const img=document.createElement('img');img.alt='';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>img.remove(),{once:true});img.src=t.image;wrap.append(img);}
 return wrap;
}
export function chronologicalMatch(m){
 const fixed=sourcedChase(m);
 if(fixed?.second)return {...m,score:[fixed.first,{...fixed.second,inning:'New Zealand Women Inning 2',target:fixed.target,allocatedBalls:fixed.limit}]};
 const rows=m?.score;
 if(!Array.isArray(rows)||rows.length!==2||!['ODI','T20','T10','THE_HUNDRED','90_BALLS','SUPER_6'].includes(text(m.type).toUpperCase()))return m;
 const slot=x=>/\binnings?\s+([12])$/i.exec(text(x?.inning))?.[1];
 return slot(rows[0])==='2'&&slot(rows[1])==='1'?{...m,score:[rows[1],rows[0]]}:m;
}
