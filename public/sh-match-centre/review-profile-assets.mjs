const normalize=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ');
const teamKey=(name,division)=>{
 const team=normalize(name);
 return division==='WOMEN' ? team.replace(/[\s-]+(?:women|w)$/,'') : team;
};
// Review portraits are 2D editorial composites, not official team kit.
const portraits=new Map([
 ['ykpc1c285011f',{name:'todd murphy',team:'melbourne stars',division:'MEN',file:'todd-murphy-batch-studio.webp'}],
 ['ykp0061365035',{name:'glenn maxwell',team:'melbourne stars',division:'MEN',file:'glenn-maxwell-studio.webp'}],
 ['ykp67cfc3b0a2',{name:'marnus labuschagne',team:'brisbane heat',division:'MEN',file:'ykp67cfc3b0a2.png'}],
 ['ykpcbcc6f7e50',{name:'chris green',team:'sydney thunder',division:'MEN',file:'ykpcbcc6f7e50.png'}],
 ['ykp455faafa03',{name:'elsa hunter',team:'sydney sixers',division:'WOMEN',file:'ykp455faafa03.png'}],
 ['ykpc62b1567ca',{name:'lucy hamilton',team:'brisbane heat',division:'WOMEN',file:'ykpc62b1567ca.png'}],
]);
export function reviewPortrait(player){
 const approved=portraits.get(player?.id);
 if(!approved||normalize(player.name)!==approved.name||teamKey(player.team,player.division)!==approved.team||player.division!==approved.division)return null;
 return new URL('./portrait/'+approved.file,import.meta.url).pathname;
}
const tabs=new Set(['live','info','xi','comment','score','graphs','points']);
export function matchViewTab(search){
 const key=new URLSearchParams(search).get('tab');
 return 't-'+(tabs.has(key)?key:'live');
}
