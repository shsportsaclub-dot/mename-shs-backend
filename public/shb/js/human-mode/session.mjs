import { normalizeBallEvent } from './feed.mjs';

const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const key = v => typeof v === 'string' && /^[\w.:-]{1,128}$/.test(v) ? v
  : Number.isSafeInteger(v) && v >= 0 ? String(v) : null;
const idOf = value => key(value?.id ?? value?.playerId ?? value);
const obj = value => value && typeof value === 'object' && !Array.isArray(value);
const explicit = value => value === true || value === 1;
const no = value => value === false || value === 0;
const slug = v => typeof v === 'string' ? v.toLowerCase().trim().replace(/[ _]+/g, '-').slice(0,45) : null;

export function providerDelivery(matchId, raw) {
  const eventId=key(raw?.id ?? raw?.eventId), inningsId=key(raw?.inningsId ?? raw?.inning);
  if (!key(matchId)||!eventId||!inningsId) return null;
  const extra=obj(raw.extras)?raw.extras:{};
  const wide=integer(extra.wide) ?? (explicit(raw.wide)?1:no(raw.wide)?0:null);
  const noBall=integer(extra.noBall) ?? (explicit(raw.noball)?1:no(raw.noball)?0:null);
  const dismissal=obj(raw.dismissal) || explicit(raw.wicket) ? {
    kind:slug(raw.dismissal?.kind ?? raw.kind), playerId:idOf(raw.dismissal?.batter),
    fielderId:idOf(raw.dismissal?.fielder),
  }: no(raw.wicket)?false:null;
  return normalizeBallEvent({
    matchId,inningsId,eventId,sequence:integer(raw.sequence),revision:integer(raw.revision)??0,
    runs:integer(raw.runs??raw.total_runs),batRuns:integer(raw.bruns),
    over:integer(raw.over),ball:integer(raw.ball),
    boundary:explicit(raw.six)?'six':explicit(raw.four)?'four':no(raw.six)&&no(raw.four)?false:null,
    extras:{wide,noBall,bye:integer(extra.bye),legBye:integer(extra.legBye),penalty:integer(extra.penalty)},
    legalDelivery:wide>0||noBall>0?false:typeof raw.isLegal==='boolean'?raw.isLegal:null,
    dismissal,batterId:idOf(raw.batsman),nonStrikerId:idOf(raw.nonStriker),bowlerId:idOf(raw.bowler),
  });
}

export function messageForFixture(e,{parent,origin,matchId}) {
  const d=e?.data, b=d?.event;
  if (!parent || !matchId || e?.source!==parent || e.origin!==origin ||
      d?.shHuman!=='delivery' || d.version!==1 || !obj(b) ||
      b.matchId!==matchId || !key(b.inningsId) || !key(b.eventId) ||
      b.revision!=null&&integer(b.revision)===null ||
      b.sequence!=null&&(integer(b.sequence)===null||b.sequence===0) ||
      b.runs!=null&&integer(b.runs)===null ||
      b.boundary!=null&&b.boundary!==false&&b.boundary!=='four'&&b.boundary!=='six' ||
      b.legalDelivery!=null&&typeof b.legalDelivery!=='boolean') return null;
  return normalizeBallEvent(b);
}

export function mappedDelivery(e,{review=false}={}) {
  const boundary=e.boundary==='four'?4:e.boundary==='six'?6:null;
  return Object.freeze({
    matchId:e.matchId,inningsId:e.inningsId,eventId:e.eventId,revision:e.revision,
    boundary,dismissal:slug(e.dismissal?.kind),isLegal:e.legalDelivery,teamRuns:e.runs,batRuns:e.batRuns,
    extras:e.extras,actors:Object.freeze({striker:e.batterId,nonStriker:e.nonStrikerId,bowler:e.bowlerId,fielder:e.dismissal?.fielderId??null}),
    // The currently integrated feed supplies no independently verified world-space trace.
    evidence:review?e.rehearsal:Object.freeze({}),scoreAfter:review?e.scoreAfter:null,
    label:scoreLine(e),
  });
}

const rules=Object.freeze({
  reference:[
    [6,'six','lofted-drive','fast'],[6,'six','pull','fast'],
    [0,false,'forward-defence','fast'],[0,false,'leave','fast'],
    [0,false,'cut-shot','fast'],[0,false,'withdraw','fast'],
  ],
  variations:[
    [1,false,'flick','off-spin'],[2,false,'cover-drive','off-spin'],[4,'four','straight-drive','leg-spin'],
    [7,'six','lofted-drive','leg-spin',null,{noBall:1}],
    [1,false,'leave','leg-spin',null,{wide:1}],
    [0,false,'leave','fast','bowled'],[0,false,'push','medium','run-out'],[0,false,'pull','medium','caught'],
  ],
});
export function rehearsalDeliveries(keyName) {
  let runs=0,wickets=0,legalBalls=0;
  return Object.freeze((rules[keyName]??rules.reference).map(([n,boundary,shotType,bowlingProfile,dismissal,extras],i)=>{
    const legalDelivery=!extras; runs+=n;wickets+=dismissal?1:0;legalBalls+=Number(legalDelivery);
    const event=normalizeBallEvent({matchId:'sh-rehearsal',inningsId:keyName==='variations'?'2':'1',
      eventId:`review-${i+1}`,sequence:i+1,revision:0,boundary,legalDelivery,runs:n,
      batRuns:extras?.wide?0:extras?.noBall?n-1:n,extras,dismissal:dismissal?{kind:dismissal}:false});
    return Object.freeze({...event,rehearsal:Object.freeze({shotType,bowlingProfile,source:'SH rehearsal'}),
      scoreAfter:Object.freeze({runs,wickets,legalBalls})});
  }));
}

export function scoreLine(e) {
  const parts=[];
  if(e.extras?.wide>0)parts.push('Wide');
  if(e.extras?.noBall>0)parts.push('No ball');
  if (e.boundary==='six') parts.push('Six');
  if (e.boundary==='four') parts.push('Four');
  if (e.dismissal) parts.push(({bowled:'Bowled','run-out':'Run out',caught:'Caught',stumped:'Stumped',lbw:'LBW'})[slug(e.dismissal.kind)]??'Wicket');
  if (!parts.length&&e.runs!==null) parts.push(e.runs===0?'Dot ball':e.runs===1?'One run':`${e.runs} runs`);
  return parts.join(' · ')||'Score update';
}
