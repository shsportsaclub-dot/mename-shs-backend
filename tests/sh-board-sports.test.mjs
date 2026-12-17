import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBoardMatch as normalize, renderBoardSvg as svg } from '../public/sh-match-centre/sh-board-sports.mjs';
const base={id:'m',sport:'CHESS',phase:'LIVE',source:'SH',sides:[{id:'p1',name:'A'},{id:'p2',name:'B'}]};
test('unverified live state has no score or layout',()=>assert.deepEqual(normalize(base).state,null));
test('fixture cannot masquerade as live',()=>assert.equal(normalize({...base,phase:'FIXTURE',verified:true,state:{clocksMs:[100,200]}}).state,null));
test('verified chess supports FEN, clock truth, and no implied board',()=>{
 const m=normalize({...base,verified:true,state:{fen:'k7/8/8/8/8/8/8/7K w - - 0 1',clocksMs:[0,200]}});
 assert.equal(m.state.board.flat().filter(Boolean).length,2); assert.equal(m.state.clocksMs[0],0);
 assert.match(svg(m),/♔/u);assert.equal(normalize({...base,verified:true,state:{fen:'wrong'}}).state,null);
});
test('replay labeled, cues/reflection coordinates validate',()=>{
 const m=normalize({...base,sport:'POOL',phase:'REPLAY',verified:true,state:{racksWon:[2,0],layout:[{id:'cue',x:0,y:1},{id:'8',x:0.5,y:0.5}]}});
 assert.equal(m.presentation,'REPLAY');assert.equal(m.state.layout.length,2);assert.match(svg(m),/circle/);
 assert.equal(normalize({...base,sport:'POOL',verified:true,state:{layout:[{id:'x',x:-1,y:2}]}}).state,null);
});
test('snooker and carrom preserve zero and separate score types',()=>{
 const n=(sport,state)=>normalize({...base,verified:true,sport,state}).state;
 assert.deepEqual(n('SNOOKER',{framesWon:[0,2],framePoints:[41,0]}).framePoints,[41,0]);
 assert.deepEqual(n('CARROM',{gamesWon:[0,1],gamePoints:[0,4]}).gamePoints,[0,4]);
 assert.equal(n('CARROM',{gamesWon:['0',1]}),null);
});

test('team sports adapters only reflect supplied score categories',()=>{
 const n=(sport,state)=>normalize({...base,verified:true,sport,state}).state;
 assert.deepEqual(n('TENNIS',{setsWon:[1,1],gamePoints:[40,'AD'],serving:0}).gamePoints,[40,'AD']);
 assert.equal(n('TENNIS',{gamePoints:[45,0]}),null);
 assert.deepEqual(n('FOOTBALL',{goals:[0,0],shootout:[3,4]}).shootout,[3,4]);
 assert.deepEqual(n('KABADDI',{points:[19,11],raidSide:1}).points,[19,11]);
 assert.equal(n('FOOTBALL',{goals:Array(2)}),null);
});
test('static SVG is labeled and never incorporates unsanitized input',()=>{
 const m=normalize({...base,sides:[{id:'p1',name:'<script>'},base.sides[1]]});
 assert.match(svg(m),/positions unavailable/);
 assert.doesNotMatch(svg(m),/script|[♔♚]/u);
});
