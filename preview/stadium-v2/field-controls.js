const screen=document.querySelector('iframe');
const select=document.querySelector('#rehearsal-field');
select.addEventListener('change',()=>{
 const api=screen.contentWindow.CRK;
 if(!api?.rehearsalFieldSet?.(select.value)){select.value=api?.rehearsalFieldState?.().key||'';return}
});
setInterval(()=>{
 const api=screen.contentWindow.CRK;
 const s=api?.rehearsalFieldState?.();
 select.disabled=!s?.canSet;
 if(s)select.value=s.key||'';
 let settled=!s?.moving;
 for(const button of document.querySelectorAll('[data-ball]')){
  if(!settled)button.setAttribute('aria-describedby','field-setup-note');
  else button.removeAttribute('aria-describedby');
 }
 document.getElementById('field-setup-note').textContent=s?.moving?'Fielders are walking to their new positions.':'Rehearsal positions only, not live match data.';
},150);
