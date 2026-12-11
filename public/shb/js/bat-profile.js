// Original SH willow blade in the existing grip/collision coordinate system.
// [height, half width, back edge depth, spine depth]; XY outline follows a rounded toe and curved shoulders.
export const BAT_GRIP_COLOR = '#f6f5ef';
export const bladeProfile=[
 [.012,.0155,-.007,.004],[-.018,.018,-.010,.010],[-.035,.028,-.011,.017],
 [-.050,.043,-.013,.019],[-.064,.0506,-.014,.020],[-.084,.0536,-.015,.023],
 [-.135,.054,-.016,.025],[-.215,.054,-.016,.029],[-.315,.0538,-.016,.029],
 [-.405,.0534,-.014,.023],[-.485,.0527,-.011,.016],[-.530,.0514,-.009,.010],
 [-.548,.0508,-.006,.007],[-.556,.0491,-.003,.004],[-.560,.044,.000,.001]
];
export function cricketBlade(){
 const positions=[],uv=[],indices=[],cols=9,rows=bladeProfile.length,count=rows*cols;
 for(const face of [true,false]) for(const [y,w,edge,spine] of bladeProfile){
  for(let c=0;c<cols;c++){
   const u=2*c/(cols-1)-1,x=w*u;
   const z=face?.022-.0035*Math.abs(u)**6:edge-spine*(1-Math.abs(u)**1.7);
   positions.push(x,y,z);uv.push(.5+x/.112,(y+.560)/.572);
  }
 }
 const tri=(a,b,c)=>indices.push(a,b,c);
 for(let r=0;r<rows-1;r++)for(let c=0;c<cols-1;c++){
  const a=r*cols+c,b=a+1,k=a+cols,d=k+1;
  tri(a,k,b);tri(b,k,d);tri(a+count,b+count,k+count);tri(b+count,d+count,k+count);
 }
 for(let r=0;r<rows-1;r++){
  const a=r*cols,b=a+cols,L=cols-1;
  tri(a,a+count,b);tri(b,a+count,b+count);
  tri(a+L,b+L,a+count+L);tri(b+L,b+count+L,a+count+L);
 }
 for(let c=0;c<cols-1;c++){
  tri(c,c+1,c+count);tri(c+1,c+count+1,c+count);
  const b=(rows-1)*cols+c;
  tri(b,b+count,b+1);tri(b+1,b+count,b+count+1);
 }
 return {positions,uv,indices};
}
