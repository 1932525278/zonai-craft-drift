// V7 optional lines sit alongside the timed V6 obstacles. The lateral offset
// is in the road frame, including bank on the hairpins.
export const EXTRAS=[
  ['item',182,-5.6],['item',416,-6],['bounce',505,8],['nitro',627,6],
  ['brick',906,-8],['item',1070,-7],['item',1422,6],['fan',1711,1],
  ['nitro',2180,6.8],['item',2738,-7],['brick',3359,7],['item',3664,-6],
  ['item',4289,-6],['item',4642,5],['bounce',5239,8],['nitro',5445,-7],
  ['item',5835,5],['item',5992,-7],['item',6264,6],['brick',6393,-7],
  ['fan',6591,-1],['item',6732,-5],['item',7032,6],['nitro',7400,7.55],
  ['item',8680,6],['item',9100,4],['brick',9663,7],['item',9813,-5],
  ['nitro',10474,-7.55],['bounce',10775,8],['item',10895,-5],
  // Optional shoulders, away from the walls, loop run-ups and jump lanes.
  ...[[1138,-10],[1259,9.4],[1625,9.4],[2860,-9.4],[3770,8.5],
    [4718,-9.4],[5690,10.1],[6998,-9.4],[9538,9.4],[10706,-8.5]].map(([s,x])=>['brick',s,x])
];
export const energyCrates=[
  [402,-10.4],[716,10.5],[1212,-10.6],[1532,10.4],[1764,-9.8],
  [2564,9.8],[2972,-9.8],[3414,10.5],[4220,-9.8],[4738,10.6],[5055,-10.5],
  [5810,10.4],[6660,-11],[8728,10.4],[9494,-10.6],[10858,9.8]
];
// Every row is one decision for a driver, even with multiple moving bodies.
// Coordinates are local to the road. Widths are half extents in metres.
export const SLOPES=[{s:4340,end:4620,count:20},{s:9160,end:9460,count:22}];
export const RIPPLES=[882,897,912,1044,1059,1074,1089,1104,6320,6336,6352];
export const BEAMS=[[7100,7310],[10380,10635]];
export const LANES=[[0,3.8],[-7.55,8.5],[7.55,8.5]];
// Station, full paved width. All changes are also mesh boundaries.
export const WIDTHS=[[-16,36],[12,24],[930,25.6],[1430,24],[1810,22],[2110,24],
  [2520,22],[2590,24],[2960,22],[3370,24],[3780,22],[4260,24],[5130,22],
  [5180,24],[5260,22],[5540,25.6],[5780,24],[6200,21],[6360,24],[6630,25.6],
  [6720,24],[6910,25.6],[6990,24],[7470,22],[8660,24],[8760,22],[9100,24],
  [10660,22],[11078,36]];
export const roadWidth=s=>WIDTHS.findLast(([start])=>start<=s)?.[1]??36;
export const BRIDGES=[{s:1850,x:0,w:6,axis:'pitch'},...[1924,1996,2072].flatMap((s,i)=>
  [-1,1].map(sign=>({s:s+sign*(i%2?-6:6),x:5.5*sign,w:5.25,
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
  const span=roadWidth(s)/n,half=side?3.05:span/2-.55;
  row(s,'arm',Array.from({length:n},(_,i)=>({
    x:side?(2*i-1)*4.42:span*(i-(n-1)/2),half,
    armOffset:side?(2*i-1)*half:0,
    rate:rate*.70*(i%2?-1:1),phase:(i%2?-phase:phase)+i*.29
  })),{side});
}
function wave(s,rate,phase){
  row(s,'hammer',[-7.8,0,7.8].map((x,i)=>({x,rate:rate*.74,phase:phase+.14*(i-1)})));
}
function slide(s,rate,phase){
  row(s,'slider',[{x:0,half:4.6,rate:rate*.72,phase,travel:roadWidth(s)/2-4.75}]);
}
function shears(s,phase,rate=1.20){
  // Each leaf retracts over a fixed outer sleeve, never beyond the deck.
  const travel=5.55,outer=roadWidth(s)/2-.1,half=(outer-travel)/2;
  row(s,'shear',sides.map(sign=>({x:sign*half,half,rate,phase,travel:travel*sign})));
  for(const sign of sides)FIXED.push({kind:'sleeve',s,x:sign*(outer-travel/2),half:travel/2,height:4.2});
}
function bend(s,sign,edge=.35){
  const outer=roadWidth(s)/2-.18; // sign indicates the open side.
  row(s,'wall',[{x:-sign*(outer-edge)/2,half:(outer+edge)/2,yaw:sign*.105,height:4.1}],{sign,edge});
}
function funnel(s,gap){
  const outer=Math.min(roadWidth(s),roadWidth(s+10))/2-.26;
  for(const j of sides)row(s+(j+1)*5,'funnel',[{x:j*(outer+gap)/2,half:(outer-gap)/2,
    yaw:-j*.18,height:3.25}],{sign:-j,edge:-gap});
}
function split(s,height=2.65){
  const ramp={s:s-5,start:s-22,half:3.6,height};
  RAMPS.push(ramp);
  row(s,'island',[{x:0,half:3.5,height:1.85,yaw:0}],{ramp});
}
// The switchbacks after landing have no shared straight-through lane.
funnel(24,10.6);
row(46,'divider',sides.map(sign=>({x:10.6*sign,half:.36,height:2.35,yaw:0})));
bend(278,1);bend(354,-1);split(452);
bend(678,-1);bend(756,1);split(842);
fans(974,2,1.86);fans(1174,3,2.12,.42);
fans(1312,2,2.08);fans(1392,2,-2.24,.95);
wave(1480,1.52,.14);wave(1574,1.65,2.14);wave(1668,1.73,4.5);
funnel(1792,8.4);
for(const s of [2188,3038,8704])funnel(s,9);
slide(2680,1.22,.64);shears(2800,1.3);shears(2912,3.3);
bend(3460,1);bend(3540,-1);split(3624);bend(3720,1);
for(const [i,{s}] of SLOPES.entries()){
  const pins=[[26,-9],[54,0],[80,9],[114,-7.8],[152,8.3],[190,-8.9],[226,0]];
  if(i)pins.push([268,8.7]);
  for(const [d,x] of pins)row(s+d,'pin',[{x,half:1.55,height:4.9,yaw:Math.PI/4}]);
}
slide(4788,1.16,0);slide(4900,1.3,2.65);slide(5012,1.35,1.3);shears(5100,2.8);
funnel(5212,9);fans(5610,2,-2.2);fans(5740,3,2.32,1.4);
bend(5928,1,.25);bend(6034,-1,.25);slide(6154,1.14,1.23);
funnel(6410,9.2);split(6535,2.2);
fans(6684,2,2.5,.54);wave(6772,1.79,.3);shears(6862,.7);fans(6952,3,-2.64,.5);
for(const [a,b] of BEAMS){
  fans(a+55,2,2.27,1.1,true);fans(b-42,2,-2.58,.3,true);
}
funnel(7460,10.2);
bend(9588,-1);bend(9670,1);split(9756);
// Phase delay follows a ~270 km/h green wave through the banked sprint.
export const SPRINT=[9968,10058,10148,10238],SPRINT_SPEED=75;
const sprintRate=1.28;
for(const s of SPRINT)shears(s,.3-(s-SPRINT[0])*sprintRate/SPRINT_SPEED,sprintRate);
funnel(10825,10.5);
ROWS.sort((a,b)=>a.s-b.s);

// Shared timing for physics, marker lights and prediction at arrival.
export const HAMMER_R=2.05,ROD=13.8;
export function angle(h,t){
  const a=h.rate*t+h.phase;
  // The drive dwells around the open position like a mechanical cam.
  if(h.armOffset)return .77*(1+Math.sin(a));
  return h.kind==='arm'?a+.43*Math.sin(2*a):a;
}
export function swing(h,t){
  const a=angle(h,t);
  // The outside cams withdraw as the long central swing approaches.
  const dx=h.x?Math.sign(h.x)*(.47-1.15*Math.cos(2*a)):3.95*Math.sin(a);
  return Math.asin(dx/ROD);
}
export function opening(h,t){
  const x=Math.min(1,Math.max(0,1.04+1.1*Math.sin(angle(h,t))));
  return x*x*(3-2*x);
}
export function lateral(h,t){
  if(h.kind==='hammer')return h.x+ROD*Math.sin(swing(h,t));
  if(h.kind==='slider')return h.travel*Math.sin(angle(h,t));
  if(h.kind==='shear')return h.x+h.travel*opening(h,t);
  return h.x;
}
