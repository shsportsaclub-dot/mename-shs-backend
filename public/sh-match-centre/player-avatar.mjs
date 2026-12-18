import {fixture,ids} from './studio-avatar-ids.mjs';
const ready=new Set(ids);
const key=n=>String(n??'').trim().toLowerCase();
const palette=new Map(Object.entries({
 'hobart hurricanes':'#674398','brisbane heat':'#008c7d','sydney sixers':'#c71068','perth scorchers':'#dd6719',
 'adelaide strikers':'#087bc4','melbourne stars':'#008148','melbourne renegades':'#c6192e','sydney thunder':'#4a8025',
 'mi emirates':'#214eac','dubai capitals':'#ae2348','gulf giants':'#bb590e','abu dhabi knight riders':'#592e74'
}));
const idOk=id=>typeof id==='string'&&/^ykp[a-z0-9]{6,32}$/i.test(id);
export function hasStudioAvatar(playerId,matchId,player){
 return matchId===fixture&&ready.has(playerId)||typeof player?.name==='string'&&!!player.name.trim()&&(idOk(playerId)||!!key(player.team));
}
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function avatarPath(playerId,matchId,player){
 if(matchId===fixture&&ready.has(playerId)&&!player?.name?.trim?.())return '/sh-match-centre/api/player-avatar/'+encodeURIComponent(playerId)+'.svg?v=studio-1';
 if(!hasStudioAvatar(playerId,matchId,player))return '/sh-match-centre/api/player-avatar/sh-placeholder.svg?v=studio-1';
 const marks=player.name.trim().split(/\s+/u).slice(0,2).map(x=>Array.from(x).find(c=>/\p{L}/u.test(c))??'').join('').toUpperCase();
 const team=key(player.team);
 const color=palette.get(team)??'#28465f';
 const [rim,code]=team==='mi emirates'?['#fbd266','MIE']:team==='dubai capitals'?['#ffd068','DC']:['#cde8ff',''];
 let seed=2166136261;
 for(const c of (idOk(playerId)?playerId:matchId+'|'+team+'|'+key(player.name)))seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
 const hairOptions=[
  'M101 106Q89 68 119 51Q148 35 174 53Q203 61 198 108L183 91Q160 70 125 83Z',
  'M103 102Q96 76 111 60Q126 42 148 53Q159 35 178 55Q197 60 197 104L186 94L173 74L153 84L133 76Z',
  'M101 112Q91 88 104 70Q123 55 153 56Q188 54 198 83L196 109L185 86Q150 75 115 94Z',
  'M103 102Q102 53 155 48Q190 45 198 89L188 105L179 76Q141 71 117 90Z',
  'M98 113Q89 91 102 70L114 64L109 56L126 55L129 45L146 51L156 42L171 52L185 50L188 60Q204 67 201 109L186 87L170 76L127 82Z',
  'M101 104Q96 82 112 61Q138 41 172 51Q203 56 200 101L185 89Q177 63 157 70L139 78L122 77Z'
 ];
 const hair=hairOptions[(seed>>>2)%hairOptions.length];
 const jaw=30+(seed>>>17)%13, eye=17+(seed>>>25)%6, beard=player.division==='MEN'?(seed>>>11)%4:0;
 const ink=['#242029','#252536','#362a2d','#172734'][(seed>>>3)%4];
 const pin=(seed>>>19)%14;
 // Players are identified by the nameplate and verified team, not by generated facial details.
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300"><title>SH Studio · Illustrated player card</title>
 <defs><linearGradient id="j" x2=".42" y2="1"><stop stop-color="${color}"/><stop offset="1" stop-color="#142335"/></linearGradient>
 <linearGradient id="f" x2=".8" y2="1"><stop stop-color="#efd5b3"/><stop offset="1" stop-color="#ad8873"/></linearGradient>
 <radialGradient id="g"><stop stop-color="#fffaf0"/><stop offset="1" stop-color="#e7edf4"/></radialGradient>
 <pattern id="mesh" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 0l7 7m0-7L0 7" fill="none" stroke="#fff" stroke-opacity=".085" stroke-width=".45"/></pattern></defs>
 <path fill="url(#g)" d="M0 0h300v300H0Z"/><path d="M19 68L135 0h32L0 104zm281 117L104 300h-23l219-130Z" fill="${color}" opacity=".075"/>
 <circle cx="150" cy="129" r="97" fill="${rim}" opacity=".19"/><circle cx="150" cy="129" r="99" fill="none" stroke="${color}" stroke-opacity=".23" stroke-width="2"/>
 <path d="M31 276l11-66q4-38 83-50h50q79 12 83 50l11 66Z" fill="url(#j)"/><path d="M31 276l11-66q4-38 83-50h50q79 12 83 50l11 66Z" fill="url(#mesh)"/>
 <path d="M43 209q25-34 82-41m132 40q-31-29-82-40M49 218l40 ${6+pin}m162-6l-40 ${6+pin}" fill="none" stroke="${rim}" stroke-width="4" opacity=".86"/>
 <path d="M126 148h48l4 23-28 18-28-18Z" fill="url(#f)"/><path d="M118 163l32 24 32-24 12 5-19 30-25-11-25 11-19-30Z" fill="#162634" stroke="${rim}" stroke-width="2.4"/>
 <path d="M150 187v32" stroke="${rim}" stroke-opacity=".72" stroke-width="2"/><circle cx="150" cy="204" r="2" fill="#fff"/>
 <path d="M104 111q-12-10-12 4t14 17m90-21q12-10 12 4t-14 17" fill="url(#f)" stroke="#8a665b" stroke-width="1.5"/>
 <path d="M104 92q0-38 46-38t46 38v27q0 28-${46-jaw} 42q-${jaw} 30-${jaw*2} 0q-${46-jaw}-14-${46-jaw}-42Z" fill="url(#f)" stroke="#896557" stroke-width="1.3"/>
 <path id="hair" d="${hair}" fill="${ink}"/><path d="M115 76q29-17 62-10" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2.5" stroke-linecap="round"/>
 <path d="M${150-eye-9} 111q8-4 15-1m${eye*2-16} 0q8-4 15 1" stroke="${ink}" stroke-width="2.7" fill="none" stroke-linecap="round"/>
 <ellipse cx="${150-eye}" cy="117" rx="4" ry="2.4" fill="${ink}"/><ellipse cx="${150+eye}" cy="117" rx="4" ry="2.4" fill="${ink}"/>
 <path d="M149 120l-3 10 7 0" fill="none" stroke="#895d55" stroke-width="1.7" stroke-linecap="round"/>
 ${beard===1?'<path d="M132 137q18-9 36 0l-2 3q-16-6-32 0Z" fill="#49404a" opacity=".8"/>':beard>1?'<path d="M111 133q9 14 24 17q15 6 30 0q15-3 24-17q-9 33-39 36q-30-3-39-36Z" fill="#48424b" opacity=".76"/>':''}
 <path d="M141 141q9 3 18 0" stroke="#794e49" stroke-width="1.7" fill="none" stroke-linecap="round"/>
 <path d="M77 234q13-12 37-3l109 21-8 23-127-15q-15-4-11-26Z" fill="url(#f)" stroke="#705d55" stroke-width="1.4"/>
 <path d="M221 232q-12-11-34-3l-93 20q-16 4-13 21l132-13q13-4 8-25Z" fill="url(#f)" stroke="#705d55" stroke-width="1.4"/>
 <path d="M81 257l18-4m106-1l12-4" stroke="#916b57" stroke-width="2" opacity=".8"/>
 <g transform="translate(88 185)"><path d="M1 13q0-12 13-12t13 12v6H1zm26 2h8l-4 10h-8Z" fill="#f7faf5"/><text x="14" y="15" fill="#19344a" font-size="9" text-anchor="middle" font-family="sans-serif" font-weight="bold">SH</text></g>
 ${code?'<path d="M178 185h35v23l-17 7-18-7Z" fill="#132339" stroke="'+rim+'" stroke-width="1.4"/><text x="196" y="203" font-size="10" fill="#fff" text-anchor="middle" font-family="sans-serif" font-weight="bold">'+code+'</text>':''}
 <path d="M29 274h242v26H29Z" fill="#102536"/><path d="M29 274h242" stroke="${rim}" stroke-width="2"/>
 <text x="150" y="294" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="17" letter-spacing="3" fill="#fff">${esc(marks)}</text></svg>`;
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
