const formats={T20:[120,6],ODI:[300,6],T10:[60,6],THE_HUNDRED:[100,5],'90_BALLS':[90,6],SUPER_6:[36,6]};
const unsigned=v=>/^(?:0|[1-9]\d*)$/.test(String(v??''))&&Number.isSafeInteger(Number(v))?Number(v):null;
export function firstInningsProjection(match,format){
 const key=String(format??match?.type??match?.matchType??'').trim().toUpperCase().replace(/[ -]+/g,'_');
 const rules=Object.hasOwn(formats,key)?formats[key]:null;
 if(!rules||match?.started!==true||match.ended!==false||match.score?.length!==1)return null;
 const row=match.score[0], status=[match.status,match.note].filter(Boolean).join(' ');
 if(!/\binnings?\s+1$/i.test(String(row?.inning??'').trim())||row.target!=null&&Number(row.target)>0||
    /\b(?:super over|innings break|innings closed|all out|needs? \d+ runs?|abandon(?:ed)?|no result)\b/i.test(status))return null;
 const [standard,group]=rules;
 const explicit=row.allocatedBalls??row.maxBalls??match.allocatedBalls??match.maxBalls;
 if(explicit==null&&/\b(?:dls|d\/l|rain|revised|reduced|adjusted|duckworth|vjd)\b/i.test(status))return null;
 const allocation=explicit==null?standard:unsigned(explicit);
 const over=/^(\d+)(?:\.(\d))?$/.exec(String(row.o??''));
 const slot=over?Number(over[2]??0):group;
 const played=over&&slot<group?Number(over[1])*group+slot:0;
 const runs=unsigned(row.r),wickets=unsigned(row.w);
 if(played<=0||!allocation||played>=allocation||runs===null||wickets===null||wickets>=10)return null;
 const projected=Math.round(runs*allocation/played);
 return Number.isSafeInteger(projected)?{runs:projected,ballsLeft:allocation-played}:null;
}
