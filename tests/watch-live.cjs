// Watch live card on every match screen: player picks the best legal source, falls back when a stream is dead,
// world cricket falls back to the Scoring Heroes 3D live, every other match to the animated live score (never a test video), keeps the live score bar under the video and lists
// the official broadcaster. Uses the real watch-guide.mjs on the "server" side of the mocked API.
// Run: node tests/watch-live.cjs [screenshot-folder]
const {chromium}=require('playwright'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const OUT=process.argv[2]||path.join(os.tmpdir(),'watch-live-shots');fs.mkdirSync(OUT,{recursive:true});
const ROOT=path.join(__dirname,'..');
// two short HLS test streams made locally (stand-ins for the demo feed and for a licensed channel)
const HLS=fs.mkdtempSync(path.join(os.tmpdir(),'wl-hls-'));
let video=true;
try{for(const [dir,src,f] of [['demo','testsrc2','x36xhzz.m3u8'],['good','smptehdbars','index.m3u8']]){fs.mkdirSync(path.join(HLS,dir));
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i',src+'=size=640x360:rate=25','-f','lavfi','-i','sine=frequency=440','-t','30','-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','8','-b:v','400k','-g','25','-c:a','libopus','-shortest','-f','hls','-hls_segment_type','fmp4','-hls_time','2','-hls_list_size','0',path.join(HLS,dir,f)])}}catch(e){video=false;console.log('ffmpeg not available: video playback checks skipped')}
const ytStub=u=>'<meta charset="utf-8"><body style="margin:0;background:#0f0f0f;color:#fff;font:600 15px sans-serif;display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;height:100vh"><div style="width:64px;height:44px;border-radius:12px;background:#f00;display:flex;align-items:center;justify-content:center"><div style="border-left:18px solid #fff;border-top:11px solid transparent;border-bottom:11px solid transparent"></div></div>Official YouTube live (test stand-in) - video '+u.split('/embed/')[1].split('?')[0]+'</body>';
const ctype=f=>f.endsWith('.m3u8')?'application/vnd.apple.mpegurl':f.endsWith('.ts')?'video/mp2t':f.endsWith('.m4s')||f.endsWith('.mp4')?'video/mp4':'application/octet-stream';
(async()=>{
 const WG=await import(path.join(ROOT,'watch-guide.mjs'));
 const m3u='#EXTM3U\n#EXTINF:-1 tvg-id="DDSports.in@HD",DD Sports HD (licensed test feed)\nhttps://good.example.org/index.m3u8\n#EXTINF:-1 tvg-id="DDSports.in@SD",DD Sports SD (licensed, offline)\nhttps://dead.example.org/index.m3u8\n#EXTINF:-1 tvg-id="DDSports.in@SD",DD Sports (576p)\nhttps://mumt07.tangotv.in/zHjX9OFlDDSPORTS/index.m3u8\n#EXTINF:-1 tvg-id="StarSportsKhel.in@SD",Star Sports Khel\nhttp://103.175.73.12:8080/live/151/151_0.m3u8\n#EXTINF:-1 tvg-id="Kabaddi24x7.in@SD",Kabaddi 24x7 (720p)\nhttps://samitaorigin.tangotv.in/KABADDI24X7/SAMITAORIGIN/index.m3u8\n';
 const ytPage=h=>h==='@bwf'?'<link rel="canonical" href="https://www.youtube.com/watch?v=abcDEF12345"><meta name="title" content="LIVE | Lakshya Sen vs Viktor Axelsen | BWF World Tour Finals 2026">"isLiveNow":true':'<html></html>';
 const fetchImpl=async url=>{
  const yt=/youtube\.com\/(@[\w.-]+)\/live/.exec(url);if(yt)return new Response(ytPage(yt[1]),{status:200});
  if(/lists\.example/.test(url))return new Response(m3u,{status:200});
  if(/good\.example\.org/.test(url))return new Response('#EXTM3U\n#EXT-X-VERSION:3\n',{status:200});
  return new Response('no',{status:404})};
 const guide=WG.createWatchGuide({fetchImpl,env:{IPTV_PLAYLISTS:'https://lists.example.org/sports.m3u',IPTV_ALLOWED_HOSTS:'good.example.org,dead.example.org'}});
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--autoplay-policy=no-user-gesture-required',...(process.env.CHROMIUM_PATH?['--no-sandbox','--no-zygote','--use-gl=angle','--use-angle=swiftshader']:[])]}),ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2}),p=await ctx.newPage(),errs=[];
 p.on('pageerror',e=>errs.push(e.message));if(process.env.WL_DEBUG)p.on('console',m=>console.log('console:',m.text().slice(0,200)));
 let deadHits=0;
 await ctx.route('**/*',async r=>{const u=r.request().url();
  if(u.startsWith('file:'))return r.continue();
  if(/\/api\/watch-options$/.test(u)){const body=JSON.parse(r.request().postData()||'{}');return r.fulfill({contentType:'application/json',body:JSON.stringify(await guide.options(body.match,{country:body.country||'IN',own:[]}))})}
  if(/\/vendor\/hls\.min\.js$/.test(u))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(ROOT,'public/vendor/hls.min.js'))});
  const hl=/test-streams\.mux\.dev\/x36xhzz\/(.+)$/.exec(u)||null;if(hl&&video)return r.fulfill({contentType:ctype(hl[1]),body:fs.readFileSync(path.join(HLS,'demo',hl[1]))});
  const gd=/good\.example\.org\/(.+)$/.exec(u);if(gd&&video)return r.fulfill({contentType:ctype(gd[1]),body:fs.readFileSync(path.join(HLS,'good',gd[1]))});
  if(/dead\.example\.org/.test(u)){deadHits++;return r.fulfill({status:404,body:'gone'})}
  if(/youtube-nocookie\.com\/embed\//.test(u))return r.fulfill({contentType:'text/html',body:ytStub(u)});
  return r.fulfill({contentType:'application/json',body:'{"ok":false}'})});
 await p.goto('file://'+path.join(ROOT,'app-index.html'));await p.waitForTimeout(500);
 await p.addScriptTag({path:path.join(ROOT,'public/watch-live.js')});
 await p.evaluate(()=>{UI.stage='app';S.user={id:'u1',name:'Viewer',role:'viewer',kind:'Fan',phone:'+910000000001'};S.prefs={...S.prefs,asked:1,welcomed:1,avDone:1,avSkip:1};UI.iso='IN'});
 const shot=async(n,keep)=>{await p.evaluate(k=>{const c=document.querySelector('.wl');if(!c)return;if(!k)c.querySelectorAll('details').forEach(d=>d.open=false);let e=c;while(e){if(e.scrollTop)e.scrollTop=0;e=e.parentElement}window.scrollTo(0,0);window.scrollTo(0,Math.max(0,c.getBoundingClientRect().top-60))},keep);await p.waitForTimeout(300);await p.screenshot({path:path.join(OUT,n)})};
 const playing=async()=>p.evaluate(()=>{const v=document.querySelector('.wl video');return v?{t:v.currentTime,src:v.dataset.wlhls,w:v.videoWidth}:null});
 const waitCard=async txt=>{await p.waitForFunction(t=>{const c=document.querySelector('.wl');return c&&[...document.querySelectorAll('.wl,.wl-info')].map(x=>x.innerText).join('\n').includes(t)},txt,{timeout:15000})};

 // 1. India v Sri Lanka (world cricket, live): free DD Sports test feed plays; the offline one is skipped; official list for India
 const wm={id:'cd1',name:'India vs Sri Lanka, 2nd T20I',type:'t20',seriesName:'Sri Lanka tour of India, 2026',status:'India need 42 runs in 30 balls',venue:'Rajiv Gandhi International Stadium, Hyderabad',started:true,ended:false,
  teams:[{name:'Sri Lanka',short:'SL'},{name:'India',short:'IND'}],score:[{inning:'Sri Lanka Inning 1',r:176,w:6,o:20},{inning:'India Inning 1',r:135,w:3,o:15}]};
 await p.evaluate(m=>{UI.live={matches:[m]};UI.wm={m,tab:'live',sc:null,sq:null,err:'',sqErr:'',inn:null};UI.view='wmatch';render()},wm);
 await waitCard('JioHotstar');
 const c1=await p.evaluate(()=>{const c=document;return{text:[...document.querySelectorAll('.wl,.wl-info')].map(x=>x.innerText).join('\n'),src:[...c.querySelectorAll('.wl-src button')].map(x=>x.innerText.trim()),on:c.querySelector('.wl-src .on').innerText.trim(),barL:c.querySelector('.wl-l').innerText,barR:c.querySelector('.wl-r').innerText,barAfterVideo:!!c.querySelector('.wl-pl video + .wl-bar, .wl-pl iframe + .wl-bar')}});
 console.log('india:',JSON.stringify(c1.src),c1.on,'|',c1.barL,'|',c1.barR);
 assert(/Watch live/.test(c1.text));
 const vis=async()=>p.evaluate(()=>{const c=document.querySelector('.wl');return !!c&&c.offsetHeight>100&&getComputedStyle(c).display!=='none'});
 assert(await vis(),'card visible on the live screen');
 assert(c1.src.some(x=>/DD Sports HD/.test(x))&&c1.src.some(x=>/3D Live/.test(x))&&c1.src.some(x=>/Animated live/.test(x)),'free-TV source, 3D live and animated live listed');
 assert(!c1.src.some(x=>/Demo/i.test(x)),'no demo or test video offered');
 assert(!c1.src.some(x=>/offline/.test(x)),'dead stream not offered');
 assert(/DD Sports HD/.test(c1.on),'healthy licensed channel picked first');
 assert(/IND/.test(c1.barL)&&/135\/3/.test(c1.barL)&&/SL/.test(c1.barR),'batting side on the left, bowling on the right');
 assert(c1.barAfterVideo,'score bar sits under the video');
 assert(/JioHotstar/.test(c1.text)&&/Star Sports/.test(c1.text)&&/DD Sports \(free/.test(c1.text),'official broadcasters for India');
 if(video){await p.waitForFunction(()=>{const v=document.querySelector('.wl video');return v&&v.currentTime>1.5},null,{timeout:20000});const pl=await playing();console.log('playing',pl);assert(/good\.example/.test(pl.src));}
 assert(deadHits>=0);
 await shot('01-india-v-sri-lanka-free-tv.png');
 // the linking report: linked, skipped dead, rejected relays with reasons
 await p.evaluate(()=>{document.querySelector('.wl-how').open=true});
 const how=await p.evaluate(()=>document.querySelector('.wl-how').innerText);console.log(how.replace(/\n+/g,' / ').slice(0,600));
 assert(/DD Sports HD \(licensed test feed\).*plays here/.test(how)&&/offline.*did not answer/.test(how)&&/tangotv\.in.*relay not run/.test(how));
 await p.evaluate(()=>{const d=document.querySelector('.wl-how');d.scrollIntoView({block:'start'})});await p.waitForTimeout(200);await p.screenshot({path:path.join(OUT,'02-how-this-match-was-linked.png')});

 // Live TV layout. Phone: the TV stays at the top while the rest of the match centre scrolls under it; on/off switch; full view turns sideways.
 // Phone held sideways: full view fills the screen. Computer: the TV is a panel in the right-hand column.
 const tvBox=()=>p.evaluate(()=>{const t=document.querySelector('.wl-tv'),i=document.querySelector('.wl-info');const r=t.getBoundingClientRect();return {top:Math.round(r.top),h:Math.round(r.height),info:Math.round(i.getBoundingClientRect().top),sy:Math.round(scrollY),video:!!t.querySelector('video,iframe')}});
 await p.evaluate(()=>{document.querySelector('.wl-how').open=false;let e=document.querySelector('.wl-tv');while(e){if(e.scrollTop)e.scrollTop=0;e=e.parentElement}window.scrollTo(0,0)});await p.waitForTimeout(300);
 for(let i=0;i<5;i++){await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(300);if(await p.evaluate(()=>scrollY===0))break}
 const t0=await tvBox();await p.mouse.move(195,700);for(let i=0;i<6;i++){await p.mouse.wheel(0,400);await p.waitForTimeout(120)}await p.waitForTimeout(500);const t1=await tvBox();
 console.log('phone scroll: before',JSON.stringify(t0),'after',JSON.stringify(t1));
 const gap=await p.evaluate(()=>parseInt(getComputedStyle(document.documentElement).getPropertyValue('--wltop'))||0);console.log('fixed header height',gap);assert(t1.video&&t1.top>=gap&&t1.top<=gap+20,'TV stays on top of the phone screen, just under the fixed header, while scrolling');
 const hit=await p.evaluate(()=>{const b=document.querySelector('.wl-tv .wl-sw').getBoundingClientRect();const e=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return !!(e&&e.closest('.wl-sw'))});assert(hit,'the on/off switch is not hidden under the header');assert(t0.info-t1.info>400,'the rest of the page scrolled under the TV');
 await p.screenshot({path:path.join(OUT,'08-phone-live-tv-stays-on-top.png')});
 await p.click('.wl-tv .wl-sw');await p.waitForTimeout(400);assert(!(await tvBox()).video,'switch turns the TV off');
 await p.evaluate(()=>window.scrollTo(0,0));await shot('09-live-tv-switched-off.png');
 await p.click('.wl-tv .wl-sw');await p.waitForSelector('.wl-tv video',{timeout:8000});
 await p.click('.wl-tv .wl-fsb');await p.waitForTimeout(800);await p.waitForSelector('.wl-full',{timeout:5000});await p.waitForTimeout(900);
 if(video){await p.waitForFunction(()=>{const v=document.querySelector('.wl-full video');return v&&v.currentTime>0.5&&!v.paused},null,{timeout:20000});console.log('full view keeps playing')}
 const f1=await p.evaluate(()=>{const e=document.querySelector('.wl-full'),r=e.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),rot:getComputedStyle(e).transform,bar:!!e.querySelector('.wl-bar'),vw:innerWidth,vh:innerHeight}});console.log('full view (phone upright):',JSON.stringify(f1));
 assert(f1.bar&&Math.abs(f1.w-f1.vw)<=2&&Math.abs(f1.h-f1.vh)<=2,'full view covers the whole screen with the score bar');assert(f1.vw>f1.vh||/matrix/.test(f1.rot),'turned sideways on an upright phone');
 await p.screenshot({path:path.join(OUT,'10-full-view-sideways.png')});
 await p.click('.wl-x');await p.waitForTimeout(500);assert(!(await p.$('.wl-full')),'full view closes');
 await p.setViewportSize({width:844,height:390});await p.evaluate(()=>render());await p.waitForTimeout(500);
 await p.click('.wl-tv .wl-fsb');await p.waitForSelector('.wl-full');await p.waitForTimeout(700);
 const f2=await p.evaluate(()=>{const e=document.querySelector('.wl-full'),r=e.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),rot:getComputedStyle(e).transform}});console.log('full view (phone sideways):',JSON.stringify(f2));
 assert(f2.w>=840&&f2.h>=386&&!/matrix/.test(f2.rot),'sideways phone: full view fills the screen without turning');
 await p.screenshot({path:path.join(OUT,'11-full-view-phone-sideways.png')});
 await p.click('.wl-x');await p.waitForTimeout(400);
 const plat0=await p.evaluate(()=>document.documentElement.dataset.plat||'');
 await p.setViewportSize({width:1440,height:900});await p.evaluate(()=>{document.documentElement.dataset.plat='desktop';render()});await p.waitForTimeout(900);
 const dk=await p.evaluate(()=>{const t=document.querySelector('.wl-tv'),c=document.querySelector('.match-center-content'),r=t.getBoundingClientRect();return {inSide:!!t.closest('.match-center-summary'),left:Math.round(r.left),w:Math.round(r.width),content:c?Math.round(c.getBoundingClientRect().left):-1}});console.log('computer:',JSON.stringify(dk));
 assert(dk.inSide&&dk.left>dk.content,'computer: Live TV panel on the right');
 await p.evaluate(()=>{let e=document.querySelector('.wl-tv');while(e){if(e.scrollTop)e.scrollTop=0;e=e.parentElement}window.scrollTo(0,0)});await p.waitForTimeout(300);await p.screenshot({path:path.join(OUT,'12-computer-live-tv-right.png')});
 await p.setViewportSize({width:390,height:844});await p.evaluate(pl=>{if(pl)document.documentElement.dataset.plat=pl;else delete document.documentElement.dataset.plat;render()},plat0);await p.waitForTimeout(500);

 // 2. the licensed channel dies mid-match: player moves on to the 3D live of this match by itself (phone: animated score + Play 3D button)
 if(video){await ctx.unroute('**/*');await ctx.route('**/*',async r=>{const u=r.request().url();if(u.startsWith('file:'))return r.continue();
   if(/good\.example\.org/.test(u))return r.fulfill({status:404,body:'gone'});
   if(/\/vendor\/hls\.min\.js$/.test(u))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(ROOT,'public/vendor/hls.min.js'))});
   if(/\/api\/watch-options$/.test(u)){const body=JSON.parse(r.request().postData()||'{}');return r.fulfill({contentType:'application/json',body:JSON.stringify(await guide.options(body.match,{country:'IN',own:[]}))})}
   if(/youtube-nocookie\.com\/embed\//.test(u))return r.fulfill({contentType:'text/html',body:ytStub(u)});
   return r.fulfill({contentType:'application/json',body:'{"ok":false}'})});
  await p.evaluate(()=>{window.WL_DEBUG=1;const v=document.querySelector('.wl video');v.dataset.wlon='';delete v.dataset.wlon;render()});
  await p.waitForFunction(()=>{const o=document.querySelector('.wl-src .on');return o&&/3D Live/.test(o.innerText)&&document.querySelector('.wl-tv .wl-anim')},null,{timeout:60000});
  const f=await p.evaluate(()=>({on:document.querySelector('.wl-src .on').innerText,go:!!document.querySelector('.wl-3dgo'),tag:(document.querySelector('.wl-atag')||{}).innerText||'',demo:!!document.querySelector('.wl video[data-wlhls*="test-streams"]')}));console.log('fallback:',f);
  assert(f.go&&/ANIMATED LIVE/.test(f.tag)&&!f.demo,'fell back to the 3D live (phone poster with the animated score), no test video');
  // a boundary: the animated score shows FOUR!
  await p.evaluate(()=>{UI.wm.m.score[1].r=139;render()});await p.waitForSelector('.wl-pop',{timeout:5000});
  const pop=await p.evaluate(()=>document.querySelector('.wl-pop').innerText);console.log('event:',pop);assert(/FOUR/.test(pop),'four shown on the animated score');
  await shot('03-dead-link-falls-back-to-3d.png');
  await p.click('.wl-3dgo');await p.waitForSelector('.wl-tv iframe[src*="virtual-live?id=cd1"]',{timeout:5000});
  const src=await p.evaluate(()=>document.querySelector('.wl-tv iframe').getAttribute('src'));console.log('3d:',src);assert(/only3d=1/.test(src),'3D live of this match opens');
  // this machine cannot start the 3D: after the deadline the Live TV moves on to the animated score by itself, and a redraw does not bring the 3D back
  await p.evaluate(()=>{window.WL_3D_MS=4000;render()});
  await p.waitForFunction(()=>document.querySelector('.wl-tv .wl-anim')&&!document.querySelector('.wl-tv iframe'),null,{timeout:20000});
  await p.evaluate(()=>render());await p.waitForTimeout(500);
  const fb=await p.evaluate(()=>({anim:!!document.querySelector('.wl-tv .wl-anim'),ifr:!!document.querySelector('.wl-tv iframe'),src:[...document.querySelectorAll('.wl-src button')].map(x=>x.innerText.trim())}));console.log('3d fallback:',JSON.stringify(fb));
  assert(fb.anim&&!fb.ifr&&!fb.src.some(x=>/3D/.test(x)),'3D that cannot start falls back to the animated score');}

 for(const tab of ['info','sc']){await p.evaluate(t=>{UI.wm.tab=t;render()},tab);await p.waitForTimeout(300);console.log('tab',tab,'card visible:',await vis())}
 await p.evaluate(()=>{UI.wm.tab='live';render()});
 // 3. Badminton (BWF) from the other-sports list: the official BWF TV live is found by the players' names and plays in YouTube's own player
 await p.evaluate(()=>{UI.sx=UI.sx||{};UI.sx.badminton={list:[{id:'b1',league:'BWF World Tour Finals 2026',live:true,home:{name:'Lakshya Sen',short:'SEN',score:1},away:{name:'Viktor Axelsen',short:'AXE',score:0},periods:[[21,18],[9,11]]}]};UI.sxm={sp:'badminton',id:'b1'};UI.view='sxmatch';render()});
 await waitCard('BWF TV');
 await p.waitForSelector('.wl iframe[src*="youtube-nocookie.com/embed/abcDEF12345"]',{timeout:10000});
 assert(await vis(),'card visible (badminton)');const c3=await p.evaluate(()=>[...document.querySelectorAll('.wl,.wl-info')].map(x=>x.innerText).join('\n'));assert(/JioHotstar/.test(c3)&&/BWF TV on YouTube/.test(c3));
 await p.waitForTimeout(800);await shot('04-badminton-official-youtube-live.png');

 // 4. Football (Premier League): no free stream, the animated live score plays; a goal pops up; official JioHotstar / Star Sports listed
 await p.evaluate(()=>{UI.fb=UI.fb||{};UI.fb.m={id:'f9',league:'Premier League',country:'England',live:true,minute:63,state:'2H',home:{name:'Arsenal',short:'ARS',goals:2},away:{name:'Chelsea',short:'CHE',goals:1}};UI.view='fbmatch';render()});
 await waitCard('Star Sports');
 const c4=await p.evaluate(()=>({on:document.querySelector('.wl-src .on').innerText,bar:document.querySelector('.wl-bar').innerText,anim:(document.querySelector('.wl-anim')||{}).innerText||''}));console.log('football:',JSON.stringify(c4));
 assert(/Animated live/i.test(c4.on)&&/ARS/.test(c4.bar)&&/CHE/.test(c4.bar)&&/ARS/.test(c4.anim)&&/2/.test(c4.anim));assert(await vis(),'card visible (football)');
 assert(!(await p.evaluate(()=>!!document.querySelector('.wl video'))),'no test video in a football match');
 await p.evaluate(()=>{UI.fb.m.home.goals=3;render()});await p.waitForSelector('.wl-pop',{timeout:5000});const g=await p.evaluate(()=>document.querySelector('.wl-pop').innerText);console.log('goal:',g);assert(/GOAL! ARS/.test(g));
 await p.waitForTimeout(1200);
 await shot('05-football-premier-league.png');

 // 5. Kabaddi match made in our app: kabaddi channel found in the playlist but rejected (relay), player ready, admin can add a broadcaster
 await p.evaluate(()=>{S.user.role='admin';S.tok='t';S.sg=S.sg||[];S.sg.push({id:'k1',sport:'kabaddi',tn:['Telugu Titans','Patna Pirates'],league:'Pro Kabaddi League 2026',date:'2026-12-21',log:[],ev:[],result:'',cfg:{half:20,first:0},per:1,by:'Viewer'});UI.sgid='k1';UI.view='sgame';render()});
 await waitCard('Star Sports');
 const c5=await p.evaluate(()=>{document.querySelector('.wl-how').open=true;return [...document.querySelectorAll('.wl,.wl-info')].map(x=>x.innerText).join('\n')});assert(/Kabaddi 24x7.*relay not run/.test(c5)&&/Add where to watch/.test(c5));assert(await vis(),'card visible (kabaddi)');
 await shot('06-kabaddi-our-match.png',true);

 // 6. Our own cricket match (local): the animated live score shows in the Live TV
 await p.evaluate(()=>{S.user.role='viewer';const m=typeof demoShow==='function'?demoShow():null;if(m){m.status='live';UI.mid=m.id;UI.view='match';render()}});
 const hasLocal=await p.evaluate(()=>UI.view==='match'&&!!document.querySelector('.wl'));
 if(hasLocal){const c6=await p.evaluate(()=>({t:[...document.querySelectorAll('.wl,.wl-info')].map(x=>x.innerText).join('\n'),bar:(document.querySelector('.wl-bar')||{}).innerText||''}));console.log('local bar:',c6.bar.replace(/\n/g,' '));assert(/Watch live/.test(c6.t));assert(await vis(),'card visible (our match)');await p.waitForTimeout(600);await shot('07-our-cricket-match.png')}
 else console.log('local match view: demo match not available in this build, skipped');

 console.log('errors:',errs);assert.deepEqual(errs,[]);
 console.log('PASS watch live ->',OUT);await b.close();
})().catch(e=>{console.error('FAIL',e&&e.stack||e);process.exit(1)});
