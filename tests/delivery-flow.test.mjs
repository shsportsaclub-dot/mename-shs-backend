import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createSportmonks } from '../sportmonks.mjs';
const file=process.env.SH_APP_FILE||'app-index.html';
const html=fs.readFileSync(file,'utf8');
// Load the actual refresh and redraw functions without the independent DOM animation module.
const flowStart=html.indexOf('/* WORLD DETAIL FLOW:');
const flowEnd=html.indexOf('/* END WORLD DETAIL FLOW */',flowStart);
const animationStart=html.indexOf('/* ---------------- BALL EVENT ANIMATIONS',flowStart);
const signatureStart=html.indexOf('function shWorldSig(W)');
const signatureEnd=html.indexOf('function shScoreStatusHTML(W)',signatureStart);
assert.ok(flowStart>=0&&flowEnd>flowStart&&signatureStart>=0&&signatureEnd>signatureStart,'production flow/render sections must exist');
// a do-nothing page for code that touches the DOM (the flow now also draws small live effects)
const stub=(own={})=>new Proxy(function(){},{get:(t,k)=>k in own?own[k]:k===Symbol.toPrimitive?()=>'':k==='then'?undefined:stub(),apply:()=>stub(),set:(t,k,v)=>(own[k]=v,true)});
const fakeDoc=()=>stub({hidden:false});
const flowSource=html.slice(flowStart,animationStart>=flowStart&&animationStart<flowEnd?animationStart:flowEnd)+'\n'+html.slice(signatureStart,signatureEnd);

test('all inline scripts compile, and flow helpers are inside the script',()=>{
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))new vm.Script(m[1]);
 assert.ok(html.indexOf('/* WORLD DETAIL FLOW:')>html.indexOf('<script'));
 assert.ok(!html.includes("if(W.bbErr||W.mi?.bbbEnabled===false)return"));
 assert.ok(html.includes("comm(shAvailableBalls(W).length?{...W,bbErr:''}:W)"));
});
test('Sportmonks keeps explicit innings so a two-innings chart can separate deliveries',async()=>{
 const raw=[{inning:1,ball:0.1,team_id:10,score:{runs:4}},{scoreboard:'S2',ball:0.1,team_id:20,score:{runs:1,is_wicket:true}},{ball:0.2,score:{runs:0}}];
 const sm=createSportmonks({token:'test',fetchImpl:async()=>({ok:true,json:async()=>({data:{balls:raw}})})});
 const rows=await sm.bbb(1);assert.equal(rows[0].inning,1);assert.equal(rows[1].inning,2);assert.equal(rows[1].wicket,true);assert.equal(rows[1].runs,1);assert.equal(rows[0].team_id,10);assert.equal(rows[2].inning,undefined);
});
test('refresh retains good delivery data on transient error and stops after leaving the match',async()=>{
 const W={m:{id:'fixture',started:true,ended:false},bb:{bbb:[{inning:1,over:0,ball:1,runs:4}]}};let calls=0,renders=0,observed=0;
 const context={shObserveScoreCommentary(snapshot){assert.equal(snapshot,W);observed++},UI:{view:'wmatch',wm:W},document:fakeDoc(),A:{wOpen(){},wmTab(){}},XV:{wmatch(){}},cbpGraphs(){},setInterval(){},render(){renders++},wLoad:async ep=>{calls++;return ep==='match_bbb'?{ok:false,error:'Temporary failure'}:{ok:true,data:ep==='match_scorecard'?{score:[]}:{matchStarted:true,matchEnded:false}}},Date};
 vm.createContext(context);vm.runInContext(flowSource,context);await context.shRefreshWorldDetails(W,true);assert.equal(calls,3);assert.equal(W.bb.bbb[0].runs,4);assert.equal(W.detailBusy,false);assert.equal(W.bbBusy,0);assert.ok(renders>=1);assert.ok(observed>=1);
 context.UI.view='home';await context.shRefreshWorldDetails(W,true);assert.equal(calls,3);
});

test('a hanging delivery request cannot block a newer score; stale info cannot roll it back',async()=>{
 const W={m:{id:'pending',started:true,ended:false,score:[{inning:'India Inning 1',r:20,w:0,o:2}]},bb:[]};let release;
 const context={UI:{view:'wmatch',wm:W},document:fakeDoc(),A:{wOpen(){},wmTab(){}},XV:{wmatch(){}},cbpGraphs(){},cbpOv:o=>{const [a,b]=String(o).split('.');return +a*6+(+b||0)},setInterval(){},render(){},shObserveScoreCommentary(){},Date,wLoad:ep=>ep==='match_bbb'?new Promise(r=>release=r):Promise.resolve({ok:true,data:{matchStarted:true,score:[{inning:'India Inning 1',r:ep==='match_scorecard'?26:20,w:0,o:ep==='match_scorecard'?3:2}]}})};
 vm.createContext(context);vm.runInContext(flowSource,context);const pending=context.shRefreshWorldDetails(W,true);await new Promise(r=>setImmediate(r));assert.equal(W.m.score[0].r,26);assert.equal(W.detailBusy,true);release({ok:false,error:'timeout'});await pending;assert.equal(W.detailBusy,false);
});
