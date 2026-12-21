/* Watch live: every match screen (world cricket, our own cricket matches, football, tennis, kabaddi, badminton,
   volleyball and the other sports) gets one "Watch live" card, filled in automatically by the server:
   - a player that picks the best legal source: our own stream > official YouTube live > a free-TV channel run by its
     own broadcaster (health-checked) > the labelled DEMO FEED,
   - the live score bar fixed under the video (batting side left, bowling side right),
   - the official broadcaster for the viewer's country, as buttons to the rights holder's own app,
   - "How this match was linked": every channel the playlists offered for this match, linked or rejected with the reason. */
(()=>{
 'use strict';
 if(typeof window.XV!=='object'||typeof render!=='function')return;
 const L={te:{t:'లైవ్ చూడండి',off:'అధికారిక ప్రసారం',how:'ఈ మ్యాచ్ ఎలా లింక్ అయింది',demo:'డెమో ఫీడ్',src:'వీడియో',d3:'3D లైవ్',d3play:'3D లైవ్ చూడండి',anim:'యానిమేటెడ్ లైవ్',animtag:'యానిమేటెడ్ లైవ్ · నిజ సమయ స్కోర్, వీడియో కాదు'},hi:{t:'लाइव देखें',off:'आधिकारिक प्रसारण',how:'यह मैच कैसे जुड़ा',demo:'डेमो फ़ीड',src:'वीडियो',d3:'3D लाइव',d3play:'3D लाइव देखें',anim:'एनिमेटेड लाइव',animtag:'एनिमेटेड लाइव · रियल-टाइम स्कोर, वीडियो नहीं'}};
 const tr=(k,en)=>{const l=(window.S&&S.settings&&S.settings.lang)||'en';return (L[l]&&L[l][k])||en};
 const H=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const API=()=>((typeof apiBase==='function'&&apiBase())||'');
 const cache=new Map(),choice=new Map(),failed=new Map();
 const country=()=>String((typeof viewerISO==='function'&&viewerISO())||(S.prefs&&S.prefs.country)||'IN').toUpperCase().slice(0,2)||'IN';

 // ---- one shape for every kind of match screen ----
 function cricketBar(m){   // world (provider) cricket: batting side = team of the latest innings
  const sc=Array.isArray(m.score)?m.score:[],tm=(m.teams||[]).slice(0,2);if(tm.length<2)return null;
  const of=t=>sc.filter(x=>String(x.inning||'').toLowerCase().startsWith(String(t.name||'').toLowerCase()));
  const last=sc[sc.length-1];let bat=0;if(last){const i=tm.findIndex(t=>String(last.inning||'').toLowerCase().startsWith(String(t.name||'').toLowerCase()));if(i>=0)bat=i}
  const txt=t=>{const L2=of(t);return L2.length?L2.map(x=>x.r+'/'+x.w+(x.o!=null?' ('+x.o+')':'')).join(' & '):'Yet to bat'};
  const a=tm[bat],b=tm[1-bat];return{left:{n:a.short||a.name,s:sc.length?txt(a):''},right:{n:b.short||b.name,s:sc.length?txt(b):''},status:m.status||''}}
 function localCricketBar(m){try{const tn=id=>{const t=T(id)||{};return t.short||t.name||''},inn=m.innings&&m.innings[m.cur];if(!inn)return{left:{n:tn(m.a),s:''},right:{n:tn(m.b),s:''},status:m.status||''};
  const bat=inn.bat,bowl=bat===m.a?m.b:m.a,c=calc(m,m.cur),lg=inn.ev.reduce((n,e)=>n+((e.x==='wd'||e.x==='nb')?0:1),0),prev=m.cur>0?calc(m,0):null;
  return{left:{n:tn(bat),s:c.runs+'/'+c.wk+' ('+fmtOv(lg)+')'},right:{n:tn(bowl),s:prev?prev.runs+'/'+prev.wk:'Bowling'},status:m.target?('Target '+m.target):''}}catch(e){return null}}
 function homeAway(m,unit){const h=m.home||{},a=m.away||{},v=x=>x==null?'':String(x);return{left:{n:h.short||h.name,s:v(h[unit])},right:{n:a.short||a.name,s:v(a[unit])},status:m.live?'LIVE':''}}
 function current(){
  const v=UI.view;
  try{
   if(v==='wmatch'&&UI.wm&&UI.wm.m){const m=UI.wm.m;return{key:'w'+m.id,sport:'cricket',teams:(m.teams||[]).map(t=>({name:t.name,short:t.short})),series:m.seriesName||m.series||'',name:m.name||'',live:!!(m.started&&!m.ended),ended:!!m.ended,bar:cricketBar(m)}}
   if(v==='match'&&typeof curM==='function'){const m=curM();if(!m||!m.a)return null;const t=id=>{const x=T(id)||{};return{name:x.name||'',short:x.short||''}},tour=(S.tours||[]).find(x=>x.id===m.tid);return{key:'m'+m.id,sport:'cricket',teams:[t(m.a),t(m.b)],series:tour?tour.name:'',name:'',live:m.status==='live'||m.status==='break',ended:m.status==='done',local:true,bar:localCricketBar(m)}}
   if(v==='fbmatch'&&UI.fb&&UI.fb.m){const m=UI.fb.m;return{key:'f'+m.id,sport:'football',teams:[m.home,m.away].map(t=>({name:t.name,short:t.short})),series:m.league||'',name:'',live:!!m.live,ended:!!m.ended,bar:homeAway(m,'goals')}}
   if(v==='sxmatch'&&UI.sxm){const X=UI.sxm,m=((UI.sx&&UI.sx[X.sp]||{}).list||[]).find(q=>q.id===X.id);if(!m)return null;return{key:'x'+X.sp+'-'+m.id,sport:String(X.sp||'').replace(/_/g,' '),teams:[m.home,m.away].map(t=>({name:t.name,short:t.short})),series:m.league||'',name:'',live:!!m.live,ended:!!m.ended,bar:homeAway(m,'score')}}
   if(v==='sgame'&&typeof sgCur==='function'){const m=sgCur();if(!m)return null;return{key:'s'+m.id,sport:m.sport||'',teams:(m.tn||[]).map(n=>({name:n})),series:m.league||'',name:'',live:!m.result&&m.ph!=='end',ended:!!m.result||m.ph==='end',local:true,bar:{left:{n:(m.tn||[])[0]||'',s:''},right:{n:(m.tn||[])[1]||'',s:''},status:''}}}
  }catch(e){}
  return null}

 async function load(d){
  const c=cache.get(d.key);if(c&&(c.loading||Date.now()-c.t<60e3))return;
  cache.set(d.key,{...(c||{}),loading:true,t:Date.now()});
  let data=null;
  try{const r=await fetch(API()+'/api/watch-options',{method:'POST',headers:{'Content-Type':'application/json',...(S.tok?{Authorization:'Bearer '+S.tok}:{})},body:JSON.stringify({match:{key:d.key,sport:d.sport,teams:d.teams,series:d.series,name:d.name},country:country(),lang:(S.settings&&S.settings.lang)||'en'}),signal:globalThis.AbortSignal&&AbortSignal.timeout?AbortSignal.timeout(20000):undefined});data=await r.json()}catch(e){data={ok:false,error:'Could not reach the server'}}
  const before=JSON.stringify((c&&c.data)||null);cache.set(d.key,{t:Date.now(),data});
  const now=current();if(now&&now.key===d.key&&JSON.stringify(data)!==before)render();
 }

 function sources(d,data){
  let list=((data&&data.play)||[]).filter(s=>!(d.local&&s.kind==='own'));   // our own matches already show their stream in the Live stream card
  list=list.filter(s=>!(failed.get(d.key)||new Set()).has(s.url||s.embed));
  // every match always has something to watch: world cricket gets the Scoring Heroes 3D live of this very match,
  // every other match (football, tennis, our own matches...) gets the animated live score; no test video is ever shown
  if(d.sport==='cricket'&&/^w/.test(d.key))list.push({name:tr('d3','3D Live'),kind:'3d',type:'3d',embed:API()+'/virtual-live?id='+encodeURIComponent(d.key.slice(1))+'&lang='+encodeURIComponent(vlLang())+'&only3d=1'});
  list=list.filter(s=>!(failed.get(d.key)||new Set()).has(s.url||s.embed));   // a 3D that could not start is not offered again
  list.push({name:tr('anim','Animated live'),kind:'anim',type:'anim'});
  return list}
 const vlLang=()=>{let v='';try{v=localStorage.getItem('vlLang')||''}catch(e){}const l=String(v||(S.settings&&S.settings.lang)||(S.prefs&&S.prefs.lang)||'en').toLowerCase().split('-')[0];return['te','hi'].includes(l)?l:'en'};
 const phone=()=>!(document.documentElement.dataset.plat==='desktop'||document.documentElement.dataset.plat==='tv'||(window.matchMedia&&matchMedia('(min-width: 1000px)').matches));
 // ---- animated live score: drawn from the live score itself, so it is never a recording or someone else's video ----
 const lastBar=new Map(),evt=new Map();
 const num=s=>{const m=/(\d+)\s*[\/-]\s*(\d+)/.exec(String(s||''));return m?{r:+m[1],w:+m[2]}:(/^\s*\d+\s*$/.test(String(s||''))?{r:+s,w:0}:null)};
 function noteEvent(d){const b=d.bar;if(!b)return;const k=d.key,cur={l:b.left.s,r:b.right.s,ln:b.left.n,rn:b.right.n},p=lastBar.get(k);lastBar.set(k,cur);if(!p||!d.live)return;
  let txt='';
  if(d.sport==='cricket'){const a=num(p.l),c=num(cur.l);if(p.ln===cur.ln&&a&&c){if(c.w>a.w)txt='WICKET!';else if(c.r-a.r===6)txt='SIX!';else if(c.r-a.r===4)txt='FOUR!';else if(c.r>a.r)txt='+'+(c.r-a.r)+(c.r-a.r===1?' RUN':' RUNS')}else if(p.ln!==cur.ln)txt='INNINGS BREAK'}
  else{const a=num(p.l),c=num(cur.l),e=num(p.r),f=num(cur.r);const g=d.sport==='football'?'GOAL!':'POINT';if(a&&c&&c.r>a.r)txt=g+' '+cur.ln;else if(e&&f&&f.r>e.r)txt=g+' '+cur.rn}
  if(txt)evt.set(k,{txt,t:Date.now()})}
 function anim(d){const b=d.bar||{left:{n:(d.teams[0]||{}).short||(d.teams[0]||{}).name||'',s:''},right:{n:(d.teams[1]||{}).short||(d.teams[1]||{}).name||'',s:''},status:''};
  const sp=d.sport==='cricket'?'cricket':d.sport==='football'?'football':'court',e=evt.get(d.key),pop=e&&Date.now()-e.t<8000?`<div class="wl-pop" data-t="${e.t}">${H(e.txt)}</div>`:'';
  const field=sp==='cricket'?'<i class="wl-oval"></i><i class="wl-strip"></i><i class="wl-ball"></i>':sp==='football'?'<i class="wl-half"></i><i class="wl-circ"></i><i class="wl-box l"></i><i class="wl-box r"></i><i class="wl-ball"></i>':'<i class="wl-net"></i><i class="wl-ball"></i>';
  return `<div class="wl-v wl-anim ${sp}${d.live?' run':''}" role="img" aria-label="Animated live score"><div class="wl-fld">${field}</div><div class="wl-atag">${tr('animtag','ANIMATED LIVE · real-time score, not video')}</div>
   <div class="wl-asc"><div class="wl-at"><b>${H(b.left.n)}</b><span>${H(b.left.s||'')}</span></div><div class="wl-am">${d.live?'<i class="wl-dot"></i>LIVE':H(b.status||(d.ended?'Match over':'Starts soon'))}</div><div class="wl-at r"><b>${H(b.right.n)}</b><span>${H(b.right.s||'')}</span></div></div>${pop}</div>`}
 const icon=k=>({own:'\u{1F3A5}',youtube:'\u25B6',['free-tv']:'\u{1F4FA}','3d':'\u{1F9CD}',anim:'\u{1F3AF}'}[k]||'\u25B6');
 function player(s,d){
  if(s.type==='anim')return anim(d);
  if(s.type==='3d'){   // the 3D view is heavy: phones start it with one tap and see the animated score until then
   if(UI.dlOn&&'w'+UI.dlOn===d.key)return `<div class="wl-v wl-ext"><span class="mu sm">3D View is open above.</span></div>`;
   if(phone()&&!(UI.wl3d&&UI.wl3d[d.key]))return anim(d).replace(/<\/div>$/,`<button type="button" class="wl-3dgo" data-a="wl3d" data-k="${H(d.key)}">&#9654; ${tr('d3play','Play 3D Live')}</button></div>`);
   return `<iframe class="wl-v" src="${H(s.embed)}" allow="autoplay; fullscreen" allowfullscreen title="Scoring Heroes 3D Live"></iframe>`}
  if(s.type==='youtube'&&(s.embed||s.video))return `<iframe class="wl-v" src="${H((s.embed||'https://www.youtube-nocookie.com/embed/'+s.video)+'?autoplay=1&mute=1&playsinline=1&rel=0')}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen title="${H(s.name)}"></iframe>`;
  if(s.type==='hls')return `<video class="wl-v" data-wlhls="${H(s.url)}" data-wlkey="${H(d.key)}" muted autoplay playsinline controls></video>`;
  return `<div class="wl-v wl-ext"><a class="btn" href="${H(s.url)}" target="_blank" rel="noopener noreferrer">Open ${H(s.name)} &#8599;</a></div>`}
 function bar(d){const b=d.bar;if(!b)return '';return `<div class="wl-bar" aria-label="Live score"><div class="wl-l"><b>${H(b.left.n)}</b><span>${H(b.left.s)}</span></div><div class="wl-c">${d.live?'<i class="wl-dot"></i>LIVE':H(b.status||'')}</div><div class="wl-r"><span>${H(b.right.s)}</span><b>${H(b.right.n)}</b></div></div>`}
 function how(d,data){
  if(!data||!data.ok)return '';const ip=data.iptv||{},yt=data.youtube||{};
  const ago=t=>t?Math.max(0,Math.round((Date.now()-t)/60e3))+' min ago':'not yet';
  const ytRows=Object.entries(yt.channels||{}).map(([h,st])=>`<li>${H(h)}: ${H(st)}</li>`).join('');
  const lk=(ip.linked||[]).map(e=>`<li class="ok">${H(e.name)} <small>(${H(e.why)})</small> · ${e.healthy?'stream answers, plays here':'did not answer, skipped (falls back)'}</li>`).join('');
  const rj=(ip.rejected||[]).map(e=>`<li class="no">${H(e.name)} <small>${H(e.host)}</small> · not linked: ${H(e.reason)}</li>`).join('');
  return `<details class="wl-how"${UI.wlHow?' open':''} ontoggle="UI.wlHow=this.open"><summary>${tr('how','How this match was linked')}</summary>
   <div class="wl-lb">Order the player tries</div><ol class="wl-ord"><li>Our own stream for this match</li><li>Official YouTube live from the sport's own channel</li><li>Free-TV channel run by its own broadcaster (checked every 10 min)</li><li>Scoring Heroes 3D Live of this match (world cricket)</li><li>Animated live score drawn from the real score (every match)</li></ol><div class="mu sm">No test or demo video is ever shown in a match.</div>
   <div class="wl-lb">Official YouTube channels checked ${H(ago(yt.checkedAt))}</div><ul>${ytRows||'<li>Checking…</li>'}</ul>
   <div class="wl-lb">Free-TV playlists: ${ip.channels||0} channels read ${H(ago(ip.screenedAt))}</div><ul>${lk+rj||'<li>No channel in the playlists matches this match.</li>'}</ul></details>`}
 function admin(d){
  if(!(S.user&&S.user.role==='admin'&&S.tok))return '';
  return `<details class="wl-adm"><summary>Add where to watch (admins)</summary><input id="wl-n" placeholder="Name, e.g. JioHotstar"><input id="wl-u" inputmode="url" placeholder="https:// link to the official app or page (optional)"><div class="row" style="gap:6px;margin-top:6px"><button type="button" class="btn sm" data-a="wlAdd" data-k="${H(d.key)}" data-s="match">This match</button>${d.series?`<button type="button" class="btn sm ghost" data-a="wlAdd" data-k="${H(d.series)}" data-s="series">All of ${H(d.series.slice(0,40))}</button>`:''}</div></details>`}
 function card(d){
  const c=cache.get(d.key),data=c&&c.data,list=sources(d,data);
  let cur=choice.get(d.key);if(cur==null||cur>=list.length)cur=0;
  const autoplay=d.live&&!(d.local&&list.length===1&&(typeof getStream==='function'&&getStream(d.key)));
  const s=list[cur];noteEvent(d);
  const btns=list.map((x,i)=>`<button type="button" class="${i===cur?'on':''}" data-a="wlPick" data-k="${H(d.key)}" data-v="${i}">${icon(x.kind)} ${H(x.name)}</button>`).join('');
  const off=(data&&data.official)||[];
  const offH=off.length?`<div class="wl-lb">${tr('off','Official broadcaster')} · ${H(country())}</div><div class="wl-off">${off.map(o=>o.url?`<a class="wl-chip ${H(o.kind)}" href="${H(o.url)}" target="_blank" rel="noopener noreferrer">${H(o.name)} &#8599;</a>`:`<span class="wl-chip ${H(o.kind)}">${H(o.name)}</span>`).join('')}</div>`:(data&&data.ok?`<div class="wl-lb">${tr('off','Official broadcaster')} · ${H(country())}</div><div class="mu sm">No official broadcaster is listed for this match yet.</div>`:'');
  const shown=autoplay||(UI.wlOpen&&UI.wlOpen[d.key])||s.kind==='anim'||(s.kind==='3d'&&!d.ended);   // the animated score and the 3D live are always ready, before the start too
  const view=shown?`<div class="wl-pl">${player(s,d)}${bar(d)}</div>`:`<div class="wl-pl wl-idle"><div class="wl-idlemsg">${d.ended?'Match over.':'The player opens here when the match is live.'}</div><button type="button" class="btn sm ghost" data-a="wlOpen" data-k="${H(d.key)}">Try the player</button>${bar(d)}</div>`;
  const on=tvOn();
  const tog=`<button type="button" class="wl-sw${on?' on':''}" role="switch" aria-checked="${on}" data-a="wlTv" aria-label="Live TV on or off"><i></i></button>`;
  const fs=on&&shown?`<button type="button" class="wl-fsb" data-a="wlFull" data-k="${H(d.key)}" aria-label="Full view">&#x26F6; ${tr('full','Full view')}</button>`:'';
  const pl=on?view.replace(/<\/div>$/,(shown?'<button type="button" class="wl-x" data-a="wlFull" data-k="'+H(d.key)+'" aria-label="Exit full view">&#x2715;</button>':'')+'</div>'):`<div class="wl-offmsg">${tr('offtv','Live TV is off. Switch it on to watch here.')}</div>`;
  // two parts: the TV (header, video, score bar) stays on top of the screen on phones; the sources and links scroll with the page
  return `<section class="card wl wl-tv${on?' on':''}" data-wl="${H(d.key)}"><div class="wl-h"><b>${tr('tv','Live TV')}</b>${d.live?'<span class="pill live pulse">LIVE</span>':''}<span class="wl-sp"></span>${fs}${tog}</div>${pl}</section>`+
   `<section class="card wl-info" data-wli="${H(d.key)}"><div class="wl-h"><b>${tr('t','Watch live')}</b></div><div class="wl-src" role="tablist" aria-label="${tr('src','Video')}">${btns}</div>${offH}${how(d,data)}${admin(d)}</section>`}
 const tvOn=()=>UI.wlTv!==false;

 // put the card under the match header of each match screen, as part of the screen's HTML (so smooth refresh keeps the video playing)
 function inject(html){
  const d=current();if(!d||d.ended&&!cache.get(d.key))return html;
  load(d);
  const t=document.createElement('template');t.innerHTML=html;
  const box=document.createElement('template');box.innerHTML=card(d);
  const inner=t.content.querySelector('.match-center-content');   // live match centre: right under the score hero, inside the area the live layout keeps visible
  const side=wide()&&t.content.querySelector('.match-center-summary');   // computer: the TV sits in the right-hand column, like a Live TV panel
  const anchor=inner?null:t.content.querySelector('.rph, .cbp-h, .bar, .cbp-sc');
  if(side){side.prepend(box.content);side.classList.add('wl-side')}
  else if(inner)inner.prepend(box.content);else if(anchor)anchor.after(box.content);else t.content.prepend(box.content);
  return t.innerHTML}
 const wide=()=>document.documentElement.dataset.plat==='desktop'||document.documentElement.dataset.plat==='tv'||(window.matchMedia&&matchMedia('(min-width: 1000px)').matches);
 for(const v of['wmatch','match','fbmatch','sxmatch','sgame']){
  const o=XV[v]||(v==='match'&&typeof vMatch==='function'?vMatch:null);if(typeof o!=='function')continue;
  XV[v]=function(){return inject(o.apply(this,arguments))}}

 // ---- player: hls.js for .m3u8, move to the next source when one fails ----
 let hlsP=null;const hls=()=>hlsP||(hlsP=new Promise((ok,no)=>{if(window.Hls)return ok(window.Hls);const sc=document.createElement('script');sc.src=API()+'/vendor/hls.min.js';sc.onload=()=>ok(window.Hls);sc.onerror=no;document.head.appendChild(sc)}));
 function fail(key,url){const f=failed.get(key)||new Set();if(f.has(url))return;f.add(url);failed.set(key,f);choice.set(key,0);render()}
 const t3d=new Map();   // when the 3D of each match was first opened: the screen can redraw the frame, the deadline stays
 function watch3d(){   // a device that cannot start the 3D (no 3D graphics, too slow) moves on to the animated live score by itself
  document.querySelectorAll('.wl-tv iframe[src*="/virtual-live?"]').forEach(f=>{if(f._wl3d)return;f._wl3d=1;const key=f.closest('.wl-tv').dataset.wl,src=f.getAttribute('src');if(!t3d.has(key))t3d.set(key,Date.now());
   const tick=()=>{if(!f.isConnected)return;let st='';try{const d=f.contentDocument;if(d&&d.body&&d.body.classList.contains('sh3d')){t3d.set(key,Infinity);return}st=((d&&d.getElementById('sh3dStatus'))||{}).textContent||''}catch(e){}
    if(/unavailable|అందుబాటులో లేదు|उपलब्ध नहीं/.test(st)||Date.now()-t3d.get(key)>(window.WL_3D_MS||70000))return fail(key,src);setTimeout(tick,2000)};setTimeout(tick,2000)})}
 function attach(){
  watch3d();
  document.querySelectorAll('video[data-wlhls]').forEach(v=>{
   const u=v.dataset.wlhls,key=v.dataset.wlkey;if(v.dataset.wlon===u)return;v.dataset.wlon=u;
   if(v._hls){try{v._hls.destroy()}catch(e){}v._hls=null}
   const isDemo=/test-streams\.mux\.dev/.test(u);
   v.onerror=()=>{if(!isDemo)fail(key,u)};
   if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=u;v.play&&v.play().catch(()=>{});return}
   hls().then(Hc=>{if(!Hc||!Hc.isSupported())return;const h=new Hc({lowLatencyMode:true});v._hls=h;h.on(Hc.Events.ERROR,(e,x)=>{if(window.WL_DEBUG)console.log('hls error',x&&x.details,x&&x.fatal,u);if(x&&x.fatal&&!isDemo)fail(key,u)});h.loadSource(u);h.attachMedia(v);v.play&&v.play().catch(()=>{})}).catch(()=>{})})}
 function exitFull(){UI.wlFull=null;try{if(screen.orientation&&screen.orientation.unlock)screen.orientation.unlock()}catch(e){}try{if(document.fullscreenElement)document.exitFullscreen()}catch(e){}}
 document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&UI.wlFull){UI.wlFull=null;try{screen.orientation.unlock()}catch(e){}render();syncFull()}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&UI.wlFull){exitFull();render();syncFull()}});
 // the TV sticks just under whatever bar the app keeps fixed at the top of the screen (match header, app header)
 // the screen patcher keeps the playing video's box as it is, so the full-view class is set on the box itself
 function syncFull(){document.querySelectorAll('.wl-tv .wl-pl').forEach(e=>{const k=e.closest('.wl-tv').dataset.wl;e.classList.toggle('wl-full',!!UI.wlFull&&k===UI.wlFull&&!e.classList.contains('wl-idle'))});
  // anything the app keeps on top (header, bottom menu) is hidden while the full view is open, so only the match video shows
  document.querySelectorAll('.wl-hide').forEach(x=>x.classList.remove('wl-hide'));const f=document.querySelector('.wl-full');if(!f)return;
  for(let n=0;n<3;n++)for(const [x,y] of [[.5,.02],[.5,.98],[.02,.5],[.98,.5],[.5,.5],[.1,.1],[.9,.9],[.1,.9],[.9,.1]]){const el=document.elementFromPoint(innerWidth*x,innerHeight*y);if(!el||f.contains(el))continue;let e=el;while(e&&e!==document.body&&e!==document.documentElement){if(e.contains(f))break;const ps=getComputedStyle(e).position;if(ps==='fixed'||ps==='sticky'){e.classList.add('wl-hide');break}e=e.parentElement}}}
 function topGap(){try{let b=0;for(const x of[8,innerWidth/2,innerWidth-8])for(const el of document.elementsFromPoint(x,2)){if(el.closest('.wl-tv,.wl-full'))continue;let e=el;while(e&&e!==document.body){const ps=getComputedStyle(e).position;if(ps==='fixed'||ps==='sticky'){const r=e.getBoundingClientRect();if(r.top<=2&&r.bottom<innerHeight/2)b=Math.max(b,r.bottom);break}e=e.parentElement}}
  const v=Math.round(b)+'px';if(document.documentElement.style.getPropertyValue('--wltop')!==v)document.documentElement.style.setProperty('--wltop',v)}catch(e){}}
 addEventListener('resize',()=>setTimeout(topGap,60));
 const r0=render;render=function(){const o=r0.apply(this,arguments);syncFull();setTimeout(attach,30);setTimeout(topGap,80);return o};
 Object.assign(A,{
  wlPick(d){choice.set(d.k,+d.v||0);UI.wlOpen=Object.assign(UI.wlOpen||{},{[d.k]:1});render()},
  wl3d(d){UI.wl3d=Object.assign(UI.wl3d||{},{[d.k]:1});render()},
  wlOpen(d){UI.wlOpen=Object.assign(UI.wlOpen||{},{[d.k]:1});render()},
  wlTv(){UI.wlTv=!tvOn();if(!UI.wlTv)exitFull();render()},
  async wlFull(d){if(UI.wlFull===d.k){exitFull();render();return syncFull()}
   UI.wlFull=d.k;UI.wlOpen=Object.assign(UI.wlOpen||{},{[d.k]:1});render();syncFull();
   const el=document.documentElement;   // the whole page goes full screen (the video box stays where it is, so it keeps playing); sideways where the phone allows it, otherwise the picture is turned by CSS
   try{if(el.requestFullscreen&&!document.fullscreenElement)await el.requestFullscreen({navigationUI:'hide'})}catch(e){}
   try{if(screen.orientation&&screen.orientation.lock)await screen.orientation.lock('landscape')}catch(e){}setTimeout(syncFull,300)},
  async wlAdd(d){const n=(document.getElementById('wl-n')||{}).value||'',u=(document.getElementById('wl-u')||{}).value||'';if(!n.trim())return typeof toast==='function'&&toast('Type the name first');
   try{const r=await fetch(API()+'/api/watch-guide',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+S.tok},body:JSON.stringify({scope:d.s,id:d.k,name:n.trim(),url:u.trim()})});const j=await r.json();if(!j.ok)throw Error(j.error||'Not saved');cache.clear();typeof toast==='function'&&toast('Saved');render()}catch(e){typeof toast==='function'&&toast(e.message||'Not saved',3000)}}});
 const st=document.createElement('style');st.textContent=`.wl,.wl-info{margin:10px 0;padding:12px}.wl-h{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}.wl-h b{font-size:16px}.wl-sp{flex:1}
.wl-tv{position:sticky;top:calc(var(--wltop,0px) + 4px);z-index:30;box-shadow:0 8px 24px rgba(0,0,0,.45)}.wl-tv:not(.on){position:relative;box-shadow:none}.wl-tv:not(.on) .wl-h{margin:0}
.wl-side .wl-tv{top:calc(var(--wltop,0px) + 12px);margin-top:0}
.wl-sw{position:relative;width:46px;height:26px;border-radius:999px;border:0;background:#56607a;cursor:pointer;flex:0 0 auto;padding:0}.wl-sw i{position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .18s}.wl-sw.on{background:#16a34a}.wl-sw.on i{left:23px}
.wl-fsb{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:inherit;border-radius:8px;padding:5px 9px;font:600 12px var(--f,inherit);white-space:nowrap;cursor:pointer}
.wl-offmsg{font-size:13px;opacity:.8;margin-top:8px}
.wl-pl.wl-full{position:fixed;inset:0;z-index:2147483000;border-radius:0;margin:0;display:flex;flex-direction:column;background:#000}.wl-full .wl-v{flex:1 1 auto;aspect-ratio:auto;height:auto;min-height:0;width:100%;object-fit:contain}.wl-full .wl-bar{flex:0 0 auto;font-size:15px;padding:10px 16px}
.wl-x{display:none;position:absolute;right:10px;top:10px;z-index:3;width:38px;height:38px;border-radius:50%;border:0;background:rgba(0,0,0,.6);color:#fff;font-size:18px;cursor:pointer}
@media (orientation:portrait){.wl-pl.wl-full{inset:auto;top:0;left:100vw;width:100vh;height:100vw;transform-origin:0 0;transform:rotate(90deg)}}
body:has(.wl-full){overflow:hidden}.wl-hide{visibility:hidden!important}.wl-tv:has(.wl-full){z-index:2147483000!important}.wl-tv:has(.wl-full){backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;transform:none!important;contain:none!important}.wl-full .wl-x{display:block}
.wl-src{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;scrollbar-width:none}.wl-src button{flex:0 0 auto;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:inherit;border-radius:999px;padding:6px 12px;font:600 12px var(--f,inherit);white-space:nowrap}.wl-src button.on{background:#1a73ff;border-color:#1a73ff;color:#fff}.wl-src button.demo.on{background:#b26b00;border-color:#b26b00}
.wl-pl{position:relative;border-radius:12px;overflow:hidden;background:#000;margin-top:4px}.wl-v{display:block;width:100%;aspect-ratio:16/9;border:0;background:#000}.wl-ext{display:flex;align-items:center;justify-content:center}
.wl-tag{position:absolute;left:8px;top:8px;z-index:2;background:#b26b00;color:#fff;font:700 11px var(--f,inherit);letter-spacing:.04em;padding:4px 8px;border-radius:6px}
.wl-idle{aspect-ratio:auto;padding:0;background:linear-gradient(180deg,#0b1636,#050c24)}.wl-idlemsg{padding:28px 12px 10px;text-align:center;opacity:.85;font-size:13px}.wl-idle .btn{display:block;margin:0 auto 14px}
.wl-bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;padding:8px 10px;background:linear-gradient(90deg,#0d2a6b,#0a1a40 50%,#5a0d1c);color:#fff;font:600 13px var(--f,inherit)}.wl-l,.wl-r{display:flex;gap:8px;align-items:baseline;min-width:0}.wl-r{justify-content:flex-end}.wl-l b,.wl-r b{font-size:15px;white-space:nowrap}.wl-l span,.wl-r span{opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wl-c{font-size:11px;letter-spacing:.06em;display:flex;align-items:center;gap:5px}.wl-dot{width:7px;height:7px;border-radius:50%;background:#ff3347;display:inline-block;animation:wlp 1.2s infinite}@keyframes wlp{50%{opacity:.3}}
.wl-lb{font:700 11px var(--f,inherit);letter-spacing:.05em;text-transform:uppercase;opacity:.7;margin:12px 0 6px}.wl-off{display:flex;flex-wrap:wrap;gap:6px}.wl-chip{display:inline-flex;align-items:center;gap:4px;padding:7px 12px;border-radius:10px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:inherit;text-decoration:none;font:600 13px var(--f,inherit)}.wl-chip.app,.wl-chip.youtube{background:#12306e;border-color:#1a73ff}.wl-chip.free-tv{background:#0f4d2a;border-color:#26a65b}
.wl-how,.wl-adm{margin-top:10px;font-size:12px}.wl-how summary,.wl-adm summary{cursor:pointer;opacity:.85;font-weight:600}.wl-how ul,.wl-how ol{margin:4px 0 0;padding-left:18px;line-height:1.6}.wl-how li.ok{color:#5be08f}.wl-how li.no{opacity:.8}.wl-how small{opacity:.7}.wl-adm input{display:block;width:100%;margin-top:6px}
.wl-anim{position:relative;overflow:hidden;background:radial-gradient(120% 90% at 50% 40%,#1c7a3a,#0b3d1e 70%,#062512);color:#fff}.wl-anim.court{background:radial-gradient(120% 90% at 50% 40%,#1d4fa8,#0c2a63 70%,#06163a)}
.wl-fld{position:absolute;inset:0}.wl-fld i{position:absolute;display:block}
.wl-oval{left:8%;right:8%;top:10%;bottom:10%;border:2px solid rgba(255,255,255,.35);border-radius:50%}.wl-strip{left:46.5%;width:7%;top:14%;bottom:48%;background:#c9a96b;border-radius:3px;box-shadow:inset 0 0 0 2px rgba(255,255,255,.5)}
.wl-half{left:50%;top:6%;bottom:6%;border-left:2px solid rgba(255,255,255,.4)}.wl-circ{left:50%;top:50%;width:22%;aspect-ratio:1;transform:translate(-50%,-50%);border:2px solid rgba(255,255,255,.4);border-radius:50%}.wl-box{top:28%;bottom:28%;width:12%;border:2px solid rgba(255,255,255,.4)}.wl-box.l{left:4%;border-left:0}.wl-box.r{right:4%;border-right:0}
.wl-net{left:50%;top:8%;bottom:8%;border-left:3px dashed rgba(255,255,255,.55)}
.wl-ball{width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 0 8px #fff;left:50%;top:50%;opacity:.0}
.wl-anim.run .wl-ball{opacity:1}.wl-anim.cricket.run .wl-ball{background:#e0263b;box-shadow:0 0 8px #ff6b7a;animation:wlbowl 2.4s ease-in infinite}.wl-anim.football.run .wl-ball{animation:wlkick 5s ease-in-out infinite}.wl-anim.court.run .wl-ball{animation:wlrally 1.8s ease-in-out infinite}
@keyframes wlbowl{0%{left:50%;top:14%;transform:scale(.7)}55%{left:50%;top:46%;transform:scale(1)}70%{left:50%;top:50%}100%{left:86%;top:12%;transform:scale(.8)}}
@keyframes wlkick{0%{left:50%;top:50%}25%{left:30%;top:30%}50%{left:18%;top:62%}75%{left:70%;top:40%}100%{left:50%;top:50%}}
@keyframes wlrally{0%,100%{left:22%;top:40%}50%{left:78%;top:58%}}
.wl-atag{position:absolute;left:8px;top:8px;z-index:2;max-width:58%;line-height:1.35;background:rgba(0,0,0,.55);font:700 10px var(--f,inherit);letter-spacing:.05em;padding:4px 8px;border-radius:6px}
.wl-asc{position:absolute;left:8%;right:8%;bottom:10%;z-index:2;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;background:rgba(5,12,36,.94);border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:8px 12px}
.wl-at{display:flex;flex-direction:column;min-width:0}.wl-at.r{text-align:right}.wl-at b{font-size:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wl-at span{font-size:14px;opacity:.95;white-space:nowrap}.wl-am{font:700 11px var(--f,inherit);letter-spacing:.06em;display:flex;align-items:center;gap:5px;text-align:center}
.wl-pop{position:absolute;left:50%;top:40%;z-index:5;background:rgba(0,0,0,.55);padding:2px 14px;border-radius:12px;transform:translate(-50%,-50%);font:900 clamp(22px,7vw,44px) var(--f,inherit);letter-spacing:.04em;color:#ffd84d;text-shadow:0 4px 18px rgba(0,0,0,.6);animation:wlpop 1.1s cubic-bezier(.2,1.6,.4,1) both;white-space:nowrap}
@keyframes wlpop{0%{transform:translate(-50%,-50%) scale(.2);opacity:0}100%{transform:translate(-50%,-50%) scale(1);opacity:1}}
.wl-3dgo{position:absolute;right:10px;top:8px;z-index:4;border:0;border-radius:999px;padding:7px 12px;background:#1a73ff;color:#fff;font:700 12px var(--f,inherit);cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.4)}
.wl-full .wl-anim{flex:1 1 auto;aspect-ratio:auto}`;document.head.appendChild(st);
})();
