// Match Theatre consumes SH fixture metadata, not the browser's local clock zone.
const minute=60_000, hour=60*minute, day=24*hour;
const calendar=new Map();
const exactVenues=new Map([
 ['Asia/Kolkata',['eden gardens','kolkata','wankhede','wankhede stadium','mumbai','arun jaitley stadium','feroz shah kotla','delhi','new delhi','m a chidambaram stadium','ma chidambaram stadium','chepauk','chennai','narendra modi stadium','ahmedabad','m chinnaswamy stadium','chinnaswamy stadium','bengaluru','bangalore']],
 ['Australia/Sydney',['sydney','sydney cricket ground','scg']],
 ['Australia/Melbourne',['melbourne','melbourne cricket ground','mcg']],
 ['Australia/Perth',['perth','perth stadium','optus stadium']],
 ['Australia/Adelaide',['adelaide','adelaide oval']],
 ['Australia/Brisbane',['brisbane','the gabba','gabba','brisbane cricket ground']],
 ['Africa/Johannesburg',['gqeberha','port elizabeth','johannesburg','wanderers stadium','the wanderers stadium','bidvest wanderers stadium','dp world wanderers stadium',
  'pretoria','pretoria south africa','centurion','supersport park','durban','kingsmead','kingsmead cricket ground','cape town','newlands cricket ground']],
 ['Africa/Nairobi',['nairobi','nairobi kenya','nairobi gymkhana club ground','nairobi gymkhana ground']],
 ['Asia/Dubai',['dubai','dubai international stadium','dubai international cricket stadium','dubai cricket stadium','sharjah','sharjah cricket stadium','abu dhabi',
  'sheikh zayed cricket stadium','sheikh zayed stadium']],
].flatMap(([zone,names])=>names.map(n=>[n,zone])));
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const label=(value,max=70)=>typeof value==='string'
 ? value.replace(/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().replace(/\s+/g,' ').slice(0,max) : '';
const venueKey=s=>label(s,200).toLowerCase().replace(/[.'’]/g,' ').replace(/\s+/g,' ').trim();
const dateValue=ms=>Number.isFinite(ms)&&ms>=-2208988800000&&ms<=7289654400000?ms:null;

function instant(value,utc=false){
 if(typeof value==='number')return value>=1e12?dateValue(value):null;
 if(typeof value!=='string')return null;
 const m=/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(\.\d{1,3})?)?(Z|[+-]\d\d:?\d\d)?$/i.exec(value.trim());
 if(!m||(!m[8]&&!utc))return null;
 const [,y,mo,d,h,mi,s='00',ms='',zone='Z']=m;
 const check=new Date(Date.UTC(+y,+mo-1,+d));
 if(check.getUTCFullYear()!==+y||check.getUTCMonth()!==+mo-1||check.getUTCDate()!==+d||+h>23||+mi>59||+s>59)return null;
 return dateValue(Date.parse(y+'-'+mo+'-'+d+'T'+h+':'+mi+':'+s+ms+zone));
}
function firstInstant(row,fields){
 for(const [field,utc] of fields){
  const n=instant(row[field],utc);
  if(n!==null)return n;
 }
 return null;
}
function validZone(value){
 const z=label(value,65);
 if(!/^(?:UTC|(?:[A-Za-z_+-]+\/)+[A-Za-z0-9_+-]+)$/.test(z))return null;
 try{new Intl.DateTimeFormat('en-US',{timeZone:z});return z;}catch{return null;}
}
function asOffset(value){
 if(typeof value==='number')return Number.isInteger(value)&&Math.abs(value)<=840?value:null;
 const m=/^(?:(?:UTC|GMT)\s*)?([+-])(\d\d):?(\d\d)$/i.exec(label(value));
 if(!m||+m[3]>59)return null;
 const n=+m[2]*60+ +m[3];
 return n<=840?n*(m[1]==='-'?-1:1):null;
}
function knownVenue(value){
 const v=object(value), words=typeof value==='string'?value.split(','):[v.name,v.fullName,v.city];
 const matches=new Set(words.map(name=>exactVenues.get(venueKey(name))).filter(Boolean));
 return matches.size===1?[...matches][0]:null;
}
const phaseNames=new Set(['day','dusk','night']);
const plausibleWeather=/^(?:clear(?: sky)?|sunny|mostly sunny|partly cloudy|mostly cloudy|clouds|cloudy|overcast|mist|fog(?:gy)?|haze|hazy|windy|drizzle|(?:light |moderate |heavy )?rain|(?:rain )?showers|thunderstorms?|snow)$/i;
const venueWeather = value=>{const s=label(value);return plausibleWeather.test(s)?s:null;};
const liveLabel=/^(?:live|in play|in progress|play in progress|match in progress|(?:match|play) (?:has )?resumed|session \d+ in progress)(?=$|[ :,\-])/i;
// A provider-confirmed ongoing Test often uses a Day N scoreboard note, not "Live".
const activeScoreNote=/\b(?:lead|trail|need|require)(?:s)?\s+(?:by\s+)?\d+\s+runs?\b/i;
const stoppedLabel=/^(?:match (?:not started|ended|finished|completed)|not started|scheduled|upcoming|abandoned|cancelled|no result|result|finished|completed|drawn|tied)(?=$|[ .:,\-])/i;

export function normalizeVenueContext(row={}){
 const v=object(row.venue), c=object(row.venueContext), suppliedWeather=row.weather??v.weather??c.weather, w=object(suppliedWeather);
 const status=label(row.status??row.note), state=label(row.state??row.matchState);
 const final=row.ended===true||row.matchEnded===true||row.matchWinner!=null&&Boolean(label(typeof row.matchWinner==='object'?row.matchWinner.name:row.matchWinner))
  ||/^(?:match (?:ended|finished|completed)|result|finished|completed|abandoned|cancelled|no result|drawn|tied)(?=$|[ .:,\-])/i.test(status)
  ||/\bwon by \d+ (?:runs?|wickets?)\b/i.test(status)
  ||/^(?:finished|completed|result|abandoned|cancelled)$/i.test(state);
 const live=!final&&!stoppedLabel.test(status)&&!stoppedLabel.test(state)
  &&(row.live===true||row.isLive===true||c.live===true||liveLabel.test(status)||liveLabel.test(state)
   ||(row.started===true&&(row.ended===false||row.matchEnded===false)&&activeScoreNote.test(status)));
 // The SH /api/live time field is the UTC projection, even without a literal Z.
 const start=firstInstant(row,[['startsAt'],['startAt'],['startTime'],['dateTimeGMT',true],['time',true]])??instant(c.startAt);
 const end=firstInstant(row,[['finishedAt'],['endedAt'],['endAt']])??instant(c.endAt);
 const timeZone=[row.venueTimeZone,row.venueTimezone,row.venue_time_zone,v.timeZone,v.timezone,c.timeZone].map(validZone).find(Boolean)||null;
 const offset=[row.venueUtcOffsetMinutes,row.venueUtcOffset,row.venueUTCOffset,v.utcOffsetMinutes,v.utcOffset,c.utcOffsetMinutes].map(asOffset).find(x=>x!==null)??null;
 const lookedUp=(!timeZone&&offset===null)?knownVenue(row.venue):null;
 const zoneSource=timeZone?'provider-time-zone':offset!==null?'provider-offset':lookedUp?'known-venue':null;
 const observation=instant(w.observedAt??w.asOf??row.weatherObservedAt??c.observedAt);
 const sunrise=instant(w.sunriseAt??row.sunriseAt??c.sunriseAt), sunset=instant(w.sunsetAt??row.sunsetAt??c.sunsetAt);
 const sunTimes=sunrise!==null&&sunset!==null&&sunset-sunrise>2*hour&&sunset-sunrise<22*hour;
 const light=label(w.lightPhase??row.venueLightPhase??c.lightPhase,12).toLowerCase();
 const weather=venueWeather(w.condition??w.description??suppliedWeather??row.venueWeather);
 if(start===null&&end===null&&!zoneSource&&!sunTimes&&!phaseNames.has(light)&&!weather)return null;
 return {
  ...(start!==null?{startAt:new Date(start).toISOString()}:{}),
  ...(final&&end!==null&& (start===null||end>=start)?{endAt:new Date(end).toISOString()}:{}),
  ...(timeZone||lookedUp?{timeZone:timeZone||lookedUp}:offset!==null?{utcOffsetMinutes:offset}:{}),
  ...(zoneSource?{zoneSource}:{}), ...(live?{live:true}:{}),
  ...(weather?{weather}:{}), ...(observation!==null?{observedAt:new Date(observation).toISOString()}:{}),
  ...(sunTimes?{sunriseAt:new Date(sunrise).toISOString(),sunsetAt:new Date(sunset).toISOString()}:{}),
  ...(phaseNames.has(light)?{lightPhase:light}:{})
 };
}

function local(ms,ctx){
 const offset=asOffset(ctx.utcOffsetMinutes);
 const timeZone=validZone(ctx.timeZone);
 const zone=timeZone || (offset!==null?'UTC':null);
 if(ms===null||!zone)return null;
 let formatter=calendar.get(zone);
 if(!formatter){
  formatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  if(calendar.size>=32)calendar.clear();
  calendar.set(zone,formatter);
 }
 const shifted=timeZone?ms:ms+(offset||0)*minute;
 const p=Object.fromEntries(formatter.formatToParts(new Date(shifted)).map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,mins:60*Number(p.hour)+Number(p.minute)};
}
function bySun(at,rise,set,twilight){
 if(Math.abs(at-rise)<=twilight||Math.abs(at-set)<=twilight)return 'dusk';
 return at>=rise&&at<set?'day':'night';
}

export function resolveVenueLight(context,now=Date.now()){
 const c=object(context), start=instant(c.startAt), end=instant(c.endAt), observed=instant(c.observedAt);
 const cur=dateValue(now);
 // Stop a stale live projection turning a replay into the viewer's current day.
 const moving=c.live===true&&start!==null&&cur!==null&&cur>=start&&cur-start<=8*day;
 const at=moving?cur:end??start;
 const age=at!==null&&observed!==null?Math.abs(at-observed):null;
 const weather=age===null||age<=3*hour?venueWeather(c.weather):null;
 const result=(phase,source)=>({phase,weather,source});
 if(phaseNames.has(c.lightPhase)&&(age===null||age<=90*minute))return result(c.lightPhase,'provider');
 if(at===null)return result('unknown','unknown');
 const here=local(at,c), rise=instant(c.sunriseAt), set=instant(c.sunsetAt);
 const solarDay=rise!==null&&set!==null&&set-rise>2*hour&&set-rise<22*hour
  &&(here?local(rise,c).date===here.date&&local(set,c).date===here.date:at>=rise-3*hour&&at<=set+3*hour);
 if(solarDay)return result(bySun(at,rise,set,25*minute),'sun-times');
 if(here)return result(bySun(here.mins,360,1080,25),'venue-clock-estimate');
 return result('unknown','unknown');
}
