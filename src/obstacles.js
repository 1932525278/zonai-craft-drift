// Every row is one decision for a driver, even with multiple moving bodies.
// Coordinates are local to the road. Widths are half extents in metres.
export const SLOPES=[{s:4340,end:4620,count:22},{s:9160,end:9460,count:24}];
export const RIPPLES=[882,897,912,1044,1059,1074,1089,1104,6320,6336,6352];
export const BEAMS=[[7100,7310],[10380,10635]];
export const BRIDGES=[{s:1850,x:0,w:20,axis:'pitch'},...[1924,1996,2072].flatMap((s,i)=>
  [-1,1].map(sign=>({s:s+sign*(i%2?-6:6),x:10*sign,w:i===1?9.9:9,
    axis:i===1?'pitch':'roll'})))];
export const ROWS=[],FIXED=[],HAZARDS=[],RAMPS=[];
function row(s,kind,parts,details={}){
  ROWS.push({s,kind,parts,...details});
  for(const p of parts){
    Object.assign(p,{s,kind});
    (p.rate?HAZARDS:FIXED).push(p);
  }
}
const sides=[-1,1];
function fans(s,n,rate,phase=0,side=false){
  const span=40/n;
  row(s,'arm',Array.from({length:n},(_,i)=>({
    x:side?(2*i-1)*12:span*(i+.5)-20,half:side?7.6:span/2+.32,
    rate:rate*(i%2?-1:1),phase:(i%2?-phase:phase)+i*.29
  })),{side});
}
function wave(s,rate,phase){
  row(s,'hammer',[-13,0,13].map((x,i)=>({x,rate,phase:phase+1.22*i})));
}
function slide(s,rate,phase){
  row(s,'slider',[{x:0,half:9.5,rate,phase,travel:11}]);
}
function shears(s,phase,rate=1.74){
  row(s,'shear',sides.map(sign=>({x:sign*10.2,half:10.2,rate,phase,travel:5.65*sign})));
}
function bend(s,sign,edge=4){
  // sign indicates the OPEN side. Extend past the outer stripe.
  row(s,'wall',[{x:-sign*(23-edge)/2,half:(23+edge)/2,yaw:sign*.105,height:4.1}],{sign,edge});
}
function funnel(s,gap,outer=23){
  for(const j of sides)row(s+(j+1)*5,'funnel',[{x:j*(outer+gap)/2,half:(outer-gap)/2,
    yaw:-j*.18,height:3.25}],{sign:-j,edge:-gap});
}
function split(s,height=2.65){
  const ramp={s:s-5,start:s-22,half:4.55,height};
  RAMPS.push(ramp);
  row(s,'island',[{x:0,half:5.1,height:1.85,yaw:0}],{ramp});
}
// The switchbacks after landing have no shared straight-through lane.
funnel(24,20.8);
row(46,'divider',sides.map(sign=>({x:9.35*sign,half:.36,height:2.35,yaw:0})));
bend(278,1);bend(354,-1);split(452);
bend(678,-1);bend(756,1);split(842);
fans(974,2,1.86);fans(1174,3,2.12,.42);
fans(1312,2,2.08);fans(1392,2,-2.24,.95);
wave(1480,1.52,.14);wave(1574,1.65,2.14);wave(1668,1.73,4.5);
funnel(1792,13);
for(const s of [2188,3038,8704])funnel(s,8.4);
slide(2680,1.22,.64);shears(2800,1.3);shears(2912,3.3);
bend(3460,1);bend(3540,-1);split(3624);bend(3720,1);
for(const [i,{s}] of SLOPES.entries()){
  const pins=[[26,-17],[54,0],[80,17],[114,-10],[141,10],[170,-17],[204,0],[235,17]];
  if(i)pins.push([256,-12],[278,5]);
  for(const [d,x] of pins)row(s+d,'pin',[{x,half:2.04,height:4.9,yaw:Math.PI/4}]);
}
slide(4788,1.16,0);slide(4900,1.3,2.65);slide(5012,1.35,1.3);shears(5100,2.8);
funnel(5212,10);fans(5610,2,-2.2);fans(5740,3,2.32,1.4);
bend(5928,1,2);bend(6034,-1,2);slide(6154,1.14,1.23);
funnel(6410,11);split(6535,2.2);
fans(6684,2,2.5,.54);wave(6772,1.79,.3);shears(6862,.7);fans(6952,3,-2.64,.5);
for(const [a,b] of BEAMS){
  fans(a+55,2,2.27,1.1,true);fans(b-42,2,-2.58,.3,true);
}
funnel(7460,9);
bend(9588,-1,5);bend(9670,1,5);split(9756);
// Phase delay follows a ~270 km/h green wave across the straight.
export const SPRINT=[9968,10058,10148,10238];
for(const s of SPRINT)shears(s,.3-(s-SPRINT[0])*1.82/75,1.82);
funnel(10825,15.5);
ROWS.sort((a,b)=>a.s-b.s);

// Shared timing for physics, marker lights and prediction at arrival.
export const HAMMER_R=3.45,ROD=18.2;
export function angle(h,t){
  const a=h.rate*t+h.phase;
  // The drive dwells around the open position like a mechanical cam.
  return h.kind==='arm'?a+.37*Math.sin(2*a):a;
}
export const swing=(h,t)=>.49*Math.sin(angle(h,t));
export function opening(h,t){
  const x=Math.min(1,Math.max(0,.83+1.1*Math.sin(angle(h,t))));
  return x*x*(3-2*x);
}
export function lateral(h,t){
  if(h.kind==='hammer')return h.x+ROD*Math.sin(swing(h,t));
  if(h.kind==='slider')return h.travel*Math.sin(angle(h,t));
  if(h.kind==='shear')return h.x+h.travel*opening(h,t);
  return h.x;
}
