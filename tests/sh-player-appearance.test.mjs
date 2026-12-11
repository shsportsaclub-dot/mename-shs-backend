import test from 'node:test';
import assert from 'node:assert/strict';
import * as a from '../public/shb/js/player-appearance.js';
const player={id:'p-17',name:'Example Player'};
const approval=(hairStyle)=>({id:'p-17',name:'Example Player',avatarLook:{verified:true,playerId:'p-17',hairStyle,reference:'https://www.bcci.tv/players/example'}});
test('profile changes apply only to the same provider identity',()=>{
 for(const hairStyle of ['short','band','bun','tied','braid'])assert.equal(a.verifiedGroom(player,approval(hairStyle)).hairStyle,hairStyle);
 assert.equal(a.verifiedGroom({...player,id:'p-18'},approval('braid')).hairStyle,'neutral');
 assert.equal(a.verifiedGroom({...player,name:'Other Player'},approval('braid')).hairStyle,'neutral');
 assert.equal(a.verifiedGroom({name:player.name},approval('braid')).hairStyle,'neutral');
 assert.equal(a.verifiedGroom(player,{...approval('braid'),avatarLook:{...approval('braid').avatarLook,verified:false}}).hairStyle,'neutral');
});
test('no evidence means no stock long braid and gear retains precedence',()=>{
 assert.ok(a.groomGeometry('neutral',{min:1.05,max:1.64}).cut>1.40);
 assert.equal(a.groomGeometry('braid',{min:1.05,max:1.64}).cut,null);
 assert.equal(a.groomGeometry('band',{min:1.05,max:1.64}).accessory,'band');
 assert.equal(a.groomGeometry('bun',{min:1.05,max:1.64}).accessory,'bun');
 assert.equal(a.groomGeometry('neutral',{min:1.71,max:1.93}).cut,null);
 assert.equal(a.groomGeometry('tied',{min:1.05,max:1.64}).accessory,'tie');
});
test('the original cricket clothes use a restrained fit allowance',()=>{
 assert.equal(a.clothEase('shirt'),.006);
 assert.equal(a.clothEase('collar'),.007);
 assert.equal(a.clothEase('trousers'),.008);
});
test('broadcast portrait never treats a name, avatar placeholder, or arbitrary URL as a verified photograph',()=>{
 assert.equal(a.providerPortrait({name:'Hannah Baker',img:'https://example.org/baker.jpg'}),'');
 assert.equal(a.providerPortrait({name:'Hannah Baker',id:'abc',img:'https://example.org/baker.jpg'}),'');
 assert.equal(a.providerPortrait({name:'Hannah Baker',id:'abc',img:'https://score.yorker99.com/avatars/hannah.png'}),'');
 assert.equal(a.providerPortrait({name:'Hannah Baker',id:'abc',img:'https://score.yorker99.com/players/abc.png'}),'https://score.yorker99.com/players/abc.png');
});
