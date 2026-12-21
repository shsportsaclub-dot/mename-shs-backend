// Phone-size browser test of the Go Live fee with the real server. Prices are sample values for the test, set by the "admin" here.
// The UTRs are made up; no real payment is made. Run: CHROMIUM_PATH=/path/to/chrome node tests/golive-ui.cjs
const {chromium}=require('playwright');const {spawn}=require('child_process');const fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SHOTS||path.join(os.tmpdir(),'shots-golive');fs.mkdirSync(OUT,{recursive:true});
const SECRET='x',port=8312,B='http://127.0.0.1:'+port,dir=fs.mkdtempSync(path.join(os.tmpdir(),'glui-')),file=path.join(dir,'d.json');
const sign=ph=>{const b=Buffer.from(JSON.stringify({p:ph,e:Date.now()+1e9,i:Date.now()})).toString('base64url');return b+'.'+crypto.createHmac('sha256',SECRET).update(b).digest('base64url')};
fs.writeFileSync(file,JSON.stringify({users:{'9000000010':{nick:'Boss',name:'Boss',role:'admin'},'9000000011':{nick:'Org A',name:'Org A',role:'scorer'},'9000000012':{nick:'Org B',name:'Org B',role:'scorer'}},shared:{}}));
const T={ad:sign('9000000010'),a:sign('9000000011'),b:sign('9000000012')};
const api=async(m,p,tk,body)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',authorization:'Bearer '+tk},body:body?JSON.stringify(body):undefined});return r.json()};
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++};
(async()=>{const srv=spawn('node',['server.js'],{cwd:ROOT,env:{...process.env,PORT:String(port),DATA_FILE:file,SESSION_SECRET:SECRET,TRACKER:'0',IPTV_PLAYLISTS:'https://127.0.0.1:1/none.m3u',WATCH_GUIDE_WAIT_MS:'800'},stdio:'ignore'});
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(let i=0;i<60;i++){try{await fetch(B+'/api/golive/fee');break}catch{await new Promise(r=>setTimeout(r,250))}}
  const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route(/youtube|googlevideo|ytimg|fonts\.g/,r=>r.abort());
  await p.goto(B+'/');await p.waitForTimeout(1500);
  const as=async(who,tok)=>p.evaluate(([u,t,base])=>{S.settings.apiUrl=base;S.user=u;S.tok=t;S.prefs={...(S.prefs||{}),asked:1,welcomed:1};UI.stage='app';UI.gl=null;render()},[who,tok,B]);
  const go=async v=>{await p.evaluate(v=>{UI.view=v;render()},v);await p.waitForTimeout(900);await p.evaluate(()=>render());await p.waitForTimeout(300)};
  const shot=async(name,sel)=>{if(sel)await p.evaluate(s=>{const e=document.querySelector(s);if(e){let a=e.parentElement;while(a){if(a.scrollHeight>a.clientHeight)a.scrollTop=0;a=a.parentElement}window.scrollTo(0,0);const y=e.getBoundingClientRect().top+scrollY-150;window.scrollTo(0,y)}},sel);await p.waitForTimeout(250);await p.screenshot({path:path.join(OUT,name)})};
  // 1. the super admin sets sample prices on the admin page
  await as({name:'Boss',nick:'Boss',role:'admin',phone:'9000000010'},T.ad);
  await go('settings');ok(await p.locator('#gl-admin-card').count()===1,'admin sees the Go Live fee card in Settings');
  await go('golive');ok(/Go Live fee/.test(await p.innerText('main').catch(()=>p.innerText('body'))),'admin page opens');
  await p.fill('#gl-ours','20');await p.fill('#gl-own','50');await p.fill('#gl-upi','owner@okbank');await p.fill('#gl-name','Scoring Heroes');await p.fill('#gl-note','Sample prices for this test');
  await p.click('[data-a="glSave"][data-v="1"]');await p.waitForTimeout(900);
  const fee=await api('GET','/api/golive/fee',T.ad);ok(fee.fee.on&&fee.fee.ours===2000&&fee.fee.own===5000,'prices saved from the admin page');
  await shot('12-golive-admin-prices.png','#gl-set');await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(200);await p.screenshot({path:path.join(OUT,'11-golive-admin-top.png')});
  // 2. an organiser opens the scoring screen: the stream link box is replaced by the fee choices
  await as({name:'Org A',nick:'Org A',role:'scorer',phone:'9000000011'},T.a);
  const key=await p.evaluate(()=>{const m=demoShow();UI.sid=m.id;return 'm'+m.id});
  await go('score');await p.waitForTimeout(800);await p.evaluate(()=>render());await p.waitForTimeout(300);
  let t=await p.locator('#golive-fee').innerText().catch(()=>'');
  ok(/Scoring Heroes channel/.test(t)&&/Your own channel/.test(t)&&/₹20/.test(t)&&/₹50/.test(t),'organiser sees both choices with the admin prices');
  ok(await p.locator('form[data-f="scstream"]').count()===0,'no stream link box before paying');ok(!/paste the live link above/.test(await p.locator('.sh-scstr').innerText()),'no hint about a box that is not there');
  await shot('13-golive-organiser-choices.png','.sh-scstr');
  // 3. Pay ₹50 for own channel: the UPI payment page opens, the organiser sends a (made-up) UTR
  await p.click('[data-a="glPay"][data-v="own"]');await p.waitForTimeout(1500);
  t=await p.innerText('body');ok(/ v /.test(t.split('Go Live fee: your own channel')[1]||''),'payment title names the match');ok(/Go Live fee: your own channel/.test(t)&&/₹50/.test(t)&&/owner@okbank/.test(t),'UPI page shows the fee, amount and the owner UPI ID');
  await shot('14-golive-pay-upi.png');
  await p.fill('#py-utr','111122223333');await p.click('[data-a="pySend"]');await p.waitForTimeout(1200);
  await go('score');await p.evaluate(()=>{UI.gl.at={};render()});await p.waitForTimeout(1200);
  await p.waitForFunction(()=>/admin is checking/.test((document.querySelector('#golive-fee')||{}).innerText||''),null,{timeout:10000}).catch(()=>{});   // the slower CI machine needs more than a fixed pause for the payment status to come back
  t=await p.locator('#golive-fee').innerText().catch(()=>'');ok(/admin is checking/.test(t),'organiser sees that the admin is checking');
  await shot('15-golive-waiting.png','.sh-scstr');
  // 4. the admin confirms on the admin page
  await as({name:'Boss',nick:'Boss',role:'admin',phone:'9000000010'},T.ad);await go('golive');await p.waitForTimeout(600);
  t=await p.innerText('body');ok(/111122223333/.test(t)&&/Waiting for you\s*1/.test(t),'admin sees the UTR waiting');
  await shot('16-golive-admin-payments.png','.gl-pay');
  await p.click('[data-a="glYes"]');await p.waitForTimeout(1200);t=await p.innerText('body');ok(/Paid\s*1 · ₹50/.test(t),'admin marked it paid');
  // 5. the organiser can now save their own stream link
  await as({name:'Org A',nick:'Org A',role:'scorer',phone:'9000000011'},T.a);await p.evaluate(()=>{const m=demoShow();UI.sid=m.id});await go('score');await p.waitForTimeout(1200);await p.evaluate(()=>render());
  ok(await p.locator('form[data-f="scstream"]').count()===1,'stream link box is open after the admin confirmed');
  t=await p.locator('.sh-scstr').innerText();ok(/Go Live fee paid/.test(t),'shows Go Live fee paid');
  await p.fill('form[data-f="scstream"] input[name="url"]','https://www.youtube.com/live/sample123');await p.click('form[data-f="scstream"] button.btn');await p.waitForTimeout(1200);
  const s=await (await fetch(B+'/api/streams')).json();ok(s.streams[key]==='https://www.youtube.com/live/sample123','the link is saved on the server');
  await p.evaluate(()=>{UI.scStr=true;render()});await shot('17-golive-unlocked.png','.sh-scstr');
  // 6. a second organiser pays for our channel; after the admin confirms and adds the key, the key shows only for them
  const st=await api('POST','/api/golive/start',T.b,{key,opt:'ours'}),sub=await api('POST','/api/pay/submit',T.b,{id:st.charge,utr:'444455556666'});
  await api('POST','/api/pay/decide',T.ad,{id:st.charge,sid:sub.id,status:'confirmed'});
  await as({name:'Boss',nick:'Boss',role:'admin',phone:'9000000010'},T.ad);await go('golive');await p.waitForTimeout(600);
  await p.fill('#glw-'+st.charge,'https://www.youtube.com/live/ourchannel1');await p.fill('#gli-'+st.charge,'abcd-efgh-ijkl-mnop');await p.click('[data-a="glAttach"]');await p.waitForTimeout(1000);
  await as({name:'Org B',nick:'Org B',role:'scorer',phone:'9000000012'},T.b);await p.evaluate(()=>{const m=demoShow();UI.sid=m.id});await go('score');await p.waitForTimeout(1200);await p.evaluate(()=>render());
  t=await p.locator('#golive-fee').innerText().catch(()=>'');ok(/Go Live fee paid/.test(t)&&/abcd-efgh-ijkl-mnop/.test(t),'our-channel organiser sees the stream key');
  ok(await p.locator('form[data-f="scstream"]').count()===0,'our-channel organiser does not get the own link box');
  await shot('18-golive-our-channel-key.png','.sh-scstr');
  ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'fits the phone width');
  ok(!errs.length,'no page errors '+errs.join(' | '));
 }finally{await b.close();srv.kill()}
 console.log(fails?'FAILED '+fails:'PASS go live fee ui');process.exitCode=fails?1:0})();
