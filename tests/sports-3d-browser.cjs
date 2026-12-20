// Other sports in 3D, in a real browser (WebGL through SwiftShader), phone-size stream (640x360):
// each sport loads its own play and effects, acts out the scorer's moments, keeps the live score bar at the bottom
// (home team left, away right), and saves frames for a contact sheet and a short clip per sport.
// Usage: node tests/sports-3d-browser.cjs [outDir] [sport,sport]
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const OUT=process.argv[2]||'runtime-evidence/sports3d',ONLY=(process.argv[3]||'').split(',').filter(Boolean);
fs.mkdirSync(OUT,{recursive:true});
const MIME=f=>f.endsWith('.glb')?'model/gltf-binary':f.endsWith('.webp')?'image/webp':f.endsWith('.json')?'application/json':'text/javascript';
const SPORTS=[
 {k:'football',moments:[m=>m.ev.push({ty:'goal',tm:0,pl:'Ravi',min:12}),m=>m.ev.push({ty:'yc',tm:1,pl:'Sam',min:20})]},
 {k:'kabaddi',moments:[m=>m.log.push({ty:'raid',tm:0,n:2,b:1}),m=>m.log.push({ty:'tackle',tm:1}),m=>m.log.push({ty:'raid',tm:0,n:3,b:0})]},
 {k:'vb',moments:[m=>m.log.push({w:1}),m=>m.log.push({w:1}),m=>m.log.push({w:0})]},
 {k:'vbb',moments:[m=>m.log.push({w:0})]},
 {k:'bd',moments:[m=>m.log.push({w:0}),m=>m.log.push({w:1})]},
 {k:'tennis',moments:[m=>m.pts.push({w:0})]},
 {k:'basketball',moments:[m=>m.log.push({ty:'p',tm:0,v:3,per:1})]}];
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const fails=[],ok=(c,msg)=>{if(!c){fails.push(msg);console.log('FAIL',msg)}else console.log('ok',msg)};
 for(const S of SPORTS){if(ONLY.length&&!ONLY.includes(S.k))continue;
  const p=await b.newPage({viewport:{width:640,height:360}}),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(/sport (life|brain)|shx/.test(m.text()))console.log('  console:',m.text())});
  const m={id:'x1',sport:S.k,tn:['Red Hawks','Blue Lions'],ti:['t1','t2'],ev:[],pts:[],log:[],cfg:{best:S.k==='vb'?5:3,first:0,half:20,per:1},per:1,st:'live'};
  const teams=[{id:'t1',name:'Red Hawks',color:'#c62828'},{id:'t2',name:'Blue Lions',color:'#1565c0'}];
  await p.route('**/*',async r=>{const u=r.request().url();if(u.startsWith('file:'))return r.continue();
   const v=/\/vendor\/([\w.\-\/]+?)(\?.*)?$/.exec(u);if(v&&fs.existsSync('public/vendor/'+v[1]))return r.fulfill({contentType:MIME(v[1]),headers:{'access-control-allow-origin':'*'},body:fs.readFileSync('public/vendor/'+v[1])});
   if(/\/api\/shared\/sports\//.test(u))return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,item:{data:{m,teams,players:[]}}})});
   return r.fulfill({contentType:'application/json',body:'{"ok":false}'})});
  await p.addInitScript(()=>{window.SH_SG_DTMAX=.34;window.SH_SG_RES=.5});
  if(process.env.SG_PROBE)await p.addInitScript(()=>{const f=CanvasRenderingContext2D.prototype.createLinearGradient;CanvasRenderingContext2D.prototype.createLinearGradient=function(){try{const T=window.top,k=[window===T?'top':'frame:'+location.search.slice(0,40),this.canvas.id||'-',this.canvas.isConnected?'in':'out',this.canvas.width,!!(window.shx&&shx.envOk),!!(window.shx&&shx.on&&shx.on())].join('|');T.__pc=T.__pc||{};T.__pc[k]=(T.__pc[k]||0)+1;if(window.shx&&shx.envOk&&this.canvas.id==='sgc'){T.__pr=T.__pr||[];if(T.__pr.length<20)T.__pr.push(Math.round(performance.now())+' '+(new Error('v')).stack.split('\n').slice(1,6).join(' / '))}}catch(e){}return f.apply(this,arguments)}});
  await p.goto('file://'+process.cwd()+'/app-index.html?scene=sgame&mid=x1#overlay');
  await p.waitForFunction('window.shx&&(shx.ready||shx.fail)',null,{timeout:90000});
  await p.waitForFunction('window.shx&&shx.envOk',null,{timeout:180000,polling:1000}).catch(()=>{});
  await p.waitForTimeout(3000);
  const st=await p.evaluate(()=>({brain:!!UI.sgst.brain,fx:!!UI.sgst.fx,env:!!(window.shx&&shx.envOk),life:!!(window.shx&&shx.poseHook)}));
  const hasBrain=['football','kabaddi','vb','vbb','bd'].includes(S.k);
  ok(st.env&&st.life,S.k+' 3D scene with the natural layer '+JSON.stringify(st));if(hasBrain)ok(st.brain&&st.fx,S.k+' own play and effects loaded');

  /* live score bar at the bottom, home left, away right, team colours */
  const bar=await p.evaluate(()=>{const e=document.getElementById('sgsb');if(!e)return null;const r=e.getBoundingClientRect(),h=e.querySelector('.tm.h').getBoundingClientRect(),a=e.querySelector('.tm.a').getBoundingClientRect();return{bottom:innerHeight-r.bottom,top:r.top,h:h.left,a:a.left,hc:getComputedStyle(e.querySelector('.tm.h')).getPropertyValue('--c').trim()}});
  ok(bar&&bar.bottom<20&&bar.top>innerHeightGuess(360)&&bar.h<bar.a&&/c62828/i.test(bar.hc),S.k+' score bar at the bottom, home left '+JSON.stringify(bar));

  /* players stay on their feet unless the action lays them down (dive, fall, ankle hold, slide, sitting) */
  const upright=async(tag)=>{const r=await p.evaluate(()=>{const out=[],v=new shx.T.Vector3();for(const[id,H]of shx.gm){if(!H.g.visible)continue;const o=H.spO||{};H.bn.hd.getWorldPosition(v);const hy=v.y;H.bn.hp.getWorldPosition(v);const py=v.y;
     if(!/dive|fall|ankle|slide|sit/.test(o.act||'')&&(hy<py+.25||py<.35||py>(/spike|block|serveV|smash|bonus|hop/.test(o.act||'')?2.1:1.6)))out.push({id,act:o.act,at:+(o.at||0).toFixed(2),head:+hy.toFixed(2),hips:+py.toFixed(2),rootY:+H.root.position.y.toFixed(2),rot:[H.root.rotation.x,H.root.rotation.z].map(x=>+x.toFixed(2)),w:Object.fromEntries(Object.entries(H.w||{}).map(([k,x])=>[k,+x.toFixed(2)])),sp:+(H.sp||0).toFixed(2)})}return out});
   if(r.length)console.log('  not upright',tag,JSON.stringify(r.slice(0,4)));return r.length};
  let fi=0,rec=false,lastSave=0,tagNow='idle';const shot=async(tag)=>{try{await p.screenshot({path:path.join(OUT,`${S.k}-${String(fi++).padStart(3,'0')}-${tag}.jpg`),type:'jpeg',quality:80,timeout:90000})}catch(e){console.log('  screenshot skipped',tag,e.message.split('\n')[0])}};
  /* frames come from the browser's own screencast (a full screenshot costs ~30 s on software 3D and stops the game meanwhile) */
  const cdp=await p.context().newCDPSession(p);
  cdp.on('Page.screencastFrame',async f=>{try{if(rec&&Date.now()-lastSave>700){lastSave=Date.now();fs.writeFileSync(path.join(OUT,`${S.k}-${String(fi++).padStart(3,'0')}-${tagNow}.jpg`),Buffer.from(f.data,'base64'))}await cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId})}catch(e){}});
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:75,maxWidth:640,maxHeight:360,everyNthFrame:1});
  if(process.env.SG_PROBE){for(let i=0;i<12;i++){await p.waitForTimeout(400);console.log('  probe',JSON.stringify(await p.evaluate(()=>({c:[...document.querySelectorAll('canvas')].map(c=>[c.id,c.style.zIndex,getComputedStyle(c).display,c.parentNode&&c.parentNode.className,c.isConnected]),on:shx.on(),env:shx.envOk,cam:UI.sgst.e.cam,pc:window.__pc,pr:(window.__pr||[]).splice(0)}))))}}
  let bad=0;rec=true;await p.waitForTimeout(2500);bad+=await upright('idle');
  const pos0=await p.evaluate(()=>UI.sgst.e.pl.flat().map(q=>[q.x,q.z]));await p.waitForTimeout(2500);
  const pos1=await p.evaluate(()=>UI.sgst.e.pl.flat().map(q=>[q.x,q.z]));
  ok(pos0.some((q,i)=>Math.hypot(q[0]-pos1[i][0],q[1]-pos1[i][1])>.02)||!hasBrain,S.k+' players move between moments');
  for(const [mi,fn] of S.moments.entries()){fn(m);tagNow='m'+mi;
   const t0=Date.now(),s0=await p.evaluate(()=>UI.sgst.e.t);await p.waitForFunction(()=>UI.sgst.playing,null,{timeout:15000}).catch(()=>{});
   let k=0;while(Date.now()-t0<300000){const busy=await p.evaluate(()=>UI.sgst.playing||UI.sgst.queue.length);if(!busy&&Date.now()-t0>4000)break;if(++k%3===0)bad+=await upright('m'+mi);await p.waitForTimeout(1000)}
   const g=await p.evaluate(()=>UI.sgst.e.t);console.log('  moment',mi,'took',((Date.now()-t0)/1000).toFixed(0),'s, game',(g-s0).toFixed(1),'s');
   ok(!(await p.evaluate(()=>UI.sgst.playing)),S.k+' moment '+mi+' finished')}
  await p.waitForTimeout(2000);rec=false;await cdp.send('Page.stopScreencast').catch(()=>{});
  if(process.env.SG_PROBE)console.log('  probe end',JSON.stringify(await p.evaluate(()=>({pc:window.__pc,fr:[...document.querySelectorAll('iframe')].map(f=>f.src.slice(0,80)),pr:window.__pr,c:[...document.querySelectorAll('canvas')].map(c=>[c.id,c.width,c.height,c.style.cssText.slice(0,80),c.parentNode&&c.parentNode.className])}))));
  ok(bad===0,S.k+' players stay upright ('+bad+' frames with someone lying where he should stand)');
  if(hasBrain){const seen=await p.evaluate(()=>UI.sgst.fxSeen||[]);ok(seen.length>0,S.k+' effects fired '+[...new Set(seen)].join(','))}
  if(S.k==='kabaddi')ok(await p.evaluate(()=>!!UI.sgst.e.ball.hidden),'kabaddi has no ball');
  ok(!errs.length,S.k+' no page errors '+errs.slice(0,3).join(' | '));
  await p.close()}
 function innerHeightGuess(h){return h*.7}
 fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({fails},null,1));
 await b.close();console.log(fails.length?fails.length+' FAILED':'PASS sports 3d');process.exit(fails.length?1:0)})().catch(e=>{console.error('FAIL',e);process.exit(1)});
