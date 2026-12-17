import {pick,inningLabel} from './mobile-language.mjs';


function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const rows=v=>Array.isArray(v)?v:[];
const num=v=>v==null||v===''?null:Number(v);
const valid=v=>Number.isFinite(v)&&v>=0;
const inks=['#38bdf8','#f59e0b'];
export function wormSegments(pts,bpo){
 const result=[];let run=[],prior=0,priorBalls=0;
 const end=()=>{if(run.length)result.push(run);run=[];};
 for(const p of rows(pts)){
  const ov=num(p?.over),runs=num(p?.runs);
  if(!Number.isSafeInteger(ov)||ov<1||!valid(runs)){end();prior=0;priorBalls=0;continue;}
  const legalBalls=num(p.legalBalls)??ov*bpo;
  if(!Number.isSafeInteger(legalBalls)||legalBalls<(ov-1)*bpo||legalBalls>ov*bpo){end();prior=0;priorBalls=0;continue;}
  if(prior+1!==ov||legalBalls<=priorBalls)end();
  if(!run.length&&ov===1)run.push({legalBalls:0,runs:0,wicketCount:0});
  run.push({legalBalls,runs,wicketCount:valid(num(p.wicketCount))?Number(p.wicketCount):0});
  prior=ov;priorBalls=legalBalls;
 }
 end();return result;
}
function buildWormSvg(innings,bpo,lang){
 const t=(a,b)=>pick(lang,a,b);
 const lines=innings.map(inn=>wormSegments(inn?.points,bpo));
 const pts=lines.flat(2);
 if(!pts.length)return '<p>'+t('No recorded innings progression.','నమోదైన పరుగుల పురోగతి లేదు.')+'</p>';
 const w=480,h=190,x0=40,y0=14,bottom=153;
 const last=Math.max(bpo,...pts.map(p=>p.legalBalls)), maximum=Math.max(10,...pts.map(p=>p.runs));
 const x=b=>(x0+b/last*(w-x0-15)).toFixed(1),y=r=>(bottom-r/maximum*(bottom-y0)).toFixed(1);
 const xticks=Array.from({length:Math.ceil(last/bpo)+1},(_,i)=>i).filter(i=>i*bpo<=last&&i%Math.max(1,Math.ceil(last/bpo/5))===0);
 const yticks=[0,Math.round(maximum/2),maximum];
 return `<svg role="img" aria-label="${t('Recorded cumulative runs by legal balls','చెల్లుబాటు బంతుల వారీగా నమోదైన మొత్తం పరుగులు')}" viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;background:#0f172a;border-radius:8px;display:block">
 ${yticks.map(r=>`<line x1="${x0}" x2="${w-15}" y1="${y(r)}" y2="${y(r)}" stroke="#334155"/><text x="${x0-6}" y="${Number(y(r))+4}" fill="#cbd5e1" font-size="12" text-anchor="end">${r}</text>`).join('')}
 ${xticks.map(o=>`<text x="${x(o*bpo)}" y="171" fill="#cbd5e1" text-anchor="middle" font-size="12">${o}</text>`).join('')}
 <text x="240" y="187" fill="#cbd5e1" font-size="12" text-anchor="middle">${t('Overs','ఓవర్లు')}</text>
 ${lines.map((series,i)=>series.map(seg=>{
  const path=seg.length>1?`<polyline fill="none" stroke="${inks[i]}" stroke-width="2.5" points="${seg.map(p=>x(p.legalBalls)+','+y(p.runs)).join(' ')}"/>`:'';
  return path+seg.filter(p=>p.wicketCount>0||seg.length===1).map(p=>`<circle cx="${x(p.legalBalls)}" cy="${y(p.runs)}" r="${p.wicketCount?4:2.5}" fill="${inks[i]}" stroke="#fff"><title>${p.runs} ${t('runs','పరుగులు')}${p.wicketCount?' · '+p.wicketCount+' '+t('wickets in over','ఓవర్‌లో వికెట్లు'):''}</title></circle>`).join('');
 }).join('')).join('')}</svg>`;
}
export function comparisonOvers(innings){
 const series=innings.map(inn=>new Map(rows(inn?.bars).filter(b=>Number.isSafeInteger(num(b?.over))&&num(b.over)>0&&num(b.over)<=1500&&valid(num(b.runs))).map(b=>[num(b.over),b])));
 const last=Math.max(0,...series.flatMap(m=>[...m.keys()]));
 return Array.from({length:last},(_,i)=>({over:i+1,bars:series.map(m=>m.get(i+1)??null)}));
}
function buildManhattanHtml(innings,lang){
 const t=(a,b)=>pick(lang,a,b), groups=comparisonOvers(innings);
 if(!groups.length)return '<p>'+t('No recorded over data.','నమోదైన ఓవర్ డేటా లేదు.')+'</p>';
 const max=Math.max(6,...groups.flatMap(g=>g.bars.map(b=>num(b?.runs)??0)));
 const cols=groups.map(g=>`<div style="width:26px;flex:0 0 26px;text-align:center">
 <div style="display:flex;justify-content:center;gap:2px;align-items:end;height:86px;border-bottom:1px solid #64748b">
 ${g.bars.map((b,i)=>{
  if(!b)return '<span style="width:9px"></span>';
  const r=num(b.runs),count=valid(num(b.wickets))?Number(b.wickets):0;
  return `<span title="${t('Over','ఓవర్')} ${g.over}: ${r} ${t('runs','పరుగులు')} · ${count} ${t('wickets','వికెట్లు')}" aria-label="${g.over}: ${r}" style="display:block;width:9px;height:${r?Math.max(2,r/max*70):2}px;background:${inks[i]};position:relative;border-radius:2px 2px 0 0">${count>0?`<i style="position:absolute;width:6px;height:6px;border:1px solid #fff;background:#f43f5e;top:-8px;left:1px;border-radius:100%"></i>`:''}</span>`;
 }).join('')}</div><span style="font-size:10px;color:#cbd5e1">${g.over}</span></div>`).join('');
 return `<div role="group" aria-label="${t('Side-by-side over runs','ఓవర్ పరుగుల పక్కపక్క పోలిక')}" style="display:flex;gap:2px;padding:8px;background:#0f172a;overflow-x:auto">${cols}</div>`;
}

export function renderJournalPanel(container, syncState,lang='te') {
  const t=(en,te)=>pick(lang,en,te);
  if (!container) return;
  try {
    const status = syncState?.status || 'idle';
    const view = syncState?.view || null;

    if (status === 'idle') {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    container.style.display = 'block';

    if (status === 'loading') {
      container.innerHTML = `<div style="padding:12px;color:#94a3b8;font-size:13px;background:#1e293b;border-radius:10px;">${t('Loading match charts…','మ్యాచ్ చార్ట్‌లు లోడ్ అవుతున్నాయి…')}</div>`;
      return;
    }

    if (!view) {
      container.innerHTML = `<div style="padding:12px;color:#94a3b8;font-size:13px;background:#1e293b;border-radius:10px;">${t('Charts unavailable','చార్ట్ అందుబాటులో లేదు')}</div>`;
      return;
    }

    const inn1 = view.scorecard?.innings1 || null;
    const inn2 = view.scorecard?.innings2 || null;
    const wormInn1 = view.charts?.worm?.find(w => w.inningNumber === 1) || null;
    const wormInn2 = view.charts?.worm?.find(w => w.inningNumber === 2) || null;
    const man=[1,2].map(n=>view.charts?.manhattan?.find(w=>w.inningNumber===n)??null);

    const badgeHtml = syncState?.stale
      ? `<span style="background:#b45309;color:#fef3c7;padding:2px 8px;border-radius:999px;font-size:11px;white-space:nowrap;">${esc(t('Update delayed','అప్‌డేట్ ఆలస్యం'))}</span>`
      : '';

    const rrrText='';
    const delta1 = inn1 && inn1.ballTotals.reconciledDelta !== 0 ? ` (${t('Adj','తేడా')}: ${inn1.ballTotals.reconciledDelta > 0 ? '+' : ''}${inn1.ballTotals.reconciledDelta})` : '';
    const delta2 = inn2 && inn2.ballTotals.reconciledDelta !== 0 ? ` (${t('Adj','తేడా')}: ${inn2.ballTotals.reconciledDelta > 0 ? '+' : ''}${inn2.ballTotals.reconciledDelta})` : '';

    container.innerHTML = `
      <div style="box-sizing:border-box;width:100%;background:#1e293b;border:1px solid #334155;border-radius:10px;padding:12px;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
          <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
            <strong style="font-size:14px;">${t('Match analytics','మ్యాచ్ విశ్లేషణ')} (${esc(view.format?.key || '')})</strong>
            ${badgeHtml}
          </div>
          <span style="font-size:11px;color:#94a3b8;">${t('Balls','బంతులు')+':'} ${view.counts?.providerBalls || 0}</span>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px;margin-bottom:10px;color:#cbd5e1;line-height:1.4;">
          ${inn1 ? `<div style="min-width:0;word-break:break-word;"><span style="color:#38bdf8;">●</span> ${esc(inn1.inning&&inningLabel(inn1.inning,lang))}: <b>${inn1.confirmed.runs ?? inn1.ballTotals.runs}/${inn1.confirmed.wickets ?? inn1.ballTotals.wickets}</b> (${esc(inn1.confirmed.overs || '')})${esc(delta1)}</div>` : ''}
          ${inn2 ? `<div style="min-width:0;word-break:break-word;"><span style="color:#f59e0b;">●</span> ${esc(inn2.inning&&inningLabel(inn2.inning,lang))}: <b>${inn2.confirmed.runs ?? inn2.ballTotals.runs}/${inn2.confirmed.wickets ?? inn2.ballTotals.wickets}</b> (${esc(inn2.confirmed.overs || '')})${esc(delta2)}${rrrText}</div>` : ''}
        </div>

        <div style="margin-bottom:10px;">
          <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">${t('Worm progression','పరుగుల పురోగతి')}</div>
          ${buildWormSvg([wormInn1,wormInn2],inn1?.ballsPerOver??inn2?.ballsPerOver??6,lang)}
        </div>

        <div>
          <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">${t('Manhattan','ఓవర్ పరుగుల చార్ట్')} · ${t('recorded runs by over','ఓవర్ వారీగా నమోదైన పరుగులు')}</div>
          ${buildManhattanHtml(man,lang)}
          <p style="font-size:11px;color:#cbd5e1;">${t('Dot above bar: wicket · Blank: no recorded data','బార్ పైన చుక్క: వికెట్ · ఖాళీ: నమోదు లేదు')}</p>
        </div>
      </div>
    `;
  } catch (err) {
    console.warn('[sh-journal-renderer] render skipped:', err);
  }
}
