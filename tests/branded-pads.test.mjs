import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {GLTFLoader} from '../public/vendor/GLTFLoader.js';
import {Group,Raycaster,Vector3} from '../public/vendor/three.module.js';
import {brandLegPad} from '../public/virtual-next/branded-pads.js';

const asset=await new GLTFLoader().parseAsync(
  Uint8Array.from(readFileSync(new URL('../public/virtual-next/motion/kit-pads.glb',import.meta.url))).buffer,'',
);
for (const name of ['pad_l','pad_r','keeper_pad_l','keeper_pad_r']) {
  test(name+' receives fitted relief and stripes without changing the white pads',()=>{
    const pad=asset.scene.getObjectByName(name).clone(true);
    // Test in a mildly rotated shin socket, not just in world coordinates.
    const shin=new Group();
    shin.position.set(-.37,1.1,.83);
    shin.rotation.set(.5,-.38,.62);
    shin.add(pad);
    shin.updateMatrixWorld(true);
    const original=pad.children.slice();
    const white=original[0].material.color.getHexString();
    const owned=new Set();
    const group=brandLegPad(pad,owned);
    assert.equal(brandLegPad(pad,owned),group);
    assert.equal(group.parent,pad);
    assert.ok(group.getObjectByName('SH joined relief')?.isMesh);
    assert.ok(group.getObjectByName('SH SPORTS lettering')?.isMesh);
    assert.ok(group.getObjectByName('SH navy side binding')?.isMesh);
    assert.ok(group.getObjectByName('SH maroon side binding')?.isMesh);
    assert.ok(group.children.length>=4);
    assert.equal(original[0].material.color.getHexString(),white);
    let tested=0;
    for(const accent of group.children){
      assert.ok(owned.has(accent.geometry)&&owned.has(accent.material));
      const attr=accent.geometry.attributes.position;
      for(let i=0;i<attr.count;i+=5){
        const v=new Vector3().fromBufferAttribute(attr,i);
        const top=pad.localToWorld(new Vector3(v.x,v.y,.22));
        const dir=pad.localToWorld(new Vector3(v.x,v.y,-.22)).sub(top).normalize();
        const hit=new Raycaster(top,dir).intersectObjects(original,false)[0];
        assert.ok(hit,'badge is not outside the authored pad');
        const lift=v.z-pad.worldToLocal(hit.point).z;
        assert.ok(lift>0.0004&&lift<.0045,'relief is flush and not hidden: '+lift);
        tested++;
      }
    }
    assert.ok(tested>60);
    owned.forEach(r=>r.dispose());
  });
}
test('unrelated props are not decorated',()=>{
  assert.equal(brandLegPad(new Group(),new Set()),null);
});
