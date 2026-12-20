// Public projection and ordered delivery from an injected durable outbox.

const idOk = x => typeof x === 'string' && /^[\w-]{3,60}$/.test(x);
const text = (x, limit = 100) => typeof x === 'string' && !/[<>\x00-\x1f]/.test(x) ? x.trim().slice(0, limit) : '';
const integer = (x, lo, hi) => Number.isInteger(x) && lo <= x && x <= hi;
const knownStatus = new Set(['setup','live','break','done']);

function cleanSnapshot(id, config, data, savedBalls) {
  if (!idOk(id) || !config || !['wbb','shared'].includes(config.source)) return null;
  const f = config.fixture;
  if (!f || f.id !== id || !text(f.name) || !text(f.matchType) ||
      !Array.isArray(f.teams) || f.teams.length !== 2 || f.teams.some(t => !text(t) || text(t) !== t) ||
      f.teams[0] === f.teams[1] || typeof f.dateTimeGMT !== 'string' ||
      !/(?:Z|[+-]\d{2}:\d{2})$/.test(f.dateTimeGMT) || !Number.isFinite(Date.parse(f.dateTimeGMT))) return null;
  const fixture = {id, name:text(f.name), teams:[...f.teams], dateTimeGMT:f.dateTimeGMT, matchType:text(f.matchType)};
  for (const k of ['venue','status','series','seriesId','matchNumber','category','division']) if (text(f[k])) fixture[k] = text(f[k]);
  let innings, balls;
  const m = data?.m;
  const matchMetadata = m?.id === id && knownStatus.has(m.status) && m.a !== m.b &&
    data?.teams?.[m.a]?.name === fixture.teams[0] && data?.teams?.[m.b]?.name === fixture.teams[1];
  if (config.source === 'shared' && !matchMetadata) return null;
  if (matchMetadata) {
    fixture.matchStarted = m.status !== 'setup';
    fixture.matchEnded = m.status === 'done';
    if (fixture.matchEnded && text(m.result)) fixture.status = text(m.result);
  } else {
    if (typeof f.matchStarted !== 'boolean' || typeof f.matchEnded !== 'boolean') return null;
    fixture.matchStarted = f.matchStarted;
    fixture.matchEnded = f.matchEnded;
  }
  if (fixture.matchEnded && !fixture.matchStarted) return null;
  if (config.source === 'wbb') {
    if (!Array.isArray(config.innings)) return null;
    innings = config.innings.map(row=>({key:row?.key,team:row?.team}));
    balls = savedBalls ?? [];
  } else {
    // Shared format supports true six-ball innings only. Other house rules and
    // non-delivery score adjustments can't be truthfully encoded in WBB.
    const rules=m.rules||{};
    if ((m.bpo != null && +m.bpo !== 6) || (m.nbp != null && +m.nbp !== 1) || (rules.bpo != null && rules.bpo !== 6) || (rules.ballsPerOver != null && rules.ballsPerOver !== 6) ||
        (rules.nbPenalty != null && rules.nbPenalty !== 1) || (rules.nbRuns != null && rules.nbRuns !== 1) ||
        !Array.isArray(m.innings) || m.innings.length>8) return null;
    const teamFor = tid => tid === m.a ? fixture.teams[0] : tid === m.b ? fixture.teams[1] : null;
    const nameOf = pid => typeof pid==='string' && /^[\w-]{1,80}$/.test(pid) ? text(data?.players?.[pid]?.name,80) : '';
    const entries = m.innings.length ? m.innings : [{bat:m.firstBat,ev:[]}];
    innings = entries.map((i,index)=>({key:String(index+1),team:teamFor(i?.bat)}));
    balls=[];
    for (const [index,i] of entries.entries()) {
      if (!i||!Array.isArray(i.ev)||i.pen?.length||i.dis?.length) return null;
      let legal=0;
      for (const e of i.ev) {
        if (!e || !integer(e.r,0,12) || !['','wd','nb','b','lb'].includes(e.x) || balls.length>=1500) return null;
        const kind=['wd','nb'].includes(e.x)?e.x:'legal';
        const wicket=!!e.w;
        balls.push({n:balls.length+1,inning:String(index+1),over:Math.floor(legal/6),ball:legal%6+1,kind,
          runs:e.r+Number(kind!=='legal'),bat:e.x===''||kind==='nb'?e.r:0,ex:['b','lb'].includes(e.x)?e.x:'',
          wicket,wicketType:typeof e.w==='string'?e.w:'',batsman:nameOf(e.bt),bowler:nameOf(e.bl),out:nameOf(e.out)});
        if (kind==='legal') legal++;
      }
    }
  }
  if (!Array.isArray(balls)||balls.length>1500||(!fixture.matchStarted&&balls.length)||!innings.length||innings.length>8) return null;
  const indexes=new Map();
  for (const [index,i] of innings.entries()) {
    if (!text(i.key,80)||text(i.key,80)!==i.key||!fixture.teams.includes(i.team)||indexes.has(i.key)) return null;
    indexes.set(i.key,{index,legal:0,wickets:0});
  }
  let lastN=0,lastInning=-1;
  const safeBalls=[];
  for (const b of balls) {
    const i=indexes.get(b?.inning);
    if (!i || i.index<lastInning || (lastInning<0 ? i.index!==0 : i.index>lastInning+1) ||
        !integer(b.n,lastN+1,1e8) ||
        b.over!==Math.floor(i.legal/6)||b.ball!==i.legal%6+1||b.over>200 ||
        !integer(b.runs,0,12)||!integer(b.bat,0,Math.min(b.runs,7))||typeof b.wicket!=='boolean') return null;
    const ex=b.ex||'', kind=b.kind;
    if (kind==='wd' ? (b.bat!==0||b.runs<1||ex) :
        kind==='nb' ? (b.runs<=b.bat||ex) :
        kind==='legal' ? (ex ? !['b','lb'].includes(ex)||b.bat!==0||b.runs===0 : b.runs!==b.bat) : true) return null;
    if (b.wicket && ++i.wickets>10) return null;
    const row={n:b.n,inning:b.inning,over:b.over,ball:b.ball,kind,runs:b.runs,bat:b.bat,wicket:b.wicket};
    if (ex) row.ex=ex;
    for (const k of ['batsman','bowler','wicketType']) if (text(b[k],80)) row[k]=text(b[k],80);
    const out=text(b.dismissedBatter||b.out,80);
    if (out&&b.wicket) row.dismissedBatter=out;
    for (const [k,runs] of [['four',4],['six',6]]) {
      if (b[k]===true&&b.bat!==runs) return null;
      if (typeof b[k]==='boolean') row[k]=b[k];
    }
    safeBalls.push(row);
    lastN=b.n;lastInning=i.index;
    if(kind==='legal')i.legal++;
  }
  return {matchId:id,fixture,innings,balls:safeBalls};
}

export function createScorelineForwarder({env,store,log=console.warn,pollMs=750}){
  const noop={async enqueue(){return false},stop(){},async idle(){}};
  const secret=env.SCORELINE_BRIDGE_SECRET||'';
  let registry,base;
  if(!env.SCORELINE_BRIDGE_URL&&!secret)return noop;
  try{
    base=new URL(env.SCORELINE_BRIDGE_URL);
    const loopback=env.SCORELINE_BRIDGE_LOOPBACK_TEST==='1'&&!env.RENDER&&!env.RENDER_SERVICE_ID&&
      base.protocol==='http:'&&base.hostname==='127.0.0.1';
    if((!loopback&&base.origin!=='https://sh-scoreline.onrender.com')||
      base.username||base.password||base.pathname!=='/'||base.search||base.hash||
      !/^[!-~]{32,256}$/.test(secret)||!store)throw Error();
    registry=JSON.parse(env.SCORELINE_BRIDGE_FIXTURES_JSON||'{}');
    if(!registry||Array.isArray(registry)||typeof registry!=='object'||Object.keys(registry).length>100||
      Object.keys(registry).some(id=>!idOk(id)))throw Error();
  }catch{
    log('scoreline forwarder: disabled; invalid bridge, fixture registry or durable store configuration');
    return noop;
  }

  // Separate queues: recording does not wait for retrying HTTP delivery.
  const ingress=new Map(), active=new Map(), due=new Map(), failures=new Map();
  let halted=false;
  function retry(id,code){
    const attempt=(failures.get(id)||0)+1;
    failures.set(id,attempt);
    if(attempt===1||attempt%10===0)log('scoreline forwarder: retained queue head for retry'+(code?' (HTTP '+code+')':''));
    due.set(id,Date.now()+Math.min(60_000,pollMs*2**Math.min(attempt,10)));
  }
  async function drain(id){
    const item=await store.head(id);
    if(!item||halted)return;
    let status=0;
    try{
      const resp=await fetch(new URL('/v1/ingest/wbb/'+encodeURIComponent(id),base),{
        method:'PUT',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},
        body:item.body,signal:AbortSignal.timeout(8_000)
      });
      status=resp.status;
      if(status===200){
        const ack=await resp.json();
        if(ack?.ok!==true||ack.revision!==item.revision)throw Error('unexpected acknowledgement');
        await store.ack(id,item.revision);
        failures.delete(id);
        due.set(id,Date.now());
        return;
      }
      await resp.body?.cancel();
    }catch{status=0}
    if([400,404,409,413,422].includes(status)){
      await store.hold(id,item.revision);
      log('scoreline forwarder: paused a match queue for review (HTTP '+status+')');
      return;
    }
    retry(id,status);
  }
  function pump(){
    if(halted)return;
    const now=Date.now();
    for(const [id,at] of due){
      if(active.size>=12)break;
      if(at>now||active.has(id))continue;
      due.delete(id);
      const work=drain(id).catch(()=>retry(id,0)).finally(()=>{
        active.delete(id);
        if(!halted)queueMicrotask(pump);
      });
      active.set(id,work);
    }
  }
  for(const id of Object.keys(registry))due.set(id,0);
  const timer=setInterval(pump,pollMs);
  timer.unref?.();
  queueMicrotask(pump);
  return {
    enqueue(id,source,data,balls){
      if(halted||!idOk(id)||!Object.hasOwn(registry,id))return Promise.resolve(false);
      const cfg=registry[id];
      if(source==='wbb'&&cfg?.source!=='wbb')return Promise.resolve(false);
      let snapshot;
      try{snapshot=cleanSnapshot(id,cfg,data,balls)}catch{}
      if(!snapshot){
        log('scoreline forwarder: held an incomplete or unsupported fixture snapshot');
        return Promise.resolve(false);
      }
      const work=(ingress.get(id)||Promise.resolve()).then(async()=>{
        const saved=await store.append(id,snapshot);
        if(!saved){log('scoreline forwarder: held match queue until reconciliation');return false;}
        if(!due.has(id)&&!active.has(id))due.set(id,0);
        else if(active.has(id)&&!failures.has(id))due.set(id,0);
        pump();
        return true;
      }).catch(()=>{log('scoreline forwarder: durable enqueue failed');return false});
      ingress.set(id,work);
      void work.then(()=>{if(ingress.get(id)===work)ingress.delete(id)});
      return work;
    },
    stop(){halted=true;clearInterval(timer)},
    async idle(){await Promise.allSettled([...active.values(),...ingress.values()])}
  };
}
