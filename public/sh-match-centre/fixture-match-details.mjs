const stars=['Peter Siddle','Hilton Cartwright','Sam Harper','Liam Hatcher','Blake Macdonald','Glenn Maxwell','Hamish McKenzie','Todd Murphy','Craig Overton','Jamie Overton','Thomas Fraser Rogers','Matthew Spoors','Paul Walter','Macalister Wright'];
const strikers=['Matthew Short','Lachlan Bangs','Mark Chapman','Mackenzie Harvey','Nathan McAndrew','Harry Nielsen','Mitchell Perry','Lloyd Pope','Haris Rauf','Liam Scott','Jason Sangha','Ben Stokes','Henry Thornton','Jerrssis Wadia'];
// Match-day squads: Cricket Australia 4625037. Post-flip player lists and officials: Cricbuzz 167457.
// Its Adelaide list contains twelve names; don't promote it to a starting XI.
const starsXI=['Paul Walter','Sam Harper','Macalister Wright','Blake Macdonald','Hilton Cartwright','Glenn Maxwell','Matthew Spoors','Jamie Overton','Craig Overton','Peter Siddle','Todd Murphy'];
const roles={'Peter Siddle':'Captain','Sam Harper':'Wicketkeeper','Matthew Short':'Captain','Harry Nielsen':'Wicketkeeper'};
const aliases={'matt short':'matthew short','mac wright':'macalister wright','tom rogers':'thomas fraser rogers','thomas rogers':'thomas fraser rogers','mitch perry':'mitchell perry','jerssis wadia':'jerrssis wadia'};
const key=x=>{const k=String(x??'').trim().toLowerCase();return Object.hasOwn(aliases,k)?aliases[k]:k;};
const details={
 toss:{winner:'Melbourne Stars',choice:'field'},
 staff:[{team:'Melbourne Stars',headCoach:'Cameron White'},{team:'Adelaide Strikers',headCoach:'Tim Paine'}],
 officials:{onField:['Phillip Gillespie','Sharad Patel'],tv:'Chris Grant',referee:'Kent Hannam'},
 broadcast:{indiaTV:'Eurosport',indiaStreaming:'FanCode',australiaTV:'Fox Cricket',australiaStreaming:'Kayo Sports'}
};
export function fixtureMatchDetails(m){
 return m?.id==='ykm8fbb6b622a'&&m?.seriesId==='s31fcb5c493'&&m?.date==='2026-12-18'?details:null;
}
export function fixtureSquads(m,j){
 const feed=m?.id&&j?.id===m.id&&Array.isArray(j.squads)?j.squads:[];
 if(!fixtureMatchDetails(m))return feed;
 return [['Melbourne Stars',stars,starsXI],['Adelaide Strikers',strikers,[]]].map(([teamName,names,reportedXI])=>{
  const source=feed.filter(s=>s.teamName===teamName);
  const row=source.length===1?source[0]:{};
  const available=Array.isArray(row.players)?row.players:[];
  const picked=available.filter(p=>p?.playing===true&&p.id);
  const known=row.playingXiKnown===true&&picked.length===11&&new Set(picked.map(p=>p.id)).size===11&&available.filter(p=>p?.playing===true).length===11;
  const players=names.map(name=>{
   const exact=available.filter(p=>key(p?.name)===key(name));
   return {...(exact.length===1?exact[0]:{}),name,role:roles[name]??(exact.length===1?exact[0].role:''),playing:known&&exact.length===1&&exact[0].playing===true};
  });
  if(known)for(const p of picked)if(!players.some(x=>x.id===p.id))players.push(p);
  return {...row,teamName,players,playingXiKnown:known,reportedXI,announced:true};
 });
}
