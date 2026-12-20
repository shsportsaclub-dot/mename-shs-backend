import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {setTimeout as sleep} from 'node:timers/promises';
import {createScorelineForwarder} from '../scoreline-forwarder.mjs';
import {createJsonOutbox,createPostgresOutbox} from '../scoreline-outbox.mjs';

const id='match-one', fixture={id,name:'A vs B',teams:['A','B'],dateTimeGMT:'2026-12-20T06:00:00Z',matchType:'t20',matchStarted:true,matchEnded:false};
const ball=(runs)=>({n:1,inning:'1',over:0,ball:1,kind:'legal',runs,bat:runs,wicket:false,batsman:'Batter',bowler:'Bowler',by:'PRIVATE'});
const until=async fn=>{for(let i=0;i<90;i++){if(await fn())return;await sleep(30)}assert.fail('condition timed out')};

test('JSON outbox: two snapshots survive worker restart and retry in revision order',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'scoreline-durable-'));
  const requests=[];
  let ready=false;
  const api=createServer(async(req,res)=>{
    let raw='';for await(const c of req)raw+=c;
    const body=JSON.parse(raw);
    requests.push({body,method:req.method,auth:req.headers.authorization});
    if(!ready){res.writeHead(503);return res.end('{}')}
    res.writeHead(200,{'Content-Type':'application/json'});
    return res.end(JSON.stringify({ok:true,revision:body.revision}));
  });
  await new Promise(r=>api.listen(0,'127.0.0.1',r));
  const token='private-test-key-abcdefghijklmnopqrstuvwxyz';
  const config={env:{SCORELINE_BRIDGE_URL:'http://127.0.0.1:'+api.address().port,SCORELINE_BRIDGE_SECRET:token,SCORELINE_BRIDGE_LOOPBACK_TEST:'1',SCORELINE_BRIDGE_FIXTURES_JSON:JSON.stringify({[id]:{source:'wbb',fixture,innings:[{key:'1',team:'A'}]}})},pollMs:50,log:()=>{}};
  const fn=join(dir,'outbox.json');
  let worker;
  try{
    worker=createScorelineForwarder({...config,store:createJsonOutbox(fn)});
    assert.equal(await worker.enqueue(id,'wbb',undefined,[ball(1)]),true);
    assert.equal(await worker.enqueue(id,'wbb',undefined,[ball(2)]),true);
    await until(()=>requests.length>0);
    assert.ok(requests.every(r=>r.body.revision===1));
    worker.stop();
    await worker.idle();
    assert.equal(JSON.parse(JSON.parse(await readFile(fn,'utf8'))[id]).pending.length,2);
    ready=true;
    requests.length=0;
    worker=createScorelineForwarder({...config,store:createJsonOutbox(fn)});
    await until(async()=>JSON.parse(JSON.parse(await readFile(fn,'utf8'))[id]).pending.length===0);
    assert.deepEqual(requests.map(r=>r.body.revision),[1,2]);
    assert.deepEqual(requests.map(r=>r.body.balls[0].runs),[1,2]);
    assert.ok(requests.every(r=>r.method==='PUT'&&r.auth==='Bearer '+token&&!Object.hasOwn(r.body.balls[0],'by')));
  }finally{
    if(worker){worker.stop();await worker.idle()}
    api.closeAllConnections();api.close();
    await rm(dir,{recursive:true,force:true});
  }
});

test('PostgreSQL contract: concurrent writers CAS and stale ACK cannot delete a later row',async()=>{
  // Faithful text KV/CAS query harness, not a claim of a live Neon test.
  const map=new Map();
  const query=async(sql,p)=>{
    const [key,next,expected]=p;
    assert.match(key,/^scoreline-outbox:v1:/);
    if(sql.startsWith('select'))return {rows:map.has(key)?[{v:map.get(key)}]:[]};
    if(sql.startsWith('insert')){
      if(map.has(key))return {rows:[]};
      map.set(key,next);return {rows:[{k:key}]};
    }
    assert.match(sql,/^update kv set v=\$2 where k=\$1 and v=\$3 returning k/);
    if(map.get(key)!==expected)return {rows:[]};
    map.set(key,next);return {rows:[{k:key}]};
  };
  const a=createPostgresOutbox(query),b=createPostgresOutbox(query);
  const snapshot={matchId:id,fixture,innings:[],balls:[ball(1)]};
  await Promise.all([a.append(id,snapshot),b.append(id,{...snapshot,balls:[ball(2)]})]);
  assert.equal((await a.head(id)).revision,1);
  await Promise.all([a.ack(id,1),b.ack(id,1)]);
  assert.equal((await b.head(id)).revision,2);
  await a.ack(id,2);
  assert.equal(await b.head(id),null);
  await a.append(id,{...snapshot,balls:[ball(3)]});
  assert.equal((await b.head(id)).revision,3);
});
