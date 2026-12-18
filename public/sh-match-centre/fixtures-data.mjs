const zone='Asia/Kolkata';
const dates=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
export const istDay=d=>{const parts=Object.fromEntries(dates.formatToParts(d).map(({type,value})=>[type,value]));return [parts.year,parts.month,parts.day].join('-');};
function game(m){
 if(!m||typeof m.id!=='string'||!m.id||typeof m.name!=='string')return null;
 const status=m.ended===true?'result':m.started===true&&m.ended===false?'live':m.started===false&&m.ended===false?'scheduled':null;
 if(!status)return null;
 const utc=m.dateTimeGMT;
 const time=typeof utc==='string'&&/^\d{4}-\d\d-\d\dT/.test(utc)?Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(utc)?utc:utc+'Z'):NaN;
 return {...m,phase:status,time:Number.isFinite(time)?time:null};
}
export function uniqueFixtures(rows){
 const map=new Map();
 for(const m of Array.isArray(rows)?rows:[]){const x=game(m);if(x&&!map.has(x.id))map.set(x.id,x);}
 return [...map.values()];
}
const sort=(a,b)=>(a.time??Infinity)-(b.time??Infinity)||a.name.localeCompare(b.name);
export function bucketFixtures(rows,day,now=Date.now()){
 const all=uniqueFixtures(rows).sort(sort);
 const today=all.filter(m=>m.time!==null&&istDay(new Date(m.time))===day);
 return {all,today,schedule:today,live:all.filter(m=>m.phase==='live'),upcoming:all.filter(m=>m.phase==='scheduled'&&m.time!==null&&m.time>=now),result:all.filter(m=>m.phase==='result').reverse()};
}

export function fixtureDays(anchor){
 if(typeof anchor!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(anchor))return [];
 const ms=Date.parse(anchor+'T12:00:00Z');if(!Number.isFinite(ms))return [];
 const weekday=new Intl.DateTimeFormat('en-IN',{timeZone:zone,weekday:'short'});
 const caption=new Intl.DateTimeFormat('en-IN',{timeZone:zone,day:'numeric',month:'short'});
 return Array.from({length:7},(_,i)=>{
  const d=new Date(ms+(i-3)*86400000);
  return {id:istDay(d),weekday:weekday.format(d),caption:caption.format(d)};
 });
}
export function scheduleGroups(matches,day){
 const {today}=bucketFixtures(matches,day);
 return ['live','scheduled','result'].map(phase=>({phase,rows:today.filter(m=>m.phase===phase)}));
}

export function fixtureRoute(search){
 const view=new URLSearchParams(search).get('view')??'home';
 return ['today','live','result','upcoming','schedule','series','teams','archives','home','videos','news','more'].includes(view)?view:'today';
}
export function teamDirectory(matches){
 const teams=new Map();
 for(const m of new Set(matches))for(const team of Array.isArray(m.teams)?m.teams:[]){
  const name=String(typeof team==='string'?team:team?.name??'').trim();
  if(!name)continue;
  if(!teams.has(name))teams.set(name,[]);
  const list=teams.get(name);if(!list.includes(m))list.push(m);
 }
 return new Map([...teams].sort(([a],[b])=>a.localeCompare(b)));
}

export function mobileSection(view){
 if(['home','videos','news'].includes(view))return view;
 return ['today','live','upcoming','result'].includes(view)?'matches':'more';
}
export function groupFixtureSeries(matches){
 const groups=new Map();
 for(const m of matches){
  const id=typeof m.seriesId==='string'&&m.seriesId.trim();
  const name=typeof m.series==='string'&&m.series.trim();
  const key=id?'id:'+id:name?'title:'+name:'unknown';
  if(!groups.has(key))groups.set(key,{name:name||'Other matches',rows:[]});
  const group=groups.get(key);
  if(name&&group.name==='Other matches')group.name=name;
  group.rows.push(m);
 }
 return [...groups.values()];
}

export function cricketHomeSections(buckets){
 const scored=m=>Array.isArray(m.score)&&m.score.some(s=>s?.r!=null&&s.r!=='');
 return [
  {key:'live',rows:[...buckets.live].sort((a,b)=>Number(scored(b))-Number(scored(a))||(b.time??0)-(a.time??0)).slice(0,6)},
  {key:'upcoming',rows:buckets.upcoming.slice(0,4)},
  {key:'result',rows:buckets.result.slice(0,4)}
 ];
}
