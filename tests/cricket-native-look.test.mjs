import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as look from '../public/vendor/shnative-look.js';

test('native cloth keeps the original atlas and alpha but does not multiply colors down to black', () => {
  assert.equal(typeof look.setClothResponse,'function');
  const shader={fragmentShader:'#include <map_fragment>'};
  look.setClothResponse(shader);
  assert.match(shader.fragmentShader,/diffuseColor\s*\*=\s*sampledDiffuseColor/);
  assert.match(shader.fragmentShader,/mix\(vec3\(/);
  assert.doesNotMatch(shader.fragmentShader,/sampledDiffuseColor\.a\s*=/);
});

test('original grass, wicket and stands draw tile data without external assets', () => {
  for(const draw of [look.drawTurf, look.drawWornWicket, look.drawTerraces]){
    const fills=[];
    const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),fillRect:(...a)=>fills.push(a)},{get(o,k){return o[k]||(()=>{})}});
    draw(ctx,512,256);
    assert.ok(fills.length>300);
    assert.ok(fills.every(x=>x.every(Number.isFinite)));
  }
});

test('sleeve taper changes the bulky upper arm but preserves neck, elbow and wrist edges', () => {
  assert.equal(typeof look.sleeveShape,'function');
  assert.equal(look.sleeveShape(-.28,1),1);
  assert.equal(look.sleeveShape(1,1),1);
  assert.equal(look.sleeveShape(.35,0),1);
  assert.ok(look.sleeveShape(.35,.9)<.81);
  assert.ok(look.sleeveShape(.64,.8)>look.sleeveShape(.35,.8));
});

test('sleeve fit preserves the source and keeps shared skin/shirt seam positions identical',async()=>{
  const T=await import('../public/vendor/three.module.js');
  const group=new T.Group(), left=new T.Bone(), elbow=new T.Bone(), rest=new T.Bone();
  left.name='LeftArm';elbow.name='LeftForeArm';elbow.position.x=10;left.add(elbow);group.add(left,rest);
  const positions=new T.Float32BufferAttribute([3.5,2,0, 10,2,0, -3,2,0, 3.5,2,1],3);
  const skinIdx=new T.Uint16BufferAttribute([0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],4);
  const skinWeight=new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],4);
  const meshes=[0,1].map(i=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',positions);g.setAttribute('skinIndex',skinIdx);g.setAttribute('skinWeight',skinWeight);
    g.setIndex(i?[0,3,2]:[0,1,3]);
    const mesh=new T.SkinnedMesh(g,new T.MeshStandardMaterial());
    group.add(mesh);group.updateMatrixWorld(true);mesh.bind(new T.Skeleton([left,rest,elbow]));
    return mesh;
  });
  look.fitRocketboxSleeves(T,group);
  const [geometry,skin]=meshes.map(m=>m.geometry);
  const p=geometry.attributes.position;
  assert.notEqual(p,positions);
  assert.equal(p,skin.attributes.position);
  assert.ok(p.getY(0)<1.55,'the sleeve radius actually gets smaller');
  assert.equal(p.getY(1),2,'elbow edge is not moved');
  assert.equal(p.getY(2),2,'chest is not moved');
  assert.equal(positions.getY(0),2);
  assert.deepEqual(Array.from(geometry.index.array),[0,1,3]);
  assert.deepEqual(Array.from(skin.index.array),[0,3,2]);
});
