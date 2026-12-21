// Side menu: sports and leagues with their matches (live first), fixed on computers and sliding in on phones. Run: CHROMIUM_PATH=... node tests/side-menu.cjs [shots dir]
const {chromium}=require('playwright');const path=require('path'),fs=require('fs');const ROOT=path.resolve(__dirname,'..'),OUT=process.argv[2]||path.join(require('os').tmpdir(),'side-menu');fs.mkdirSync(OUT,{recursive:true});
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{const ctx=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await ctx.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.fulfill({contentType:'application/json',body:'{"ok":false}'}));
  await p.goto('file://'+path.join(ROOT,'app-index.html'));await p.waitForTimeout(600);
  const data=()=>{UI.stage='app';S.user={id:'u1',name:'Viewer',role:'viewer',kind:'Fan'};S.prefs={...S.prefs,asked:1,welcomed:1,avDone:1,avSkip:1};
   const cm=(id,a,b,ser,live)=>({id,name:a+' vs '+b,seriesName:ser,started:live,ended:false,matchStarted:live,teams:[{name:a,short:a.slice(0,3).toUpperCase()},{name:b,short:b.slice(0,3).toUpperCase()}],score:[]});
   UI.live={ok:true,matches:[cm('c1','India','Sri Lanka','Sri Lanka tour of India, 2026',true),cm('c2','Sydney Sixers','Melbourne Renegades','Big Bash League 2026-27',true),cm('c3','Perth Scorchers','Hobart Hurricanes','Big Bash League 2026-27',false),cm('c4','Mumbai','Delhi','Ranji Trophy 2026-27',false)]};
   UI.fb=UI.fb||{};UI.fb.list=[{id:'f1',league:'Premier League',live:true,home:{name:'Arsenal',short:'ARS'},away:{name:'Chelsea',short:'CHE'}},{id:'f2',league:'La Liga',live:false,home:{name:'Barcelona',short:'BAR'},away:{name:'Sevilla',short:'SEV'}}];
   UI.sx=UI.sx||{};UI.sx.badminton={list:[{id:'b1',league:'BWF World Tour Finals 2026',live:true,home:{name:'Lakshya Sen',short:'SEN'},away:{name:'Viktor Axelsen',short:'AXE'}}]};UI.view='home';render()};
  await p.evaluate(()=>{document.documentElement.dataset.plat='desktop'});await p.evaluate(data);await p.waitForTimeout(600);
  let t=await p.evaluate(()=>{const m=document.querySelector('.drawer .sdm');return m?m.innerText:''});
  ok(/Sports and leagues/i.test(t)&&/In play\s*4/.test(t),'computer: side menu shows sports and the in-play count');
  ok(/Cricket\s*2 live/.test(t)&&/Football\s*1 live/.test(t)&&/Badminton\s*1 live/.test(t),'each sport shows how many are live');
  ok(!/Kabaddi/.test(t),'a sport with no matches is not listed');
  t=await p.evaluate(()=>[...document.querySelectorAll('.sds[data-k="cricket"] .sdl summary .sdg')].map(x=>x.innerText).join('|'));
  ok(/^Sri Lanka tour of India, 2026\|Big Bash League 2026-27\|Ranji Trophy/.test(t)||/^Big Bash League 2026-27\|Sri Lanka tour/.test(t),'cricket leagues listed, leagues with live matches first: '+t);
  await p.click('.sds[data-k="cricket"] .sdl[data-k$="Big Bash League 2026-27"] > summary');await p.waitForTimeout(300);
  const bb=await p.evaluate(()=>[...document.querySelectorAll('.sdl[data-k$="Big Bash League 2026-27"] .sdm-m')].map(x=>x.innerText.trim()+(x.querySelector('.sdd.off')?' (later)':' (live)')));
  ok(bb[0]==='SYD v MEL (live)'&&bb[1]==='PER v HOB (later)','league opens to its matches, live first: '+bb.join(', '));
  await p.click('.sds[data-k="football"] > summary');await p.waitForTimeout(200);await p.click('.sds[data-k="football"] .sdl > summary');await p.waitForTimeout(300);
  await p.screenshot({path:path.join(OUT,'13-computer-side-menu.png'),clip:{x:0,y:0,width:520,height:900}});
  await p.screenshot({path:path.join(OUT,'14-computer-side-menu-full.png')});
  await p.click('.sdl[data-k$="Big Bash League 2026-27"] .sdm-m');await p.waitForTimeout(500);
  ok(await p.evaluate(()=>UI.view==='wmatch'&&UI.wm&&UI.wm.m.id==='c2'),'tapping a match opens its match centre');
  ok(await p.evaluate(()=>!!document.querySelector('.drawer .sds[data-k="cricket"][open] .sdl[open]')),'the open sport and league stay open after a screen change');
  // phone: the menu slides in from the menu button and closes when a match is opened
  await p.setViewportSize({width:390,height:844});await p.evaluate(()=>{delete document.documentElement.dataset.plat;UI.view='home';UI.drawer=true;render()});await p.waitForTimeout(500);
  ok(await p.evaluate(()=>!!document.querySelector('.drawer .sdm')),'phone: side menu inside the slide-in menu');
  await p.evaluate(()=>{const d=document.querySelector('.drawer');if(d)d.scrollTop=0});await p.screenshot({path:path.join(OUT,'15-phone-side-menu.png')});
  await p.click('.sds[data-k="badminton"] > summary');await p.waitForTimeout(200);await p.click('.sds[data-k="badminton"] .sdl > summary');await p.waitForTimeout(200);await p.click('.sds[data-k="badminton"] .sdm-m');await p.waitForTimeout(500);
  ok(await p.evaluate(()=>UI.view==='sxmatch'&&!UI.drawer),'phone: a match opens and the menu closes');
  ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'fits the phone width');
  ok(!errs.length,'no page errors '+errs.join(' | '));
 }finally{await b.close()}
 console.log(fails?'FAILED '+fails:'PASS side menu');process.exitCode=fails?1:0})();
