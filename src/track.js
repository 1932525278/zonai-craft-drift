// s is the centreline station in metres. Geometry, gates, AI and Rapier use
// the same moving frame. Never infer race progress from a single world axis.
import {Vector3 as V, MathUtils} from '../vendor/three.module.min.js';
const {sin,cos,PI}=Math,{clamp}=MathUtils,TAU=2*PI;
const smooth=t=>.5-.5*cos(PI*clamp(t,0,1));
export const CHECKS=[0,392,806,1240,1750,2150,2580,3000,3390,3800,4280,4690,5140,5520,
  5840,6240,6610,7020,7420,7780,8210,8660,9110,9510,9870,10300,10720,11200];
export const LENGTH=CHECKS.at(-1),TOTAL=CHECKS.length-1,CHUNK=500;
export const ZONES=['云海起航','双壁飞檐','彩虹天堑','天空回旋','摩天双环','巅峰决战'];
export const zone=s=>[1800,3800,5800,7800,9800,Infinity].findIndex(end=>s<end);
export const STAGES=['云海断崖','二段飞跃','海浪飞坡','风锤长桥','跷跷板矩阵','东风飞檐','俯冲谷地',
  '反向贴墙弯','星门直道','巨环一号','保龄狂坡','风筝走廊','滑翔天堑','云顶花园','飞蛇盘山',
  '空中回旋','风车连阵','三线金桥','连跳双峰','巨环二号','摩天巨环','极限飞檐','落石冲刺',
  '赤霞山脊','超音速直道','黄金独木桥','冠军大飞跃','冠军领奖台'];
export const LOOPS=[[3950,34,1],[7890,36,-1],[8310,40,1]].map(([s,r,sign])=>
  ({s,r,offset:sign*40,end:s+TAU*r,cp:CHECKS.findLastIndex(x=>x<s)}));
export const WALLS=[[2280,2500,1],[3110,3330,-1],[8800,9020,1]].map(([s,end,sign])=>({s,end,sign}));
export const {s:LOOP,end:LOOP_END,r:RADIUS}=LOOPS[0],{s:WALL,end:WALL_END}=WALLS[0];
// Take-off, landing, terminal grade, pad speed.
export const JUMPS=[[74,119,.282,49],[555,602,.305,51],[5315,5390,.34,62],
  [7510,7546,.23,46],[7656,7698,.27,52],[10985,11078,.32,69]];
export const BEAMS=[[7100,7310],[10380,10635]],LANES=[[0,4.8],[-12,14],[12,14]];
export const COINS=BEAMS.flatMap(([a,b])=>Array.from({length:Math.floor((b-a)/10)},(_,i)=>a+6+i*10));
export const BRIDGES=[1860,1930,2010,2080].flatMap((s,i)=>i===0?[{s,x:0,w:20}]:
  [-1,1].map(sign=>({s,x:10*sign,w:9.94})));
export const HAZARDS=[[1310,2.2,-7],[1395,1.89,0],[1470,-2.45,8],[1555,2.01,0],[1650,2.66,-5],
  [6670,-2.7,-9],[6725,2.4,7],[6770,2.1,0],[6820,2.15,-6],[6870,2.7,0],[6920,-2.5,6],[6970,2.5,-9]]
  .map(([s,rate,x])=>({s,rate,x}));
export const SLOPES=[{s:4340,end:4620,count:13},{s:9160,end:9460,count:18}];
export const BARRIERS=[[-14,12,26.7],[12,58,21.7],[119,185,21.7],[11078,11280,26.7]];
export const PADS=[[28,44,40],[820,840,48],[1140,1160,47],[1740,1749,39],[2620,2640,53],[3490,3510,50],
  [4310,4330,57],[4470,4484,53],[4780,4800,46],[5750,5765,41],[7065,7080,46],
  [9130,9150,61],[9300,9316,53],[9900,9920,62],[9960,9976,73],[10040,10064,78],[10140,10160,78],[10230,10248,76],
  ...JUMPS.flatMap(([s,,,speed],i)=>[...(i?[[s-72,s-58,speed-8]]:[]),[s-23,s-15,speed]]),
  ...WALLS.flatMap(({s})=>[[s-68,s-55,47],[s-39,s-25,58],[s-18,s-5,70]]),
  ...LOOPS.flatMap(({s,r})=>[[s-80,s-65,55],[s-51,s-37,68],[s-22,s-7,76],
    [s+r*.28,s+r*.53,74],[s+r*.97,s+r*1.12,78]])].sort((a,b)=>a[0]-b[0]);

// Smooth steering transitions. Integrate the horizontal tangent once at load,
// preserving arc length through both hands of the S and the mountain slalom.
function headingAt(s){
  let angle=0;
  for(const w of WALLS){
    const t=clamp((s-w.s)/(w.end-w.s),0,1),r=.358;
    const ease=x=>.5*(x-r*sin(PI*x/r)/PI);
    angle+=w.sign*PI/2*(t<r?ease(t):t>1-r?1-r-ease(1-t):t-r/2)/(1-r);
  }
  if(s>5820&&s<6570){
    const t=(s-5820)/750;
    angle+=1.26*sin(TAU*t)*sin(PI*t);
  }
  return angle;
}
const points=[new V()];
for(let j=0;j<LENGTH+100;j++){
  const h=headingAt(j+.5);
  points.push(points[j].clone().add(new V(sin(h),0,-cos(h))));
}
function height(s){
  if(s<12)return 91;
  if(s<58)return 91-14*smooth((s-12)/46);
  if(s<=74)return 77+.0088*(s-58)**2;
  if(s<149)return 71+.095*(149-s);
  for(const [start,end,grade] of JUMPS){
    if(s>=start-22&&s<end)return height(start-23)+grade/44*clamp(s-start+22,0,22)**2;
  }
  const rise=(a,b,h)=>h*smooth((s-a)/(b-a));
  return 71+rise(248,370,11)-rise(602,720,10)+rise(855,942,8)-rise(942,1030,8)+rise(1030,1120,14)
    -rise(1120,1230,11)+rise(1680,1745,6)-rise(2630,2940,39)+rise(3440,3670,27)
    +rise(4340,4620,51)-rise(4750,5070,23)-rise(5390,5490,10)+rise(5850,6220,54)
    -rise(6270,6550,40)-rise(7546,7605,5)+rise(9160,9460,64)-rise(9560,9840,43)
    -rise(11078,11166,12);
}
export function section(s){
  const heading=headingAt(s),i=clamp(Math.floor(s),0,points.length-2);
  const c=points[i].clone().lerp(points[i+1],s-i);c.y=height(s);
  const r=new V(cos(heading),0,sin(heading)),u=new V(0,1,0),f=new V(sin(heading),0,-cos(heading));
  let bank=0,bowl=0;
  for(const w of WALLS)if(s>=w.s&&s<=w.end){
    const into=Math.min(s-w.s,w.end-s);
    bank=w.sign*83*PI/180*smooth(into/78);bowl=.014*smooth(into/30);
  }
  if(s>5820&&s<6570)bank=Math.atan(65*(headingAt(s+1)-headingAt(s-1))*.5);
  // All three spirals start on the same compass heading. Their displacement
  // persists through later turns, but their pitch is local to each loop.
  for(const l of LOOPS){
    if(s<l.s)break;
    const a=clamp((s-l.s)/l.r,0,TAU);
    c.x+=l.offset*smooth(a/TAU);
    c.z+=l.r*(a-sin(a));
    if(s>l.end)continue;
    c.y+=l.r*(1-cos(a));
    u.set(0,cos(a),sin(a));f.set(0,sin(a),-cos(a));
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
const cuts=new Set([-16,12,58,149,806,1240,1750,2150,5820,6570,9800,LENGTH+80]);
for(let s=CHUNK;s<LENGTH;s+=CHUNK)cuts.add(s);
for(const [a,b] of JUMPS){cuts.add(a-22);cuts.add(a);cuts.add(b);}
// The thickness of a tilted deck needs clearance from the fixed trimesh.
for(const {s} of BRIDGES){cuts.add(s-18.35);cuts.add(s+18.35);}
for(const [a,b] of BEAMS){cuts.add(a);cuts.add(b);}
for(const {s,end} of [...WALLS,...LOOPS]){cuts.add(s);cuts.add(end);}
const bounds=[...cuts].sort((a,b)=>a-b);
for(let i=1;i<bounds.length;i++){
  const a=bounds[i-1],b=bounds[i],m=(a+b)/2;
  if(JUMPS.some(([s,end])=>m>s&&m<end)||BRIDGES.some(({s})=>Math.abs(m-s)<18))continue;
  if(BEAMS.some(([s,end])=>m>s&&m<end)){
    for(const [x,w] of LANES)strip(a,b,w,2,x,x?'side':'gold');
  }else if(WALLS.some(({s,end})=>m>s&&m<end))strip(a,b,42,.8,0,'wall');
  else if(LOOPS.some(({s,end})=>m>s&&m<end))strip(a,b,30,.55,0,'loop');
  else if(m>11078)strip(a,b,54,1,0,'finish');
  else if(m<12)strip(a,b,54,2,0,'grid');
  else{
    const nearLoop=LOOPS.some(({s,end})=>m>s-60&&m<end+60);
    const ramp=m<149||JUMPS.some(([s])=>m>s-22&&m<s);
    strip(a,b,nearLoop?34:m<806?44:m>5820&&m<6570?38:40,ramp ? .5 : 2);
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
export const pads=PADS.map(([a,b,speed])=>({...section((a+b)/2),length:b-a,speed,
  width:LOOPS.some(l=>a>l.s&&a<l.end)?28:a<600?41:33}));
export const gates=CHECKS.map(section);
export function passed(frame,p){
  const v=p.clone().sub(frame.c),along=v.dot(frame.f);
  return Math.abs(v.dot(frame.r))<=(frame.s===LENGTH?27:21)&&v.dot(frame.u)>=-2&&v.dot(frame.u)<38&&along>=0&&along<6;
}
