const safeLabel=v=>{
 const s=typeof v==='string'?v.trim():'';
 if(!s||s.length>72||/^[\d\s.]+$/.test(s)||/^(?:unknown|n\/a|none|unspecified|-)$/i.test(s)||!(/^[\p{L}\p{M}\p{N} ._'’\-]+$/u.test(s)))return '';
 return s.replace(/_+/g,' ');
};
const actor=(...values)=>values.map(v=>safeLabel(typeof v==='object'&&v?v.name:v)).find(Boolean)||'';
export function deliveryEvidence(ball,{fielderAlreadyUsed=false}={}){
 if(!ball)return [];
 const shot=safeLabel(ball.shotType)||safeLabel(ball.shot)||safeLabel(ball.stroke);
 const field=safeLabel(ball.fieldPosition)||safeLabel(ball.fieldingPosition);
 const fielded=actor(ball.fieldedBy);
 const fielder=fielderAlreadyUsed?'':actor(ball.fielder,ball.caughtBy,ball.runOutBy);
 const thrown=actor(ball.thrownBy,ball.thrower);
 const type=safeLabel(ball.throwType);
 return [
  shot&&'Shot: '+shot,
  field&&'Field position: '+field,
  fielded?'Fielded by '+fielded:fielder?'Fielder: '+fielder:'',
  (thrown||type)&&'Throw: '+[thrown,type].filter(Boolean).join(' · ')
 ].filter(Boolean);
}
export function placeholderSvg(initials){
 const xml=Array.from(String(initials??'SH')).slice(0,2).join('').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#20374b"/><circle cx="32" cy="22" r="10" fill="#8bb6cb"/><path d="M13 48a19 16 0 0 1 38 0" fill="#60869e"/><rect x="16" y="44" width="32" height="15" rx="7" fill="#14283a"/><text x="32" y="55" text-anchor="middle" fill="#e8f8ff" font-family="system-ui" font-size="10" font-weight="700">'+xml+'</text></svg>';
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
