// Editorial catalog only. A name or a supported scoreboard format never implies a connected feed.
const groups = {
  team: [
    'cricket|Cricket|क्रिकेट|క్రికెట్',
    'football|Football|Soccer|Football (Soccer)|Association football',
    'basketball|Basketball', 'volleyball|Volleyball|Indoor volleyball',
    'field-hockey|Field Hockey|Hockey|Outdoor hockey',
    'rugby-union|Rugby Union|Rugby 15s', 'rugby-league|Rugby League|Rugby 13s',
    'baseball|Baseball', 'softball|Softball', 'handball|Handball|Team handball',
  ],
  'regional-team': [
    'kabaddi|Kabaddi|कबड्डी|కబడ్డీ', 'kho-kho|Kho Kho|खो खो|ఖో ఖో',
    'sepak-takraw|Sepak Takraw|Kick volleyball', 'netball|Netball',
    'futsal|Futsal|Indoor five-a-side football', 'beach-soccer|Beach Soccer|Beach football',
    'beach-volleyball|Beach Volleyball', 'ultimate|Ultimate|Ultimate Frisbee',
    'lacrosse|Lacrosse', 'korfball|Korfball',
  ],
  racket: [
    'tennis|Tennis|Lawn tennis', 'badminton|Badminton|Shuttle badminton|बैडमिंटन|బ్యాడ్మింటన్',
    'table-tennis|Table Tennis|Ping pong|TT', 'squash|Squash|Squash rackets',
    'pickleball|Pickleball|Pickle ball', 'padel|Padel|Padel tennis',
    'racquetball|Racquetball|Racketball', 'racketlon|Racketlon',
    'beach-tennis|Beach Tennis', 'soft-tennis|Soft Tennis',
  ],
  combat: [
    'boxing|Boxing', 'wrestling|Wrestling|Olympic wrestling', 'judo|Judo',
    'karate|Karate', 'taekwondo|Taekwondo|Tae Kwon Do', 'fencing|Fencing',
    'muay-thai|Muay Thai|Thai boxing', 'kickboxing|Kickboxing',
    'brazilian-jiu-jitsu|Brazilian Jiu-Jitsu|BJJ|Brazilian jujitsu', 'mma|Mixed Martial Arts|MMA',
  ],
  'athletics-strength': [
    'athletics|Track & Field|Athletics|Track and field',
    'road-running|Road Running|Road marathon',
    'cross-country-running|Cross-Country Running|Cross country',
    'trail-running|Trail Running|Trail racing',
    'race-walking|Race Walking|Racewalk',
    'artistic-gymnastics|Artistic Gymnastics', 'rhythmic-gymnastics|Rhythmic Gymnastics',
    'trampoline|Trampoline Gymnastics|Trampolining',
    'weightlifting|Olympic Weightlifting|Weightlifting',
    'powerlifting|Powerlifting',
  ],
  water: [
    'swimming|Pool Swimming|Swimming', 'open-water-swimming|Open-Water Swimming|Marathon swimming',
    'water-polo|Water Polo', 'diving|Diving|Springboard diving',
    'artistic-swimming|Artistic Swimming|Synchronised swimming|Synchronized swimming',
    'rowing|Rowing', 'canoe-sprint|Canoe Sprint|Canoe racing',
    'canoe-slalom|Canoe Slalom|Whitewater slalom', 'sailing|Sailing|Yacht racing',
    'surfing|Surfing',
  ],
  'wheels-outdoor': [
    'road-cycling|Road Cycling|Cycle road racing', 'track-cycling|Track Cycling|Velodrome cycling',
    'mountain-biking|Mountain Biking|Mountain bike racing|MTB',
    'bmx-racing|BMX Racing|Bicycle motocross racing',
    'skateboarding|Skateboarding', 'sport-climbing|Sport Climbing|Competition climbing',
    'triathlon|Triathlon', 'duathlon|Duathlon',
    'orienteering|Orienteering|Foot orienteering', 'disc-golf|Disc Golf|Frisbee golf',
  ],
  precision: [
    'archery|Archery|Target archery',
    'sport-shooting|Sport Shooting|Target shooting|Shooting sports',
    'golf|Golf', 'darts|Darts', 'ten-pin-bowling|Ten-Pin Bowling|Tenpin bowling',
    'lawn-bowls|Lawn Bowls|Lawn bowling', 'boccia|Boccia',
    'petanque|Pétanque|Petanque', 'snooker|Snooker', 'pool|Pool Billiards|Pool|Pocket billiards',
  ],
  winter: [
    'ice-hockey|Ice Hockey', 'curling|Curling',
    'figure-skating|Figure Skating', 'speed-skating|Speed Skating|Long track speed skating',
    'short-track|Short Track Speed Skating|Short track',
    'alpine-skiing|Alpine Skiing|Downhill ski racing', 'cross-country-skiing|Cross-Country Skiing|Nordic skiing',
    'ski-jumping|Ski Jumping', 'biathlon|Biathlon', 'snowboarding|Snowboarding',
  ],
  'mind-tabletop': [
    'chess|Chess|शतरंज|చదరంగం', 'carrom|Carrom|Carroms|कैरम|క్యారమ్',
    'go|Go|Weiqi|Baduk', 'checkers|Checkers|Draughts',
    'contract-bridge|Contract Bridge|Bridge', 'backgammon|Backgammon',
    'ludo|Ludo|लूडो|లూడో', 'xiangqi|Xiangqi|Chinese chess',
    'shogi|Shogi|Japanese chess', 'scrabble|Scrabble',
  ],
};

const editorialStart = {
 india: 'cricket field-hockey kabaddi kho-kho football badminton chess athletics boxing wrestling archery sport-shooting weightlifting table-tennis volleyball tennis basketball carrom ludo golf'.split(' '),
 world: 'football basketball tennis athletics swimming cricket volleyball baseball rugby-union golf badminton ice-hockey table-tennis boxing road-cycling chess mma handball field-hockey'.split(' '),
};
const norm = v => typeof v==='string'&&v.length<=120
 ?v.normalize('NFKD').replace(/\p{Mn}/gu,m=>/\p{Script=Inherited}/u.test(m)?'':m).toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu,''):'';
const rows=Object.entries(groups).flatMap(([category,data])=>data.map(line=>{
 const [id,name,...aliases]=line.split('|');
 return {id,name,category,aliases:Object.freeze(aliases)};
}));
function orders(region){
 const start=editorialStart[region];
 const all=new Set(rows.map(s=>s.id));
 if(new Set(start).size!==start.length||start.some(id=>!all.has(id)))throw Error('Invalid editorial sport order');
 return new Map([...start,...rows.map(s=>s.id).filter(id=>!start.includes(id))].map((id,i)=>[id,i+1]));
}
const india=orders('india'),world=orders('world');
export const sportsRegistry=Object.freeze(rows.map(s=>Object.freeze({...s,
 browsePriority:Object.freeze({india:india.get(s.id),world:world.get(s.id)}),
 defaultFeedCapabilities:Object.freeze({fixtures:false,results:false,live:false,delivery:false})
})));

const byAlias=new Map();
for(const entry of sportsRegistry)for(const alias of [entry.id,entry.name,...entry.aliases]){
 const key=norm(alias);if(!key)throw Error('Invalid sport alias');
 const existing=byAlias.get(key);if(existing&&existing!==entry)throw Error('Ambiguous sport alias: '+alias);
 byAlias.set(key,entry);
}
if(sportsRegistry.length!==100)throw Error('Sports catalog must contain 100 distinct entries');

export const resolveSport=key=>byAlias.get(norm(key))??null;
export function browseSports({region='world',category=null,query=''}={}){
 const order=region==='india'?'india':'world',q=norm(query);
 return sportsRegistry
  .filter(s=>!category||s.category===category)
  .filter(s=>!q||[s.id,s.name,...s.aliases].some(k=>norm(k).includes(q)))
  .sort((a,b)=>a.browsePriority[order]-b.browsePriority[order]);
}

const modes=Object.freeze(['fixtures','results','live','delivery']);
const empty=(status)=>({status,records:[]});
// Exact canonical IDs only in bind configuration. Supply real, permissioned adapters from the server;
// no network, caches, routes, writes, synthetic placeholders, or implicit commitments are installed here.
export function bindSportsFeeds(bindings={}, {maxAgeMs=60_000,now=Date.now}={}){
 if(!Number.isSafeInteger(maxAgeMs)||maxAgeMs<1||typeof now!=='function')throw TypeError('Invalid freshness configuration');
 const declared=new Map();
 for(const [id,provider] of Object.entries(bindings)){
  if(resolveSport(id)?.id!==id||typeof provider?.read!=='function')throw TypeError('Invalid sports adapter: '+id);
  const capabilities=Object.freeze(Object.fromEntries(modes.map(mode=>[mode,provider[mode]===true])));
  declared.set(id,{capabilities,read:provider.read.bind(provider)});
 }
 function capabilities(sport){
  const s=resolveSport(sport);
  return s?declared.get(s.id)?.capabilities??s.defaultFeedCapabilities:null;
 }
 async function read(sport,{mode='fixtures',fixtureId,signal}={}){
  const s=resolveSport(sport);
  if(!s)return empty('unknown-sport');
  const provider=declared.get(s.id);
  if(!modes.includes(mode)||provider?.capabilities[mode]!==true)return empty('unsupported');
  if(fixtureId!=null&&(typeof fixtureId!=='string'||!fixtureId.trim()||fixtureId.length>120))return empty('invalid-fixture');
  if(signal?.aborted)return empty('cancelled');
  try {
   const result=await provider.read({sportId:s.id,mode,fixtureId,signal});
   if(signal?.aborted)return empty('cancelled');
   if(!Array.isArray(result?.records))return empty('unavailable');
   if(mode==='live'){
    const age=now()-result.observedAt;
    if(result.current!==true||!Number.isSafeInteger(result.observedAt)||!Number.isFinite(age)||age<0||age>maxAgeMs)return empty('unavailable');
   }
   return {status:'ok',records:result.records};
  }catch{return empty(signal?.aborted?'cancelled':'unavailable');}
 }
 return Object.freeze({capabilities,read});
}
