// Editorial 2D review only. Source: Storm machine, CC0 1.0:
// https://commons.wikimedia.org/wiki/File:Glen_Maxwell_2026.jpg
// Exact identity: Cricket Australia CA:591 and BBL16 fixture squad.
// Original uniform and crests are not reproduced; unrelated/3D assets are not approved.
const normalize=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ');
const portraits=new Map([
 ['ykpc1c285011f',{name:'todd murphy',team:'melbourne stars',division:'MEN',file:'todd-murphy-batch-studio.webp'}],
 ['ykp0061365035',{name:'glenn maxwell',team:'melbourne stars',division:'MEN',file:'glenn-maxwell-studio.webp'}]
]);
export function reviewPortrait(player){
 const approved=portraits.get(player?.id);
 if(!approved||normalize(player.name)!==approved.name||normalize(player.team)!==approved.team||player.division!==approved.division)return null;
 return new URL('./portrait/'+approved.file,import.meta.url).pathname;
}
const tabs=new Set(['live','info','xi','comment','score','graphs','points']);
export function matchViewTab(search){
 const key=new URLSearchParams(search).get('tab');
 return 't-'+(tabs.has(key)?key:'live');
}
