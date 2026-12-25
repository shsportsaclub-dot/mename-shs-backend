const roles = new Set(['bat', 'ns', 'bowl']);
export const playerKey = value => {
  const id = String(value ?? '').trim();
  return /^(?:(?:yk|sm)[a-z0-9_-]{3,64}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(id) ? id : '';
};
const version = face => face && face.locked && Number.isFinite(face.t) && Number.isFinite(face.lockedAt)
  ? face.t + ':' + face.lockedAt : '';
export function lookupFace(db, id) {
  const key = playerKey(id);
  const ref = key && Object.hasOwn(db.faceByPlayerId || {}, key) && db.faceByPlayerId[key];
  if (!ref || !Object.hasOwn(db.faceTex || {}, ref.record)) return null;
  const row = db.faceTex[ref.record];
  return version(row) && version(row) === ref.version ? row : null;
}
export function lockFace(db, id, record) {
  id = playerKey(id);
  const row = Object.hasOwn(db.faceTex || {}, record) && db.faceTex[record];
  if (!id || !version(row)) return false;
  db.faceByPlayerId ||= {};
  if (Object.entries(db.faceByPlayerId).some(([k,v]) => k !== id && v.record === record)) return false;
  db.faceByPlayerId[id] = {record,version:version(row)};
  return true;
}
export function createRoles(publish, enrich) {
  const live = new Map(), loaded = new Map();
  function set(who, player) {
    if (!roles.has(who)) return Promise.resolve();
    const p={id:playerKey(player?.id),name:String(player?.name || '').trim().slice(0,80)};
    const key=p.id || ':'+p.name;
    const previous=live.get(who);
    if(previous?.key===key) return previous.pending;
    const token={key,p}; live.set(who,token);
    publish(who,p);
    if (!p.name) return (token.pending=Promise.resolve());
    let details=loaded.get(key);
    if(!details) {
      details=Promise.resolve().then(()=>enrich({...player,...p},who)).catch(()=>null);
      if(loaded.size>120) loaded.delete(loaded.keys().next().value);
      loaded.set(key,details);
    }
    token.pending=details.then(v=>{
      if(v&&live.get(who)===token) publish(who,{...p,skin:v.skin,hair:v.hair,meta:v.meta});
    });
    return token.pending;
  }
  return {set,reset(){live.clear();loaded.clear()},replay(){for(const [who,t] of [...live]){live.delete(who);set(who,t.p)}}};
}
