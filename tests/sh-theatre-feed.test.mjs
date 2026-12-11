import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatchFeed, findMatch, normalizeDelivery, normalizeMatch, normalizePhase} from '../public/virtual-next/feed.js';

const id = 'ykm9001';
const fixture = {id, name:'India vs Australia', type:'Test Match', venue:'Cricket Ground', status:'Live',
  teams:[{name:'India',img:'/india.png'},{name:'Australia'}], score:[{inning:'India Inning 1',r:17,w:1,o:3.2}]};
const ball = (id, seq, runs, extra) => ({id, inning:1, over:3, ball:seq, runs, ...extra});
const resp = data => ({ok:true,json:async () => data});
function setup(t, first, initialStatus='Live') {
  let rows = first, status = initialStatus, provider = 'SH', core;
  const queue = [], statuses = [], paths = [];
  const fetcher = async p => {
    paths.push(p);
    if (p === '/api/live') return resp({matches:[{...fixture,status}]});
    if (core) return core(p);
    return resp({ok:true,data:{bbb:rows,source:provider}});
  };
  const feed = createMatchFeed(id, {fetcher,onEvent:e=>queue.push(e),onStatus:s=>statuses.push(s.state)});
  t.after(()=>feed.stop());
  return {feed,queue,statuses,paths,setRows:v=>rows=v,setStatus:v=>status=v,setProvider:v=>provider=v,setFetch:v=>core=v};
}

test('normalizes actual SH summary and alternate match_info name; limits fixture links',async()=>{
  assert.deepEqual(normalizeMatch(fixture),{id,format:'Test',teams:[{name:'India',crest:'/india.png'},{name:'Australia'}],
    women:false,batting:'India',score:'17/1',over:'3.2',venue:'Cricket Ground',status:'Live'});
  const fetcher = async path => path === '/api/live' ? resp({matches:[]})
    : resp({ok:true,data:{id,name:'Nepal Women vs Maldives Women',type:'T20I',score:[]}});
  assert.equal((await findMatch(id,{fetcher})).women,true);
  assert.equal(await findMatch('../nope',{fetcher:()=>{throw new Error('not allowed')}}),null);
  assert.equal(await findMatch(id,{fetcher:async()=>resp({matches:[]})}),null);
});

test('raw delivery labels only; position and speed from structured telemetry, not prose',()=>{
  const raw = ball('m1',2,0,{wicket:true,kind:'caught',batsman:{name:'<A>'},bowler:'R',event:'C was keeper, long-on, spin',
    fielder:'Verified',telemetry:{direction:'cover',speedKph:132,arbitrary:'ignore'},score:'17/1'});
  const v = normalizeDelivery(raw);
  assert.deepEqual(v,{id:'m1',revision:0,phase:'delivery',kind:'wicket',runs:0,batter:'A',bowler:'R',
    nonStriker:'',keeper:'',fielder:'Verified',dismissal:'caught',bowlingStyle:'',
    telemetry:{direction:'cover',speedKph:132},score:'17/1',over:'3.2',status:''});
  assert.equal(normalizeDelivery({over:2,ball:1,commentary:'SIX'}),null);
  assert.equal(normalizeDelivery(ball(1,2,4)).kind,'runs');
  assert.equal(normalizeDelivery(ball(1,2,4,{bruns:4,four:false})).kind,'runs');
  assert.equal(normalizeDelivery(ball(1,2,4,{bruns:4})).kind,'four');
  assert.equal(normalizeDelivery(ball(1,2,1,{noball:true})).kind,'no-ball');
});

test('no requests before start; no first-snapshot replay; valid appended and revised rows emit once', async t => {
  const a = ball('a', 1, 0), b = ball('b',2,1), b2 = ball('b',2,2);
  const s = setup(t,[a]);
  await s.feed.poll(); assert.deepEqual(s.paths,[]);
  await s.feed.start(); assert.deepEqual(s.queue,[]);
  s.setRows([a,b]); await s.feed.poll(); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>[e.id,e.runs]),[['b',1]]);
  s.setRows([a,b2]); await s.feed.poll(); assert.equal(s.queue.length,1);
  await s.feed.poll(); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>[e.id,e.runs,e.revision]),[['b',1,0],['b',2,1]]);
  s.setRows([a,b,ball('c',3,0)]); await s.feed.poll();
  assert.equal(s.queue.at(-1).id,'c');
  s.setRows([a,b2,ball('c',3,4,{revision:2,corrected:true,four:true})]); await s.feed.poll();
  assert.deepEqual(s.queue.at(-1).kind,'four');
  assert.equal(s.queue.at(-1).revision,2);
});

test('stale historical backfill, provider swap and duplicate IDs do not turn into new plays', async t => {
  const a=ball('a',2,0), b=ball('b',3,1), s=setup(t,[a]);
  await s.feed.start();
  s.setRows([ball('old',1,4),a,b,b]); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>e.id),['b']);
  s.setProvider('other');
  s.setRows([ball('other-a',2,0),ball('other-b',3,1),ball('other-c',4,0)]);
  await s.feed.poll(); assert.deepEqual(s.queue.map(e=>e.id),['b']);
  s.setRows([ball('other-c',4,0),ball('other-d',5,6,{six:true})]);
  await s.feed.poll(); assert.deepEqual(s.queue.map(e=>e.id),['b','other-d']);
});

test('one physical delivery after a wide may use the same published ball number', async t => {
  const a=ball('wide',1,1,{wide:true}), s=setup(t,[a]);
  await s.feed.start();
  const b=ball('real',1,4,{four:true});
  s.setRows([a,b]); await s.feed.poll(); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>e.id),['real']);
});

test('ID-less provider deliveries keep same-coordinate extras distinct', async t => {
  const a=ball(undefined,1,1,{wide:true}), b=ball(undefined,1,0), s=setup(t,[a]);
  await s.feed.start();
  s.setRows([a,b]); await s.feed.poll(); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>e.kind),['dot']);
});

test('explicit phases only; suppress animations during a phase; omitted phase does not mean resumed', async t => {
  for (const [status, phase] of [['Tea','tea'],['Day 2 - Lunch','lunch'],['Innings break','innings-break'],
    ['Stumps - Day 2','stumps'],['Rain delay','rain'],['India won by 10 runs','result']]) {
    assert.equal(normalizePhase({status})?.phase,phase);
  }
  assert.equal(normalizePhase({status:'Team needs 20 runs to win'}),null);
  assert.equal(normalizePhase({status:'Toss delayed'}),null);
  const a=ball('a',1,0), b=ball('b',2,2), c=ball('c',3,0), d=ball('d',4,1);
  const s=setup(t,[a],'Tea');
  await s.feed.start();
  s.setRows([a,b]); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>e.phase),['tea']);
  s.setStatus(''); s.setRows([a,b,c]); await s.feed.poll(); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>e.phase),['tea']);
  s.setStatus('Play has resumed'); await s.feed.poll(); await s.feed.poll();
  s.setRows([a,b,c,d]); await s.feed.poll();
  assert.deepEqual(s.queue.map(e=>e.phase),['tea','resumed','delivery']);
});

test('hidden, interrupted, and stopped clients do not overlap or enqueue extra fetches', async t => {
  const vis={hidden:true,addEventListener:(_,f)=>vis.fn=f,removeEventListener:()=>delete vis.fn};
  let calls=0, aborts=0, launch;
  const waiting = new Promise(resolve=>launch=resolve);
  const feed=createMatchFeed(id,{visibility:vis,fetcher:async (p,{signal})=>{
    calls++;
    if (p==='/api/live') return resp({matches:[fixture]});
    return new Promise((_,reject)=>{
      signal.addEventListener('abort',()=>{aborts++;reject(new Error('aborted'));},{once:true});
      launch();
    });
  }});
  t.after(()=>feed.stop());
  await feed.start(); await feed.poll(); assert.equal(calls,0);
  vis.hidden=false; vis.fn(); await waiting;
  const p=feed.poll(); assert.equal(feed.poll(),p);
  vis.hidden=true; vis.fn(); await p;
  assert.equal(calls,2); assert.equal(aborts,1);
  feed.stop(); assert.equal(vis.fn,undefined);
  await feed.poll(); assert.equal(calls,2);
});

test('unavailable and empty feeds report honest state, not delivery or guessed breaks', async t => {
  const s=setup(t,[],'');
  await s.feed.start();
  assert.equal(s.statuses.at(-1),'no-data'); assert.deepEqual(s.queue,[]);
  s.setFetch(()=>{throw new Error('offline')}); await s.feed.poll();
  assert.equal(s.statuses.at(-1),'offline'); assert.deepEqual(s.queue,[]);
});

test('authorization flag is retained only from structured telemetry',()=>{
 const raw={id:'12.2',inning:1,over:12,ball:2,runs:4,shotType:'cover drive',commentary:'through cover'};
 assert.equal(normalizeDelivery(raw).telemetry.authorized,undefined);
 assert.equal(normalizeDelivery({...raw,authorized:true}).telemetry.authorized,undefined);
 assert.deepEqual(normalizeDelivery({...raw,telemetry:{authorized:true,zone:'cover'}}).telemetry,{shotType:'cover drive',authorized:true,zone:'cover'});
});
