// Competition category, not a guess about any participant's personal identity.
const clean=v=>typeof v==='string'?v.normalize('NFKC').replace(/[’‘]/g,"'").trim().toLowerCase():'';
const tags=v=>[v?.name,v?.title,v?.series,v?.event,v?.category,v?.division,...(Array.isArray(v?.teams)?v.teams.map(x=>typeof x==='string'?x:x?.name):[])].map(clean).join(' ');
const mixed=/\bmixed\b/;
const female=/\b(?:women(?:'s|s)?|female|ladies|girls|wbbl|wpl|wta|wsl)\b|(?:^|\s)[a-z]{2,5}-w\b/;
const male=/\b(?:men(?:'s|s)?|male|boys|atp)\b/;
const u19=/\b(?:u|under)[\s-]*19\b/;
const youth=/\b(?:youth|junior|boys|girls)\b|\b(?:u|under)[\s-]*(?:1[0-8]|2[013])\b/;
export function detectMatchDivision(v={}){
 const hay=tags(v), explicit=clean(v?.gender), titleMixed=mixed.test(hay), f=female.test(hay),m=male.test(hay);
 const exact=({female:'WOMEN',women:'WOMEN',male:'MEN',men:'MEN',mixed:'MIXED'})[explicit];
 const hinted=titleMixed?'MIXED':f&&m?'UNKNOWN':f?'WOMEN':m?'MEN':null;
 let division=exact&&hinted&&exact!==hinted?'UNKNOWN':exact||hinted||
   (typeof v.women==='boolean'?(v.women?'WOMEN':'MEN'):'UNKNOWN');
 if(v.women===true&&[hinted,exact].includes('MEN')||v.women===false&&[hinted,exact].includes('WOMEN'))division='UNKNOWN';
 const age=u19.test(hay)||u19.test(clean(v?.ageGroup))?'U19':
  youth.test(hay)||youth.test(clean(v?.ageGroup))?'YOUTH':null;
 const code=age?(division==='UNKNOWN'?age:division+'_'+age):division;
 return {code,division,age,archiveGender:age?null:division==='WOMEN'?'female':division==='MEN'?'male':null};
}
export function divisionLabel(d,language='en'){
 const te=language==='te';
 const label=({MEN:te?'పురుషులు':"Men’s",WOMEN:te?'మహిళలు':"Women’s",MIXED:te?'మిక్స్‌డ్':'Mixed'})[d?.division]??'';
 return [label,d?.age==='YOUTH'?(te?'యువ విభాగం':'Youth'):d?.age].filter(Boolean).join(' · ')||(te?'విభాగం నిర్ధారణ కాలేదు':'Division unconfirmed');
}

// Finished fixtures may no longer be on /api/live; use only an exact journal.
export function fixtureDivision(match,journal,id){
 const current=match?.id===id?detectMatchDivision(match):null;
 if(!id||journal?.id!==id)return current??detectMatchDivision();
 const observed=detectMatchDivision({
  name:journal.mi?.name??journal.name,series:journal.mi?.series,
  teams:Array.isArray(journal.squads)?journal.squads.map(s=>s.teamName):[],
 });
 if(current?.division!=='UNKNOWN'&&current&&observed.division!=='UNKNOWN'&&current.division!==observed.division)return detectMatchDivision();
 if(current?.code!=='UNKNOWN'&&current)return current;
 return observed;
}
