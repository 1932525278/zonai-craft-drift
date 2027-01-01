import {BEAMS,BRIDGES,RIPPLES,RAMPS,LANES,roadWidth,WIDTHS,EXTRAS as obstacles} from './obstacles.js';
export * from './obstacles.js';
// s is the centreline station in metres. Geometry, gates, AI and Rapier use
// the same moving frame. Never infer race progress from a single world axis.
import {Vector3 as V, MathUtils} from '../vendor/three.module.min.js';
const {sin,cos,PI}=Math,{clamp}=MathUtils,TAU=2*PI;
const smooth=t=>.5-.5*cos(PI*clamp(t,0,1));
export const CHECKS=[0,392,806,1240,1750,2150,2580,3000,3390,3800,4280,4690,5140,5520,
  5840,6240,6610,7020,7420,7780,8210,8660,9110,9510,9870,10300,10720,11200];
export const LENGTH=CHECKS.at(-1),TOTAL=CHECKS.length-1,CHUNK=500;
// One supply per leg. Stay off launch strips, gaps and moving obstacles.
export const EXTRAS=[...obstacles,...[
  212,472,1002,1440,1880,2170,2740,3020,3580,3840,4300,4840,5258,5675,
  5980,6450,6810,7350,7578,7800,8232,8720,9120,9720,10010,10362,10862
].map(s=>['cell',s,0])];
export const ZONES=['云海起航','双壁飞檐','彩虹天堑','云端秋名山','摩天双环','巅峰决战'];
export const zone=s=>[1800,3800,5800,7800,9800,Infinity].findIndex(end=>s<end);
export const STAGES=['云海断崖','飞跃折线','波浪搓板','风锤长桥','双轴断桥','东风飞檐','剪刀谷地',
  '反向贴墙弯','星门迷宫','巨环一号','弹珠狂坡','推墙走廊','滑翔天堑','云顶风车','云端五连发卡',
  '空中回旋','地狱连阵','三线金桥','连跳双峰','巨环二号','摩天巨环','极限飞檐','弹珠炼狱',
  '赤霞迷宫','超音速闸弯','黄金独木桥','冠军大飞跃','冠军领奖台'];
export const LOOPS=[[3950,34,1],[7890,36,-1],[8310,40,1]].map(([s,r,sign])=>
  ({s,r,offset:sign*62,end:s+TAU*r,cp:CHECKS.findLastIndex(x=>x<s)}));
export const WALLS=[[2280,2500,1],[3110,3330,-1],[8800,9020,1]].map(([s,end,sign])=>({s,end,sign}));
export const {s:LOOP,end:LOOP_END,r:RADIUS}=LOOPS[0],{s:WALL,end:WALL_END}=WALLS[0];
// Take-off, landing, terminal grade, pad speed.
export const JUMPS=[[74,119,.282,49],[555,602,.305,51],[5315,5390,.34,62],
  [7510,7546,.23,46],[7656,7698,.27,52],[10985,11078,.32,69]];
export const AIR_RING=5350;
export const COINS=[AIR_RING,...BEAMS.flatMap(([a,b])=>Array.from({length:Math.floor((b-a)/10)},(_,i)=>a+6+i*10))];
export const coinHeight=s=>s===AIR_RING?8.5:1.7;
export const BARRIERS=[[-14,12,17.73],[12,58,11.73],[119,153,11.73],[11078,11280,17.73]];
export const PADS=[[28,44,40],[870,880,44],[1030,1040,44],[1740,1749,39],[2620,2640,47],
  [4310,4330,47],[4470,4484,45],[5750,5765,35],[5880,5889,29],[6038,6047,29],[6190,6199,29],[6344,6353,29],[6484,6493,29],[7065,7080,42],
  [9130,9150,50],[9300,9316,48],[9900,9920,72],[9950,9960,76],[10040,10050,78],[10130,10140,78],[10220,10230,76],
  ...RAMPS.map(({start})=>[start-9,start-1,47,6.8]),
  ...BEAMS.flatMap(([a,b])=>[[a+12,a+26,55,3.8],[b-85,b-71,55,3.8]]),
  ...JUMPS.flatMap(([s,,,speed],i)=>[...(i?[[s-72,s-58,speed-8]]:[]),[s-23,s-15,speed]]),
  ...WALLS.flatMap(({s})=>[[s-68,s-55,47],[s-39,s-25,58],[s-18,s-5,70]]),
  ...LOOPS.flatMap(({s,r})=>[[s-80,s-65,55],[s-51,s-37,68],[s-22,s-7,76],
    [s+r*.28,s+r*.53,74],[s+r*.97,s+r*1.12,78]])].sort((a,b)=>a[0]-b[0]);

// Signed deflections in degrees. Each constant-radius arc has raised-cosine
// curvature ramps at both ends. No instantaneous change of tangent or roll.
const DEG=PI/180;
export const HAIRPINS=[
  [5800,5948,115],[5948,6102,-124],[6102,6258,131],[6258,6410,-122],[6410,6568,117]
];
export const TURNS=[
  [174,283,-42],[283,422,66],[468,529,-14],[625,722,31],[722,827,-42],
  [863,1002,38],[1002,1124,-32],[1124,1250,29],[1250,1430,-6,46,1.8],
  [1430,1608,-55],[1608,1808,69],[2100,2150,-8],
  [2280,2500,90,78,83],[2560,3010,-140,65,13],[3110,3330,-90,78,83],
  [3375,3505,54],[3505,3620,-40],[3640,3798,61],
  [4180,4365,-37],[4365,4495,41],[4495,4655,-48],[4655,4810,62],
  [4810,4980,-66],[4980,5150,67],[5150,5285,-31],
  [5390,5595,54,66],[5595,5800,-79],
  ...HAIRPINS,[6568,6730,-52],[6730,6880,54],[6880,7086,-85],
  [7314,7484,52],[7560,7634,-12],[7710,7780,11],
  [8130,8210,-13],[8575,8660,14],[8800,9020,90,78,83],
  [9080,9230,-59],[9230,9375,48],[9375,9522,-52],
  [9522,9650,54],[9650,9770,-44],[9770,9870,22],
  [9870,10360,-66,66,11],[10640,10926,50,46,9]
];
let accumulated=0;
const turns=TURNS.map(([s,end,deg,ease=Math.min(32,(end-s)*.26),tilt])=>{
  const k=deg*DEG/(end-s-ease);
  const arc={s,end,ease,k,initial:accumulated,tilt:Math.sign(k)*(tilt??clamp(Math.abs(k)*1250,6,14))*DEG};
  accumulated+=deg*DEG;
  return arc;
});
const lookup=Array.from({length:LENGTH+1},(_,s)=>turns.find(t=>s<t.end));
const curve=s=>lookup[clamp(Math.floor(s),0,LENGTH)];
function easedLength(d,ease){
  return (d-ease/PI*sin(PI*d/ease))*.5;
}
export function headingAt(s){
  const t=curve(s);
  if(!t)return accumulated;
  const {initial,ease,k}=t,x=s-t.s,y=t.end-s;
  if(x<=0)return initial;
  return initial+k*(x<ease?easedLength(x,ease):y<ease?x+y-ease-easedLength(y,ease):x-ease/2);
}
const horizontal=h=>new V(sin(h),0,-cos(h));
const points=[new V()],tangents=[horizontal(0)];
for(let j=0;j<LENGTH+100;j++){
  const end=horizontal(headingAt(j+1));
  points.push(points[j].clone().addScaledVector(tangents[j],1/6)
    .addScaledVector(horizontal(headingAt(j+.5)),2/3).addScaledVector(end,1/6));
  tangents.push(end);
}
// Enter and leave every helix in the local course frame, carrying the net
// displacement into the rest of the map. The exit is a full 62 m off axis.
for(const l of LOOPS){
  const h=headingAt(l.s);
  l.along=horizontal(h);
  l.side=new V(cos(h),0,sin(h));
  l.shift=l.side.clone().multiplyScalar(l.offset).addScaledVector(l.along,-TAU*l.r);
}
function height(s){
  if(s<12)return 91;
  if(s<58)return 91-14*smooth((s-12)/46);
  if(s<=74)return 77+.0088*(s-58)**2;
  if(s<119)return MathUtils.lerp(77+.0088*256,73.85,(s-74)/45);
  if(s<149)return 71+.095*(149-s);
  for(const [start,end,grade] of JUMPS){
    if(s>=start-22&&s<end){
      const base=height(start-23);
      if(s<start)return base+grade/44*(s-start+22)**2;
      return MathUtils.lerp(base+grade*11,height(end),(s-start)/(end-start));
    }
  }
  const rise=(a,b,h)=>h*smooth((s-a)/(b-a));
  let bump=0;
  for(const k of RIPPLES)if(Math.abs(s-k)<3)bump=.19*(1+cos((s-k)*PI/3));
  return 71+bump+rise(156,304,17)-rise(322,432,7)-rise(602,755,12)
    +rise(855,942,8)-rise(942,1030,8)+rise(1030,1120,14)-rise(1120,1230,11)
    +rise(1420,1660,17)-rise(1680,1780,7)-rise(2610,2965,44)+rise(3400,3740,36)
    +rise(4340,4620,51)-rise(4710,5080,31)-rise(5390,5560,16)
    +rise(5800,5950,20)+rise(5950,6102,16)+rise(6102,6258,22)
    -rise(6258,6410,16)-rise(6410,6568,22)-rise(6700,7010,26)
    +rise(7320,7460,14)-rise(7546,7605,5)
    +rise(9160,9460,60)-rise(9560,9840,46)-rise(9910,10290,23)-rise(11078,11166,12);
}
export function widthAt(s){
  if(LOOPS.some(t=>s>=t.s&&s<=t.end))return 22;
  if(WALLS.some(t=>s>=t.s&&s<=t.end))return 26;
  return roadWidth(s);
}
export function section(s){
  const heading=headingAt(s),i=clamp(Math.floor(s),0,points.length-2),d=s-i;
  // Hermite interpolation preserves the tangent even across metre boundaries.
  const c=points[i].clone().lerp(points[i+1],d*d*(3-2*d))
    .addScaledVector(tangents[i],d*(1-d)**2).addScaledVector(tangents[i+1],d*d*(d-1));
  c.y=height(s);
  const r=new V(cos(heading),0,sin(heading)),u=new V(0,1,0),f=horizontal(heading);
  const turn=curve(s);
  let bank=turn?turn.tilt*smooth(Math.min(s-turn.s,turn.end-s)/turn.ease):0,bowl=0;
  for(const w of WALLS)if(s>=w.s&&s<=w.end)bowl=.014*smooth(Math.min(s-w.s,w.end-s)/30);
  for(const l of LOOPS){
    if(s<l.s)break;
    if(s>=l.end){c.add(l.shift);continue;}
    const a=(s-l.s)/l.r,b=l.offset/(4*l.r)*sin(a*.5);
    c.addScaledVector(l.side,l.offset*smooth(a/TAU)).addScaledVector(l.along,l.r*(sin(a)-a));
    c.y+=l.r*(1-cos(a));
    u.multiplyScalar(cos(a)).addScaledVector(l.along,-sin(a));
    f.multiplyScalar(cos(a)).addScaledVector(new V(0,1,0),sin(a)).addScaledVector(l.side,b).normalize();
    r.crossVectors(f,u).normalize();
    bank=.17*sin(a)*Math.sign(l.offset);
    bowl=.013*smooth(Math.min(s-l.s,l.end-s)/28);
  }
  if(bank){
    const horizontal=r.clone();
    r.multiplyScalar(cos(bank)).addScaledVector(u,-sin(bank));
    u.multiplyScalar(cos(bank)).addScaledVector(horizontal,sin(bank));
  }
  return {s,c,r,u,f,heading,bank,bowl};
}
export function spawn(cp=0){
  const frame=section(CHECKS[cp]);
  return {pos:frame.c,angle:-frame.heading,bank:frame.bank};
}
export function at(row,lateral=0,above=0){
  return row.c.clone().addScaledVector(row.r,lateral).addScaledVector(row.u,above+row.bowl*lateral*lateral);
}
// Local, continuous projection keeps adjacent sides of a helix distinct.
// The nearest 2 m chord is refined by projecting onto that segment.
const line=Array.from({length:LENGTH/2+1},(_,i)=>section(2*i).c);
export function progress(p,previous=0){
  const k=Math.round(previous/2);
  let best=Infinity,result=previous;
  for(let i=Math.max(0,k-4);i<=Math.min(k+4,line.length-2);i++){
    const a=line[i],b=line[i+1],x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
    const u=p.x-a.x,v=p.y-a.y,w=p.z-a.z,t=clamp((x*u+y*v+z*w)/(x*x+y*y+z*z),0,1);
    const d=(u-t*x)**2+(v-t*y)**2+(w-t*z)**2;
    if(d<best){best=d;result=2*(i+t);}
  }
  return result;
}
export const strips=[];
function strip(a,b,width,step=2,x=0,kind='road'){
  const rows=[],n=Math.ceil((b-a)/step);
  for(let i=0;i<=n;i++){
    const row=section(a+(b-a)*i/n);
    row.left=at(row,x-width/2);row.right=at(row,x+width/2);
    rows.push(row);
  }
  strips.push({rows,kind,width,x,a,b});
}
const cuts=new Set([...WIDTHS.map(w=>w[0]),58,149,806,1240,1750,2150,5800,6568,9800,LENGTH+80]);
for(let s=CHUNK;s<LENGTH;s+=CHUNK)cuts.add(s);
for(const [a,b] of JUMPS){cuts.add(a-22);cuts.add(a);cuts.add(b);}
for(const k of RIPPLES){cuts.add(k-3);cuts.add(k+3);}
// The thickness of a tilted deck needs clearance from the fixed trimesh.
for(const {s} of BRIDGES){cuts.add(s-18.35);cuts.add(s+18.35);}
for(const [a,b] of BEAMS){cuts.add(a);cuts.add(b);}
for(const {s,end} of [...WALLS,...LOOPS]){cuts.add(s);cuts.add(end);}
const bounds=[...cuts].sort((a,b)=>a-b);
for(let i=1;i<bounds.length;i++){
  const a=bounds[i-1],b=bounds[i],m=(a+b)/2;
  if(JUMPS.some(([s,end])=>m>s&&m<end))continue;
  const broken=BRIDGES.filter(({s})=>Math.abs(m-s)<18.35);
  if(broken.length){
    if(broken.length===1&&broken[0].x)strip(a,b,11,2,-broken[0].x,'approach');
  }else if(BEAMS.some(([s,end])=>m>s&&m<end)){
    for(const [x,w] of LANES)strip(a,b,w,2,x,x?'side':'gold');
  }else if(WALLS.some(({s,end})=>m>s&&m<end))strip(a,b,26,.8,0,'wall');
  else if(LOOPS.some(({s,end})=>m>s&&m<end))strip(a,b,22,.55,0,'loop');
  else if(m>11078)strip(a,b,36,1,0,'finish');
  else if(m<12)strip(a,b,36,2,0,'grid');
  else{
    const ramp=m<149||JUMPS.some(([s])=>m>s-22&&m<s)||RIPPLES.some(k=>Math.abs(k-m)<3);
    const w=widthAt(m);
    strip(a,b,w,ramp ? .5 : 1.5,0,w>24?'machine':'road');
  }
}
export const surfaces=strips.map(strip=>{
  const {rows,kind}=strip;
  const count=kind==='wall'||kind==='loop'?12:1;
  const vertices=[],indices=[];
  for(const [i,row] of rows.entries()){
    for(let j=0;j<=count;j++){
      const k=vertices.length/3;
      vertices.push(...at(row,strip.x+strip.width*(j/count-.5)).toArray());
      if(i&&j)indices.push(k-count-2,k-count-1,k,k-count-2,k,k-1);
    }
  }
  return {strip,vertices:new Float32Array(vertices),indices:new Uint32Array(indices)};
});
export const lips=strips.filter(o=>o.kind==='wall').map(strip=>{
  const a=[],i=[],x=Math.sign(strip.rows[1].bank||strip.rows[0].bank)*strip.width/2;
  for(const row of strip.rows){
    const k=a.length/3;
    a.push(...at(row,x).toArray(),...at(row,x,1.85).toArray());
    if(k)i.push(k-2,k-1,k+1,k-2,k+1,k);
  }
  return {strip,vertices:new Float32Array(a),indices:new Uint32Array(i)};
});
export const pads=PADS.map(([a,b,speed,width])=>({...section((a+b)/2),length:b-a,speed,
  width:width??Math.min(widthAt(a),widthAt((a+b)/2),widthAt(b-.01))-1.4}));
export const gates=CHECKS.map(section);
export function passed(frame,p){
  const v=p.clone().sub(frame.c),along=v.dot(frame.f);
  return Math.abs(v.dot(frame.r))<=widthAt(frame.s)/2&&v.dot(frame.u)>=-2&&v.dot(frame.u)<38&&along>=0&&along<6;
}
