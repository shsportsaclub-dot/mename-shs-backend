// Original broadcast blocking: stay at the bowler's end through release and contact.
// The game director still owns post-contact tracking, run cameras, wickets and replays.
export function holdDeliveryCamera({embedded,mode,phase,idle=0,replay}){
  return embedded&&mode==='auto'&&!replay&&
    (phase==='runup'||phase==='delivery'||(phase==='idle'&&idle<=4.5));
}
export function deliveryCamera(aspect,bowlerZ){
  const ratio=Math.max(.40,Number.isFinite(aspect)?aspect:16/9);
  const v=Math.max(0,Math.min(1,((Number.isFinite(bowlerZ)?bowlerZ:-31.5)+31.5)/12.5));
  const fov=34-20*v*v*(3-2*v);
  const minPortrait=2*Math.atan(Math.tan(5*Math.PI/180)/ratio)*180/Math.PI;
  return {position:[1.10,5.05,-44.4],target:[-.11,.87,-8.2],fov:Math.max(minPortrait,fov)};
}
