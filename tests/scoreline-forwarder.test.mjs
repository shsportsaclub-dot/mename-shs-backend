import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHmac,randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';

async function port(){
  const server=createServer();
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const p=server.address().port;
  await new Promise(r=>server.close(r));
  return p;
}
async function eventually(fn){
  for(let i=0;i<100;i++){
    try{const x=await fn();if(x)return x;}catch{}
    await wait(40);
  }
  assert.fail('Expected saved update did not reach receiver');
}

test('real scorer routes forward an opted-in public ball, its undo and match updates',{skip:!process.env.SCORELINE_TEST_RECEIVER},async()=>{
  assert.ok(process.env.SCORELINE_TEST_RECEIVER,'Set SCORELINE_TEST_RECEIVER to the isolated Scoreline source directory');
  const dir=mkdtempSync(join(tmpdir(),'scoreline-test-'));
  const scorerPort=await port(), receiverPort=await port(), session=randomBytes(32).toString('hex'), bridge=randomBytes(32).toString('hex');
  const clean={...process.env,DATABASE_URL:'',TRACKER:'0',RENDER:'',RENDER_SERVICE_ID:'',SCORELINE_WRITE_TOKEN:''};
  delete clean.RENDER;
  delete clean.DATABASE_URL;
  delete clean.RENDER_SERVICE_ID;
  delete clean.SCORELINE_WRITE_TOKEN;
  const id='wbb-test', local='shared-test', spectator='practice-only';
  const stamp='2026-12-20T06:00:00Z';
  const first={fixture:{id,name:'A vs B',teams:['A','B'],dateTimeGMT:stamp,matchType:'T20',matchStarted:true,matchEnded:false},innings:[{key:'1',team:'A'}]};
  const mid='partial-match';
  const registry={ [mid]:{source:'wbb',...first,fixture:{...first.fixture,id:mid}}, [id]:{source:'wbb',...first}, [local]:{source:'shared',fixture:{...first.fixture,id:local}}};
  const concurrentIds=Array.from({length:12},(_,i)=>'scorer-parallel-'+i);
  for(const mid of concurrentIds)registry[mid]={source:'wbb',...first,fixture:{...first.fixture,id:mid}};
  const p='+919000000001';
  const pay=Buffer.from(JSON.stringify({p,e:Date.now()+600000})).toString('base64url');
  const authorization='Bearer '+pay+'.'+createHmac('sha256',session).update(pay).digest('base64url');
  const file=join(dir,'data.json'), outbox=file+'.scoreline-outbox.json';
  const outboxIDs=()=>Object.keys(JSON.parse(readFileSync(outbox,'utf8')));
  writeFileSync(file, JSON.stringify({users:{[p]:{name:'Private Scorer',role:'scorer'}},shared:{}}));
  const receiver='http://127.0.0.1:'+receiverPort;
  const sender='http://127.0.0.1:'+scorerPort;
  const child=(exe,args,extra)=>spawn(exe,args,{env:{...clean,...extra},stdio:'inherit'});
  const py=spawn('python3',['scoreline.py'],{cwd:process.env.SCORELINE_TEST_RECEIVER,env:{...clean,HOST:'127.0.0.1',PORT:String(receiverPort),SCORELINE_READ_TOKEN:randomBytes(32).toString('hex'),SCORELINE_BRIDGE_SECRET:bridge,SCORELINE_DB_PATH:join(dir,'s.db')},stdio:'inherit'});
  const env={PORT:String(scorerPort),SESSION_SECRET:session,DATA_FILE:file,SCORELINE_BRIDGE_URL:receiver,SCORELINE_BRIDGE_SECRET:bridge,SCORELINE_BRIDGE_FIXTURES_JSON:JSON.stringify(registry),SCORELINE_BRIDGE_LOOPBACK_TEST:'1'};
  let server=child('node',['server.js'],env);
  const scoreAt=async(mid)=>{const r=await fetch(receiver+'/api/match-journal?id='+mid);return r.ok?await r.json():null;};
  const call=async(method,path,data)=>{const r=await fetch(sender+path,{method,headers:{authorization,'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,200,await r.text());};
  const wbb={inning:'1',over:0,ball:1,runs:1,bat:1,kind:'legal',batsman:'Public Batter',bowler:'Public Bowler'};
  const streamAbort=new AbortController();
  try{
    await eventually(async()=> (await fetch(receiver+'/health')).ok && (await fetch(sender+'/health')).ok);
    await call('POST','/api/wbb/'+spectator,wbb);
    await call('POST','/api/wbb/'+mid,{...wbb,over:12,ball:3});
    await call('POST','/api/wbb/'+mid,{...wbb,over:12,ball:4});
    await call('POST','/api/wbb/'+id,wbb);
    const firstBall=await eventually(async()=>await scoreAt(id));
    assert.equal(firstBall.journal.balls[0].runs,1);
    assert.ok(!JSON.stringify(firstBall).match(/Private Scorer|9000000001/));
    assert.equal(await scoreAt(spectator),null);
    assert.equal((await (await fetch(sender+'/api/wbb/'+mid)).json()).n,2);
    assert.equal(await scoreAt(mid),null);
    assert.ok(!outboxIDs().includes(mid));
    await call('POST','/api/wbb/'+id,{undo:true});
    const correction=await eventually(async()=>{const x=await scoreAt(id);return x?.revision>firstBall.revision&&x;});
    assert.equal(correction.journal.balls.length,0);
    const shared=status=>({data:{m:{id:local,a:'a',b:'b',status,firstBat:'a',innings:[{bat:'a',ev:[{r:0,x:'',w:'Bowled',out:'pa',bt:'pa',bl:'pb'}]}]},teams:{a:{name:'A'},b:{name:'B'}},players:{pa:{name:'Batter',phone:p},pb:{name:'Bowler'}}}});
    await call('PUT','/api/shared/matches/'+local,shared('live'));
    const match=await eventually(async()=>await scoreAt(local));
    assert.equal(match.journal.balls[0].wicket,true);
    assert.equal(match.journal.balls[0].dismissedBatter,'Batter');
    assert.ok(!JSON.stringify(match).includes(p));
    await call('PUT','/api/shared/matches/'+local,shared('done'));
    const end=await eventually(async()=>{const x=await scoreAt(local);return x?.journal.ended&&x;});
    const archived=await(await fetch(receiver+'/api/match-archive?date=2026-12-20')).json();
    assert.ok(archived.matches.some(m=>m.id===local));
    // The persisted per-match revision must still advance after a scorer restart.
    await new Promise(r=>{server.once('exit',r);server.kill();});
    server=child('node',['server.js'],env);
    await eventually(async()=> (await fetch(sender+'/health')).ok);
    await call('PUT','/api/shared/matches/'+local,shared('live'));
    await eventually(async()=>{const x=await scoreAt(local);return x?.revision>end.revision&&!x.journal.ended;});
    assert.ok(outboxIDs().length>=2);

    const stream=await fetch(receiver+'/api/stream',{signal:AbortSignal.any([streamAbort.signal,AbortSignal.timeout(4500)])});
    assert.equal(stream.status,200);
    const reader=stream.body.getReader();
    const decoder=new TextDecoder();
    let buffered='';
    async function next(){
      while(!buffered.includes('\n\n')){
        const part=await reader.read();assert.equal(part.done,false);
        buffered+=decoder.decode(part.value,{stream:true});
      }
      const at=buffered.indexOf('\n\n'), frame=buffered.slice(0,at);
      buffered=buffered.slice(at+2);
      return frame;
    }
    assert.match(await next(),/^event: ready/m);
    const start=performance.now();
    await Promise.all(concurrentIds.map(mid=>call('POST','/api/wbb/'+mid,wbb)));
    const received=new Set();
    while(received.size<12){
      const frame=await next();
      const body=frame.split('\n').find(line=>line.startsWith('data: '));
      assert.match(frame,/^event: match/m);
      const {matchId,revision}=JSON.parse(body.slice(6));
      assert.ok(concurrentIds.includes(matchId));
      const verified=await scoreAt(matchId);
      assert.equal(verified.revision,revision);
      assert.equal(verified.journal.balls[0].runs,1);
      received.add(matchId);
    }
    console.log('12 scorer PUT snapshots streamed and read back after '+Math.round(performance.now()-start)+' ms (local)');
  }finally{streamAbort.abort();server.kill();py.kill();rmSync(dir,{recursive:true,force:true});}
});
