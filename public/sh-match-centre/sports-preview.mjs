import {browseSports,resolveSport} from './sh-sports-registry.mjs';
import {normalizeBoardMatch,renderBoardSvg} from './sh-board-sports.mjs';
import {divisionLabel} from './sh-gender-division.mjs';
const $=id=>document.getElementById(id);
const el=(tag,label)=>{const n=document.createElement(tag);if(label!=null)n.textContent=label;return n;};
const adapters=new Set(['chess','carrom','snooker','pool','tennis','football','kabaddi']);
const keys={
 chess:['Clocks','Moves'],carrom:['Games won','Points'],snooker:['Frames','Frame points'],pool:['Racks','Current rack'],
 tennis:['Sets','Games'],football:['Goals','Period'],kabaddi:['Points','Half']
};
function show(entry){
 const box=$('sport-review');
 box.replaceChildren(el('h2',entry.name));
 if(entry.id==='cricket'){
  const a=el('a','Open Cricket Match Centre');a.href='./sh-apk-live-view.html';box.append(a);return;
 }
 if(!adapters.has(entry.id)){box.append(el('p','Catalog only. No score feed connected.'));return;}
 const board=normalizeBoardMatch({id:'preview',sport:entry.id,sides:[{id:'a',name:'Side A'},{id:'b',name:'Side B'}]});
 const dl=el('dl');
 for(const key of keys[entry.id])dl.append(el('dt',key),el('dd','—'));
 box.append(el('p','Scoreboard preview · No verified match feed'),el('p',divisionLabel(board.division)),dl);
 const svg=renderBoardSvg(board);
 if(svg){
  const picture=el('img');picture.alt='Illustrative playing surface. No player positions or scores.';picture.src='data:image/svg+xml,'+encodeURIComponent(svg);
  picture.style.maxWidth='100%';box.append(picture);
 }
}
function list(){
 const rows=browseSports({region:$('region').value,query:$('sport-search').value});
 $('sport-count').textContent=rows.length+' sports and games';
 $('sport-list').replaceChildren(...rows.map(e=>{
  const li=el('li'), b=el('button',e.name);b.type='button';b.addEventListener('click',()=>show(e));li.append(b);return li;
 }));
}
$('region').addEventListener('change',list);$('sport-search').addEventListener('input',list);
list();show(resolveSport('chess'));
