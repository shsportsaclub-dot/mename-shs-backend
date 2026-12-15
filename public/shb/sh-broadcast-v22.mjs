const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const ease=v=>{const x=clamp(v,0,1);return x*x*(3-2*x)};
export function fanMotion(seed,distance,strength,elapsed,clock){
  const p=seed*6.2831853;
  const delay=.10+seed*.58+distance*.26;
  const reaction=ease((elapsed-delay)/.45)*ease(strength*1.6)*(seed>.89?.22:1);
  const bob=.009*Math.sin(clock*1.9+p);
  const armL=reaction*(.55+.45*Math.sin(clock*(5+seed)+p));
  const armR=reaction*(.52+.48*Math.sin(clock*(4.1+seed)+p+1.1));
  return {rise:.30*reaction,bob,armL,armR,turn:.08*Math.sin(clock*1.1+p)};
}
export function portraitFov(horizontal,aspect){
  return clamp(2*Math.atan(Math.tan(horizontal*Math.PI/360)/Math.max(.25,aspect))*180/Math.PI,25,85);
}
