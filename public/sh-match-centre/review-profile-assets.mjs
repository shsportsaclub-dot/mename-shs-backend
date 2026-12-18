// Editorial 2D review only. Source: Storm machine, CC0 1.0:
// https://commons.wikimedia.org/wiki/File:Glen_Maxwell_2026.jpg
// Exact identity: Cricket Australia CA:591 and BBL16 fixture squad.
// Original uniform and crests are not reproduced; unrelated/3D assets are not approved.
const normalize=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ');
export function reviewPortrait(player,fixtureId){
 if(fixtureId!=='ykm8fbb6b622a'||normalize(player?.name)!=='glenn maxwell'||normalize(player?.team)!=='melbourne stars')return null;
 return new URL('./portrait/glenn-maxwell-studio.webp',import.meta.url).pathname;
}
const tabs=new Set(['live','info','xi','comment','score','graphs','points']);
export function matchViewTab(search){
 const key=new URLSearchParams(search).get('tab');
 return 't-'+(tabs.has(key)?key:'live');
}
