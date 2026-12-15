const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const base=process.env.SH_PREVIEW_URL||'http://127.0.0.1:19771/', three=process.env.SH_THREE_DIST;
const cdn='https://unpkg.com/three@0.169.0/';
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
for(const width of [800,390]){
 const p=await b.newPage({viewport:{width,height:760}}),errors=[],failed=[];
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 p.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)failed.push(r.url()+': '+r.status())});
 await p.addInitScript(()=>{window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};let n=371;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
 if(three)await p.route(cdn+'**',route=>route.fulfill({path:path.join(three,route.request().url().slice(cdn.length)),contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
 await p.goto(base,{waitUntil:'domcontentloaded'});
 const button=p.getByRole('button',{name:'2 Runs',exact:true});
 await p.waitForFunction(()=>!document.querySelector('[data-ball="2"]').disabled,null,{timeout:45000,polling:50}).catch(e=>{throw Error(e.message+'; '+JSON.stringify(failed))});
 await p.getByRole('button',{name:'Both Creases'}).click();
 assert.equal(await p.getByRole('button',{name:'Both Creases'}).getAttribute('aria-pressed'),'true');
 const f=p.frames()[1];assert.ok(f.url().includes('movement=v2'));
 await f.getByText('STADIUM V2 · 3D RECONSTRUCTION',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await button.click();
 await f.waitForFunction(()=>CRK.sim.phase==='runup',null,{timeout:4000,polling:50});
 const r=await f.evaluate(()=>{for(let i=0;i<2400;i++){CRK.tick(1/60);if(CRK.sim.phase==='idle')break} const state=CRK.state();const shot=__shbShot('image/jpeg');return {runs:state.score.runs,phase:state.phase,size:shot.length};});
 assert.equal(r.runs,2);assert.equal(r.phase,'idle');assert.ok(r.size>10000);
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(JSON.stringify({width,...r,camera:'Both Creases',label:true}));
 await p.close();
}
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
