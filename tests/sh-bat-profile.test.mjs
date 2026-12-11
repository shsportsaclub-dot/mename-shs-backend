import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bladeProfile,cricketBlade} from '../public/shb/js/bat-profile.js';
test('blade has rounded shoulders and toe inside the existing contact envelope',()=>{
 assert.ok(bladeProfile.length>=10);
 const widths=bladeProfile.map(r=>r[1]);
 assert.ok(widths[0]<.022);
 assert.equal(Math.max(...widths),.054);
 assert.ok(widths.at(-1)>.043 && widths.at(-1)<widths.at(-2));
 assert.equal(bladeProfile.at(-1)[0],-.56);
 assert.ok(bladeProfile.every((r,i)=>i===0||r[0]<bladeProfile[i-1][0]));
});
test('cricket blade has both a flat striking face and a shaped back spine',()=>{
 const {positions,uv,indices}=cricketBlade();
 assert.ok(positions.length>=240&&indices.length>=200);
 assert.equal(uv.length*3,positions.length*2);
 assert.ok(positions.every(Number.isFinite)&&uv.every(Number.isFinite));
 assert.ok(indices.every(i=>i>=0&&i<positions.length/3));
 const zs=positions.filter((_,i)=>i%3===2);
 assert.equal(Math.max(...zs),.022);
 assert.ok(Math.min(...zs)<-.037&&Math.min(...zs)>-.052);
});
