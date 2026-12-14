/* Offline private render smoke; no public asset route, screenshots or player claims. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join,resolve}=require('node:path');
const {chromium}=require('playwright');

const root=resolve(__dirname,'..');
const fixtureModule='https://private-renderer.test/__test_capture.mjs';
const origin='https://private-renderer.test';
const threePrefix='https://unpkg.com/three@0.169.0/';

(async()=>{
  assert.ok(process.env.SH_THREE_DIST,'Set SH_THREE_DIST to an installed Three.js 0.169.0 package');
  const source=await fs.readFile(join(root,'public/shb/game.html'),'utf8');
  assert.ok(source.includes('function renderGround()'));
  // Test-only exposure of the exact deployed rig adapter; the application is unchanged.
  const html=source.replace('function renderGround(){',
    'window.__privateRigSmoke={THREE,GLTFLoader,rigFromGLTF,renderer};function renderGround(){');
  const privateCode=await fs.readFile(join(root,'private-match-portrait-renderer.mjs'),'utf8');
  const browser=await chromium.launch({executablePath:process.env.SH_CHROMIUM||undefined,
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:960,height:620}});
    const shaderErrors=[];
    page.on('console',msg=>{if (/Shader Error|VALIDATE_STATUS/i.test(msg.text())) shaderErrors.push(msg.text());});
    await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};});
    const blocked=[];
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url());
      const headers={'access-control-allow-origin':'*'};
      if(u.href===fixtureModule) return route.fulfill({body:privateCode,contentType:'text/javascript'});
      if(u.href.startsWith(threePrefix)) return route.fulfill({path:join(process.env.SH_THREE_DIST,
        u.pathname.slice('/three@0.169.0/'.length)),contentType:'text/javascript',headers});
      if(u.origin!==origin) {blocked.push(u.origin);return route.abort();}
      if(u.pathname==='/shb/game.html') return route.fulfill({body:html,contentType:'text/html'});
      if(u.pathname.startsWith('/api/')) return route.fulfill({status:404,body:''});
      if(!/^\/(?:shb|vendor)\/[a-zA-Z0-9_./-]+\.(?:js|mjs|glb|png|webp|css|jpg|svg)$/.test(u.pathname))
        return route.abort();
      try { return await route.fulfill({path:join(root,'public',u.pathname)}); }
      catch { return route.abort(); }
    });
    await page.goto(origin+'/shb/game.html?faceid=1&mute=1');
    await page.waitForFunction(()=>window.__privateRigSmoke?.renderer);
    const template=await fs.readFile(join(root,'review-assets/avatars/sh07-cricket-kit/SH-07-Cricket-Kit.glb'));
    const embedded=await page.evaluate(async ({module,b64})=>{
      const {capturePrivateThreeRig}=await import(module);
      const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer;
      const pixelsBehind=[];
      const facts=await capturePrivateThreeRig(window.__privateRigSmoke,bytes,178,({view,renderer,target})=>{
        const rgba=new Uint8Array(target.width*target.height*4);
        renderer.readRenderTargetPixels(target,0,0,target.width,target.height,rgba);
        let drawn=0;
        for(let i=0;i<rgba.length;i+=4) {
          if(rgba[i]!==rgba[0] || rgba[i+1]!==rgba[1] || rgba[i+2]!==rgba[2]) drawn++;
        }
        pixelsBehind.push([view,drawn]);
      });
      return {facts,pixelsBehind};
    },{module:fixtureModule,b64:template.toString('base64')});
    assert.equal(embedded.facts.status,'captured');
    assert.equal(embedded.facts.bones,16);
    assert.ok(Math.abs(embedded.facts.rigHeightCm-178)<=3);
    assert.ok(embedded.facts.textureMaps>=5);
    assert.ok(embedded.facts.materials>=10);
    assert.deepEqual(embedded.facts.views.map(view=>view.view),['front','three-quarter','back']);
    assert.ok(embedded.facts.views.every(view=>view.drawnSkinnedMeshes>0));
    assert.ok(embedded.pixelsBehind.every(([,drawn])=>drawn>1500));

    // Rewrite only the template JSON for adversarial rendering cases. Keep BIN
    // and all geometry unchanged, and do not identify the template as a player.
    const mutateTemplate=(change)=>{
      const jsonLength=template.readUInt32LE(12),js=JSON.parse(template.subarray(20,20+jsonLength));
      change(js);
      const raw=Buffer.from(JSON.stringify(js));
      const padded=Buffer.concat([raw,Buffer.alloc((4-raw.length%4)%4,32)]);
      const header=Buffer.from(template.subarray(0,20));
      header.writeUInt32LE(template.length-jsonLength+padded.length,8);
      header.writeUInt32LE(padded.length,12);
      return Buffer.concat([header,padded,template.subarray(20+jsonLength)]);
    };
    const malformed=[
      mutateTemplate(js=>{js.nodes.find(n=>n.name==='LeftFoot').name='NotAnApprovedFoot';}),
      mutateTemplate(js=>{const image=js.images[0];delete image.bufferView;image.uri='https://not-approved.invalid/unknown.png';}),
    ];
    for(const m of malformed) {
      const outcome=await page.evaluate(async({module,b64})=>{
        const {capturePrivateThreeRig}=await import(module);
        try {
          await capturePrivateThreeRig(window.__privateRigSmoke,Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,178);
          return 'accepted';
        } catch { return 'rejected'; }
      },{module:fixtureModule,b64:m.toString('base64')});
      assert.equal(outcome,'rejected');
    }
    // A distinct procedural synthetic roster uses the real signed file store
    // and private worker custody. SH-07 was never attached to roster IDs.
    const {fresh,syntheticRigGlb}=await import('./fixtures/private-portrait-store.mjs');
    const {createPrivatePortraitWorker}=await import('../private-match-portrait-storage.mjs');
    const {loadPrivatePortraitActor}=await import('../private-match-portrait-renderer.mjs');
    const cleanups=[];
    try {
      const fixture=await fresh({after:fn=>cleanups.push(fn)},syntheticRigGlb);
      const worker=createPrivatePortraitWorker(fixture.config);
      const job=await worker.prepare(fixture.request);
      assert.equal(job.status,'ready_to_render');
      const actors=[job.handoff[0],job.handoff[11]];
      for(const actor of actors) {
        const result=await loadPrivatePortraitActor(worker,job,actor.playerId,(bytes,binding)=>page.evaluate(
          async({module,b64,height})=>{
            const {capturePrivateThreeRig}=await import(module);
            return capturePrivateThreeRig(window.__privateRigSmoke,Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,height);
          },{module:fixtureModule,b64:Buffer.from(bytes).toString('base64'),height:binding.heightCm}));
        assert.equal(result.status,'captured',JSON.stringify(result));
        assert.equal(result.binding.playerId,actor.playerId);
        assert.equal(result.binding.modelAssetId,actor.model.assetId);
        assert.equal(result.binding.kitRevision,actor.kitRevision);
        assert.equal(result.views.length,3);
        assert.ok(!Object.hasOwn(result.binding,'privateHandle'));
      }
    } finally {
      await Promise.all(cleanups.map(fn=>fn()));
    }
    assert.ok(!blocked.includes('https://not-approved.invalid'));
    assert.deepEqual(shaderErrors,[]);
    console.log('Fictional SH-07 template: existing rigFromGLTF drew a fully skinned textured model on three WebGL views. Invalid rigs and external textures rejected offline.');
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
