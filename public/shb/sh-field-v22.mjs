// Coordinates are relative to wicket-square centre and scaled to ring/rope.
const formations={
 powerplay:[['Slip',.06,.79,'c'],['Point',.71,.34],['Cover',.65,-.24],['Mid-off',.32,-.71],['Mid-on',-.32,-.71],['Midwicket',-.72,-.1],['Square leg',-.84,.29],['Deep third',.48,1.4],['Fine leg',-.48,1.38]],
 attack:[['First slip',.064,.79,'c'],['Second slip',.1,.77,'c'],['Gully',.18,.68,'c'],['Point',.73,.26],['Cover',.58,-.28],['Mid-on',-.3,-.71],['Deep third',.49,1.42],['Long-off',.49,-1.4],['Deep square',-1.4,.25]],
 spin:[['Slip',.06,.46,'c'],['Silly point',.095,.37,'c'],['Short leg',-.09,.36,'c'],['Cover',.64,-.21],['Midwicket',-.72,-.15],['Long-off',.45,-1.42],['Long-on',-.45,-1.42],['Deep square',-1.4,.28],['Deep cover',1.45,-.35]],
 death:[['Short third',.48,.7],['Point',.77,.24],['Cover',.57,-.28],['Midwicket',-.66,-.19],['Deep point',1.7,.35],['Long-off',.65,-1.85],['Long-on',-.65,-1.85],['Deep midwicket',-1.75,-.65],['Deep fine leg',-.63,1.83]]
};
export const fieldKeys=Object.freeze(Object.keys(formations));
export function fieldLayout(key,cx,cz,ring,rope){
 if(!Object.hasOwn(formations,key))return null;
 return formations[key].map(([name,x,z,kind])=>{
  const d=Math.hypot(x,z),s=Math.min(ring,(rope-6)/d);
  return {name,x:cx+x*s,z:cz+z*s,kind};
 });
}
