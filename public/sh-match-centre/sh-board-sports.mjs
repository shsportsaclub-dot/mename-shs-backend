import {detectMatchDivision} from './sh-gender-division.mjs';
// Verified feed boundary; no inferred scores, clock progression, or movement.
const SPORTS=new Set(['CHESS','CARROM','SNOOKER','POOL','TENNIS','FOOTBALL','KABADDI']);
const PHASES=new Set(['LIVE','FIXTURE','FINAL','REPLAY']);
const BOARD_SPORTS=new Set(['CHESS','CARROM','SNOOKER','POOL']);
const TOKEN=/^[a-z0-9][a-z0-9:_-]{0,95}$/i;
const chessPieces={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const id=v=>typeof v==='string'&&TOKEN.test(v)?v:null;
const str=v=>typeof v==='string'?v.trim().slice(0,160):'';
const score=v=>Number.isSafeInteger(v)&&v>=0;
const pair=(v,valid=score)=>Array.isArray(v)&&v.length===2&&valid(v[0])&&valid(v[1])?v.slice():null;
const pos=v=>typeof v==='number'&&v>=0&&v<=1;
const boundedList=(v,max,f)=>Array.isArray(v)&&v.length<=max&&Array.from(v).every(f)?v:null;
const pick=(v,set)=>set.includes(v)?v:null;
const labels={
 CHESS:['Clocks','Game result'],CARROM:['Games won','Current game points'],SNOOKER:['Frames won','Current frame points'],
 POOL:['Racks won','Current rack'],TENNIS:['Sets won','Current game points'],
 FOOTBALL:['Goals','Penalty shootout'],KABADDI:['Points','Super tackles']
};
const tennisPoint=x=>[0,15,30,40,'AD'].includes(x);
function parseFen(v){
 if(typeof v!=='string'||v.length>160)return null;
 const p=v.trim().split(/\s+/);
 if(p.length!==6||!/^[wb]$/.test(p[1])||!/^(?:-|K?Q?k?q?)$/.test(p[2])||!/^(?:-|[a-h][36])$/.test(p[3])||
   !/^\d+$/.test(p[4])||!/^[1-9]\d*$/.test(p[5]))return null;
 const rows=p[0].split('/');
 if(rows.length!==8)return null;
 const board=rows.map(row=>[...row].flatMap(c=>/^[1-8]$/.test(c)?Array(Number(c)).fill(null):Object.hasOwn(chessPieces,c)?[c]:['?']));
 const all=board.flat();
 return board.every(r=>r.length===8)&&!all.includes('?')&&all.filter(p=>p==='K').length===1&&all.filter(p=>p==='k').length===1?board:null;
}
function layoutFor(sport,data){
 if(!Array.isArray(data)||data.length>40)return null;
 const raw=Array.from(data);
 if(!raw.length||!raw.every(p=>id(p?.id)&&pos(p.x)&&pos(p.y))||new Set(raw.map(p=>p.id)).size!==raw.length)return null;
 return raw.map(p=>({
   id:p.id,x:p.x,y:p.y,kind:pick(p.kind,sport==='CARROM'?['WHITE','BLACK','QUEEN','STRIKER']:['WHITE','RED','YELLOW','GREEN','BROWN','BLUE','PINK','BLACK','SOLID','STRIPE'])
 }));
}
function adapt(sport,s){
 if(sport==='CHESS')return {board:parseFen(s.fen),clocksMs:pair(s.clocksMs),moves:boundedList(s.moves,1000,p=>typeof p==='string'&&p.length<=16)?.slice()??null,turn:pick(s.turn,[0,1]),result:pick(s.result,['1-0','0-1','½-½','1/2-1/2'])};
 if(sport==='CARROM')return {gamesWon:pair(s.gamesWon),gamePoints:pair(s.gamePoints),layout:layoutFor(sport,s.layout),turn:pick(s.turn,[0,1])};
 if(sport==='SNOOKER')return {framesWon:pair(s.framesWon),framePoints:pair(s.framePoints),currentBreak:score(s.currentBreak)?s.currentBreak:null,layout:layoutFor(sport,s.layout),turn:pick(s.turn,[0,1])};
 if(sport==='POOL')return {racksWon:pair(s.racksWon),rackNumber:score(s.rackNumber)&&s.rackNumber>0?s.rackNumber:null,ruleset:pick(s.ruleset,['8_BALL','9_BALL','10_BALL','STRAIGHT_POOL']),layout:layoutFor(sport,s.layout),turn:pick(s.turn,[0,1])};
 if(sport==='TENNIS')return {setsWon:pair(s.setsWon),setGames:boundedList(s.setGames,5,x=>pair(x)!==null)?.map(x=>x.slice())??null,gamePoints:pair(s.gamePoints,tennisPoint),tieBreakPoints:pair(s.tieBreakPoints),serving:pick(s.serving,[0,1])};
 if(sport==='FOOTBALL')return {goals:pair(s.goals),shootout:pair(s.shootout),minute:score(s.minute)?s.minute:null,period:pick(s.period,['FIRST_HALF','HALF_TIME','SECOND_HALF','EXTRA_TIME','SHOOTOUT','FULL_TIME'])};
 if(sport==='KABADDI')return {points:pair(s.points),superTackles:pair(s.superTackles),raidSide:pick(s.raidSide,[0,1]),raidClockSeconds:score(s.raidClockSeconds)?s.raidClockSeconds:null,half:pick(s.half,[1,2,'EXTRA_TIME'])};
 return null;
}
export function normalizeBoardMatch(raw){
 const sport=typeof raw?.sport==='string'?raw.sport.trim().toUpperCase():null;
 const matchId=id(raw?.id);
 if(!matchId||!SPORTS.has(sport))return null;
 const sides=boundedList(raw.sides,2,p=>id(p?.id)&&str(p.name))?.map(p=>({id:p.id,name:str(p.name)}));
 if(sides?.length!==2||sides[0].id===sides[1].id)return null;
 const phase=PHASES.has(raw.phase)?raw.phase:null;
 const source=str(raw.source);
 const state=phase&&phase!=='FIXTURE'&&raw.verified===true&&source&&raw.state&&typeof raw.state==='object'&&!Array.isArray(raw.state)?adapt(sport,raw.state):null;
 const known=state&&Object.values(state).some(x=>x!==null);
 return {id:matchId,sport,sides,division:detectMatchDivision({...raw,teams:sides}),presentation:phase==='FIXTURE'?'FIXTURE':known?phase:'NO_FEED',state:known?state:null,source:known?source:null,labels:labels[sport].slice()};
}

const colors={WHITE:'#fcf9e7',BLACK:'#202632',QUEEN:'#ec5164',STRIKER:'#45cddd',RED:'#e84352',YELLOW:'#f7bf44',GREEN:'#27934e',BROWN:'#a86c40',BLUE:'#458af8',PINK:'#fd82ab',SOLID:'#ffad48',STRIPE:'#a7defd'};
const escapeXml=s=>s.replace(/[<>&'"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));
const proj=(x,y,w,h)=>[210+(x-w/2)*.87-(y-h/2)*.6,93+(x-w/2)*.23+(y-h/2)*.46];
const pt=(x,y,w,h,z=0)=>{const [a,b]=proj(x,y,w,h);return a.toFixed(1)+','+(b+z).toFixed(1);};
const quad=(x0,y0,x1,y1,w,h)=>[pt(x0,y0,w,h),pt(x1,y0,w,h),pt(x1,y1,w,h),pt(x0,y1,w,h)].join(' ');
export function renderBoardSvg(match){
 const sport=match?.sport;
 if(!BOARD_SPORTS.has(sport))return '';
 const chess=sport==='CHESS',carrom=sport==='CARROM',w=chess||carrom?192:292,h=chess||carrom?192:144;
 const surface=chess?'#b2855b':carrom?'#e7bb7c':'#187458', frame=chess?'#573c30':'#473333';
 // Normalize supplied display data again: callers may pass unenforced values.
 const isActive=['LIVE','FINAL','REPLAY'].includes(match.presentation)&&str(match.source);
 const state=isActive?match.state:null;
 let body='<polygon fill="'+frame+'" points="'+[pt(0,h,w,h),pt(w,h,w,h),pt(w,h,w,h,13),pt(0,h,w,h,13)].join(' ')+'"/>';
 body+='<polygon fill="#271d24" points="'+[pt(w,0,w,h),pt(w,h,w,h),pt(w,h,w,h,13),pt(w,0,w,h,13)].join(' ')+'"/>';
 body+='<polygon fill="'+surface+'" stroke="'+frame+'" stroke-width="6" stroke-linejoin="round" points="'+quad(0,0,w,h,w,h)+'"/>';
 const board=chess&&Array.isArray(state?.board)&&state.board.length===8?state.board:null;
 if(chess)for(let y=0;y<8;y++)for(let x=0;x<8;x++){
   const cell=w/8, cx=x*cell,cy=y*cell;
   body+='<polygon fill="'+((x+y)%2?'#7a5343':'#f1d6aa')+'" points="'+quad(cx,cy,cx+cell,cy+cell,w,h)+'"/>';
 }
 if(chess&&board)for(let y=0;y<8;y++)for(let x=0;x<8;x++){
   const p=board[y]?.[x]; if(typeof p!=='string'||!Object.hasOwn(chessPieces,p))continue;
   const [a,b]=proj((x+.5)*w/8,(y+.5)*h/8,w,h);
   const white=p.toUpperCase()===p;
   body+='<text x="'+a+'" y="'+(b+5)+'" text-anchor="middle" font-size="19" fill="'+(white?'#fff9ee':'#21181d')+'" stroke="'+(white?'#392621':'#d8b39b')+'" stroke-width=".45">'+chessPieces[p]+'</text>';
 }
 if(!chess){
   if(carrom){const [a,b]=proj(w/2,h/2,w,h);body+='<ellipse cx="'+a+'" cy="'+b+'" rx="23" ry="9" fill="none" stroke="#8e462e"/>';}
   const pockets=[[0,0],[w,0],[w,h],[0,h]];
   if(!carrom)pockets.push([w/2,0],[w/2,h]);
   for(const [x,y] of pockets){const [a,b]=proj(x,y,w,h);body+='<ellipse cx="'+a+'" cy="'+b+'" rx="6" ry="4" fill="#15131c"/>';}
   if(Array.isArray(state?.layout))for(const p of state.layout.slice(0,40)){
     if(!pos(p?.x)||!pos(p?.y))continue;
     const [a,b]=proj(p.x*w,p.y*h,w,h);
     body+='<circle cx="'+a+'" cy="'+b+'" r="4.5" fill="'+(Object.hasOwn(colors,p.kind)?colors[p.kind]:'#bac2cd')+'" stroke="#182230" stroke-width=".7"/>';
   }
 }
 const observed=chess&&board||!chess&&Array.isArray(state?.layout)&&state.layout.length;
 const title=observed?'Board snapshot':'Board illustration · positions unavailable';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 215" role="img" aria-label="'+escapeXml(title)+'" style="display:block;width:100%;height:auto"><title>'+escapeXml(title)+'</title><ellipse cx="210" cy="178" rx="151" ry="25" fill="#091019" opacity=".45"/>'+body+'</svg>';
}
