// Upgrade the cached browser shell's legacy face-review UI without replacing its embedded assets.
// All anchors must match before using the upgraded shell (the current live baseline is PR #79).
const changes = [
  [
    "function faceAdminCard(W){let names=[];try{names=(typeof shRoster==='function'?shRoster(W)||[]:[]).map(p=>p.name)}catch(e){}if(!names.length){const q=Array.isArray(W.sq)?W.sq:[];names=q.flatMap(t=>(t.players||[]).map(p=>p.name))}names=[...new Set(names.filter(Boolean))];if(!names.length)return '';\n",
    "function faceAdminCard(W){let rows=[];try{rows=typeof shRoster==='function'?shRoster(W)||[]:[]}catch(e){}if(!rows.length){const q=Array.isArray(W.sq)?W.sq:[];rows=q.flatMap(t=>(t.players||[]))}\n const keys=new Map();for(const p of rows){const n=String(p?.name||'').trim(),id=String(p?.id||p?.playerId||'');if(!n)continue;if(!keys.has(n))keys.set(n,id);else if(keys.get(n)!==id)keys.set(n,'')}\n const names=[...keys.keys()];if(!names.length)return '';\n"
  ],
  [
    " return `<div class=\"cbp-cd\" style=\"padding:12px\"><b>3D player faces (admin)</b><div class=\"mu sm\" style=\"margin:4px 0 8px\">${names.length-miss.length} of ${names.length} players have their own face on the 3D player.${miss.length?' Faces come in by themselves from free licensed photos when you open this match in 3D. For a player still listed after that (no free photo exists), add a clear front photo: one face, eyes open, looking at the camera. Use only a photo you are allowed to use.':' All done.'}</div>${names.map(n=>{const has=FACEADM.has[n]===true,lk=FACEADM.lock[n]===true,b=FACEADM.busy[n];return `<div class=\"row\" style=\"justify-content:space-between;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid var(--bd)\"><span>${esc(n)}${lk?' <span class=\"mu sm\">🔒 locked</span>':has?' <span class=\"mu sm\">· not checked</span>':''}</span><span class=\"row\" style=\"gap:6px\">${b?'<span class=\"mu sm\">Saving…</span>':lk?`<button class=\"btn sm ghost\" data-a=\"faceCheck\" data-name=\"${esc(n)}\">View 3D</button><button class=\"btn sm ghost\" data-a=\"faceUnlock\" data-name=\"${esc(n)}\">Unlock</button>`:`<button class=\"btn sm\" data-a=\"faceScan\" data-name=\"${esc(n)}\">📷 Scan</button><button class=\"btn sm ghost\" data-a=\"faceAdd\" data-name=\"${esc(n)}\">Photo</button>${has?`<button class=\"btn sm ghost\" data-a=\"faceCheck\" data-name=\"${esc(n)}\">Check 3D</button>`:''}`}</span></div>`}).join('')}</div>`}\n",
    " return `<div class=\"cbp-cd\" style=\"padding:12px\"><b>3D player faces (admin)</b><div class=\"mu sm\" style=\"margin:4px 0 8px\">${names.length-miss.length} of ${names.length} players have their own face on the 3D player.${miss.length?' Only a reviewed face linked to the squad player ID is used on air. If one is missing, add a clear permitted photo or scan, compare in 3D, then lock.':' All done.'}</div>${names.map(n=>{const has=FACEADM.has[n]===true,lk=FACEADM.lock[n]===true,b=FACEADM.busy[n];return `<div class=\"row\" style=\"justify-content:space-between;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid var(--bd)\"><span>${esc(n)}${lk?' <span class=\"mu sm\">🔒 locked</span>':has?' <span class=\"mu sm\">· not checked</span>':''}</span><span class=\"row\" style=\"gap:6px\">${b?'<span class=\"mu sm\">Saving…</span>':lk?`<button class=\"btn sm ghost\" data-a=\"faceCheck\" data-name=\"${esc(n)}\" data-pid=\"${esc(keys.get(n)||'')}\">View 3D</button><button class=\"btn sm ghost\" data-a=\"faceUnlock\" data-name=\"${esc(n)}\">Unlock</button>`:`<button class=\"btn sm\" data-a=\"faceScan\" data-name=\"${esc(n)}\" data-pid=\"${esc(keys.get(n)||'')}\">📷 Scan</button><button class=\"btn sm ghost\" data-a=\"faceAdd\" data-name=\"${esc(n)}\" data-pid=\"${esc(keys.get(n)||'')}\">Photo</button>${has?`<button class=\"btn sm ghost\" data-a=\"faceCheck\" data-name=\"${esc(n)}\" data-pid=\"${esc(keys.get(n)||'')}\">Check 3D</button>`:''}`}</span></div>`}).join('')}</div>`}\n"
  ],
  [
    "   if(j.ok&&j.kept==='locked'){toast(n+': face is locked. Unlock it first to change it.',3500)}else if(j.ok){FACEADM.has[n]=true;A.faceCheck({name:n,img:fc.img})}else toast(j.error||'Could not save the face',3500)}\n",
    "   if(j.ok&&j.kept==='locked'){toast(n+': face is locked. Unlock it first to change it.',3500)}else if(j.ok){FACEADM.has[n]=true;A.faceCheck({name:n,img:fc.img,pid:d.pid})}else toast(j.error||'Could not save the face',3500)}\n"
  ],
  [
    "  FACEADM.has[n]=true;fsClose();A.faceCheck({name:n,img:best.img})},\n",
    "  FACEADM.has[n]=true;fsClose();A.faceCheck({name:n,img:best.img,pid:d.pid})},\n"
  ],
  [
    "  o.querySelector('#fsC').onclick=()=>{fsClose();render()};const re=o.querySelector('#fsRe');if(re)re.onclick=()=>{fsClose();A.faceScan({name:n})};\n  const ok=o.querySelector('#fsOk');if(ok)ok.onclick=async()=>{ok.disabled=true;const j=await post('/api/avatar-face/lock',{name:n,lock:true});if(j.ok){FACEADM.lock[n]=true;fsClose();toast(n+': face locked. Every match shows this face.',3500);render()}else{ok.disabled=false;toast(j.error||'Could not lock',3000)}}},\n",
    "  o.querySelector('#fsC').onclick=()=>{fsClose();render()};const re=o.querySelector('#fsRe');if(re)re.onclick=()=>{fsClose();A.faceScan({name:n,pid:d.pid})};\n  const ok=o.querySelector('#fsOk');if(ok)ok.onclick=async()=>{ok.disabled=true;const j=await post('/api/avatar-face/lock',{name:n,lock:true,playerId:d.pid||''});if(j.ok){FACEADM.lock[n]=true;fsClose();toast(n+(d.pid?': face linked and locked.':': face locked for review only; squad player ID is missing.'),3500);render()}else{ok.disabled=false;toast(j.error||'Could not lock',3000)}}},\n"
  ]
];
export function withReviewedFaceIdentity(source) {
 let page=source;
 for(const [before,after] of changes) {
  const at=page.indexOf(before);
  if(at<0||page.lastIndexOf(before)!==at)return source;
  page=page.slice(0,at)+after+page.slice(at+before.length);
 }
 return page;
}
