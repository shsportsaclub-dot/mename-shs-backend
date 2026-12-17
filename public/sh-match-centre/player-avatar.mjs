import {fixture,ids} from './studio-avatar-ids.mjs';
const ready=new Set(ids);
const key=n=>String(n??'').trim().toLowerCase();
const palette=new Map(Object.entries({
 'hobart hurricanes':'#674398','brisbane heat':'#008c7d','sydney sixers':'#c71068','perth scorchers':'#dd6719',
 'adelaide strikers':'#087bc4','melbourne stars':'#008148','melbourne renegades':'#c6192e','sydney thunder':'#4a8025',
 'mi emirates':'#214a96','dubai capitals':'#9c2541','gulf giants':'#bb590e','abu dhabi knight riders':'#592e74'
}));
const idOk=id=>typeof id==='string'&&/^ykp[a-z0-9]{6,32}$/i.test(id);
export function hasStudioAvatar(playerId,matchId,player){
 return matchId===fixture&&ready.has(playerId)||idOk(playerId)&&typeof player?.name==='string'&&!!player.name.trim();
}
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function avatarPath(playerId,matchId,player){
 if(matchId===fixture&&ready.has(playerId)&&!player?.name?.trim?.())return '/sh-match-centre/api/player-avatar/'+encodeURIComponent(playerId)+'.svg?v=studio-1';
 if(!hasStudioAvatar(playerId,matchId,player))return '/sh-match-centre/api/player-avatar/sh-placeholder.svg?v=studio-1';
 const marks=player.name.trim().split(/\s+/u).slice(0,2).map(x=>Array.from(x).find(c=>/\p{L}/u.test(c))??'').join('').toUpperCase();
 const color=palette.get(key(player.team))??'#28465f';
 const panel=(Array.from(playerId).reduce((sum,c)=>sum+c.charCodeAt(0),0)%3)*4;
 // Original stylized head and folded arms. No photo/likeness claim or external assets.
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><title>SH Studio illustration v2</title><defs><linearGradient id="j" x2="0" y2="1"><stop stop-color="${color}"/><stop offset="1" stop-color="#142535"/></linearGradient></defs><path fill="#fff" d="M0 0h300v300H0z"/><ellipse cx="150" cy="285" rx="108" ry="10" fill="#e7eef2"/><path d="M47 273l9-63q3-34 68-47h52q65 13 68 47l9 63z" fill="url(#j)"/><path d="M56 ${210+panel}l33 17m155 ${-17-panel}l-33 17" stroke="#fff" opacity=".23" fill="none" stroke-width="3"/><path d="M127 152h46l4 20-27 18-27-18z" fill="#91a7b2"/><path d="M113 169l37 20 37-20-14 30-23-10-23 10z" fill="#e7f0f4"/><path d="M107 88q0-43 43-43t43 43v27q0 50-43 54t-43-54z" fill="#aec1cb"/><path d="M103 93q-2-51 47-51t47 51l-11-1q-19-14-36-14t-36 14z" fill="#213b50"/><path d="M121 107h13m32 0h13m-38 26q9 5 18 0" fill="none" stroke="#435e6d" stroke-width="4" stroke-linecap="round"/><path d="M85 229q18-12 39-4l94 36-10 20-109-24q-25-7-14-28z" fill="#9eb3bf"/><path d="M215 228q-18-12-39-4l-94 34 10 22 109-24q25-7 14-28z" fill="#bed0d9"/><path d="M89 206q2-12 13-12t12 12v6h-24zm25 3h6l-2 8h-7z" fill="#fff"/><text x="102" y="208" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="8" fill="#21415c">SH</text><text x="201" y="211" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="10" fill="#fff">${esc(marks)}</text></svg>`;
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
