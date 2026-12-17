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
