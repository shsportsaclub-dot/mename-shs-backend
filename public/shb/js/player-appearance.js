// Exact provider identity only. Unverified photos or a name similarity do not set a groom.
const names=v=>String(v??'').normalize('NFKC').trim().toLocaleLowerCase('en').replace(/\s+/g,' ');
const styles=new Set(['short','band','bun','tied','braid']);
const allowed=new Set(['bcci.tv','icc-cricket.com','cricket.co.za','ecb.co.uk','cricket.com.au','nzc.nz','windiescricket.com']);
function official(ref){
 try {const u=new URL(ref);return u.protocol==='https:'&&!u.username&&!u.password&&allowed.has(u.hostname.replace(/^www\./,''))&&u.pathname!=='/'?u.href:''} catch {return ''}
}
export function verifiedGroom(player,profile){
 const id=String(player?.id??'').trim(),g=profile?.avatarLook;
 const source=official(g?.reference),hairStyle=String(g?.hairStyle??'').toLowerCase();
 if(!id||String(g?.playerId)!==id||g?.verified!==true||!source||!styles.has(hairStyle)||
    (profile?.id!=null&&String(profile.id)!==id)||!names(player?.name)||names(player.name)!==names(profile?.name))return {hairStyle:'neutral'};
 return {hairStyle,bandColor:/^#[0-9a-f]{6}$/i.test(g.bandColor||'')?g.bandColor:'',source};
}
export function groomGeometry(style,{min,max}){
 const accessory=style==='band'?'band':style==='bun'?'bun':style==='tied'?'tie':null;
 const compact=style!=='braid'&&style!=='tied';
 return {cut:compact&&max-min>.28?max-(style==='short'||style==='band'?.157:.183):null,accessory};
}
export function clothEase(piece){return {shirt:.006,collar:.007,trousers:.008}[piece]??0}
export function providerPortrait(player){
 const id=String(player?.id??'').trim(),raw=String(player?.img||player?.playerImg||'').trim();
 if(!/^[\w:-]{2,80}$/.test(id)||!raw||/icon512|placeholder|default|no[-_]?image|\/avatars?\/|silhouette|\.svg(?:[?#]|$)/i.test(raw))return '';
 try {
  const u=new URL(raw);
  const host=u.hostname.toLowerCase();
  const safe=['yorker99.com','cricapi.com','cricketdata.org','cricbuzz.com','espncricinfo.com','hscicdn.com'];
  return u.protocol==='https:'&&!u.username&&!u.password&&safe.some(x=>host===x||host.endsWith('.'+x))?u.href:'';
 } catch {return ''}
}
