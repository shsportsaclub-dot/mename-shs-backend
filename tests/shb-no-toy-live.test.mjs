import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const game=read('public/shb/game.html'), viewer=read('public/virtual-live.html');

test('the unloaded player rig has joints but no visible placeholder geometry',()=>{
  const fn=game.match(/function unpublishedAthleteRig\(\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(fn,'the visible default player must be replaced by a mesh-free rig');
  class Node {
    children=[];
    position={set(){}};
    add(n){this.children.push(n)}
  }
  const rig=vm.runInNewContext(fn+'\nunpublishedAthleteRig()',{
    THREE:{Group:Node,Object3D:Node,Mesh(){throw new Error('toy mesh')}},
    Rig:class{constructor(root,b){this.root=root;this.b=b}}
  });
  assert.equal(rig.root.visible,false);
  assert.equal(rig.pendingAthlete,true);
  assert.equal(rig.b.armL.length,3);
  assert.equal(rig.b.legR.length,3);
});
test('the old Xbot live-play renderer no longer ships or loads',()=>{
  assert.equal(fs.existsSync(new URL('../public/vendor/shplay3d.js',import.meta.url)),false);
  assert.doesNotMatch(viewer,/shplay3d|p3dInit/);
  assert.doesNotMatch(game,/\bbuildHuman\(|\bprocBatter\(|Classic cricketer selected|await .*loadAsync\(base\+'Xbot\.glb'\)/);
});
test('the live viewer does not mount the old field while the replacement is held',()=>{
  const fn=viewer.match(/function sh3dMake\(\)\{[\s\S]*?\n(?=const STREAMER)/)?.[0];
  assert.ok(fn);
  const verify=[];
  vm.runInNewContext(fn+'\nsh3dMake()',{
    SH3D:{f:null},SH_LITE:false,CLEAR:false,FIELD_VIEW:true,REPLACEMENT_3D_RELEASED:false,
    humanFieldState:s=>verify.push(s),
    Q:new URLSearchParams('id=match&view=field'),
    document:{createElement(){throw new Error('A held live field cannot create an iframe')}}
  });
  assert.deepEqual(verify,['unavailable']);
});
