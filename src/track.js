// Surface coordinates in metres. All rendering, collision triangles, markers and
// spawn frames are generated from these cross sections (including the helix).
import {Vector3 as V, MathUtils} from '../vendor/three.module.min.js';
const {sin,cos,PI}=Math, clamp=MathUtils.clamp;
export const WALL=460, WALL_END=586, LOOP=835, RADIUS=16, LOOP_END=LOOP+2*PI*RADIUS;
export const CHECKS=[0,149,285,410,613,775,960,1154];
export const STAGES=['断崖飞跃','风车与摆锤','双联跷跷板','飞檐走壁','滚石陡坡','空中大回环','金桥终极飞跃'];
export const PADS=[ [28,44,40],[51,59,43],[423,432,36],[437,448,62],
  [791,800,34],[805,814,43],[819,829,49],[1050,1062,42],[1065,1075,44] ];
export const BRIDGES=[330,375];
export const HAZARDS=[{s:182,rate:2.55,x:-5},{s:217,rate:2.12,x:0},{s:254,rate:-2.8,x:5}];
export const BARRIERS=[[-10,12,13],[12,58,9.8],[109,147,14.12],[1124,1199,16.5]];
export const BEAM=[980,1042];
export const LANES=[[0,3.1],[-7.5,7],[7.5,7]];
export const COINS=Array.from({length:6},(_,i)=>986+i*10);
const smooth=t=>.5-.5*cos(PI*clamp(t,0,1));
const wallTurn=s=>{
  const u=clamp(s-WALL,0,126);
  const ease=t=>t*.5-46*sin(t*PI/46)/(2*PI);
  return PI/160*(u<46?ease(u):u>80?80-ease(126-u):u-23);
};
const path=[new V(0,71,-WALL)];
for(let j=0;j<504;j++){
  const angle=wallTurn(WALL+(j+.5)*.25);
  path.push(path[j].clone().add(new V(sin(angle)*.25,0,-cos(angle)*.25)));
}
function height(s){
  if(s<12)return 91;
  if(s<58)return 91-14*smooth((s-12)/46);
  if(s<=74)return 77+.0088*(s-58)**2;
  if(s<149)return 71+.095*(149-s);
  if(s<630)return 71;
  if(s<750)return 71+24*smooth((s-630)/120);
  if(s<1075)return 95;
  if(s<=1091)return 95+.0086*(s-1075)**2;
  return 94+.74*smooth((s-1142)/8);
}
export function section(s){
  const heading=wallTurn(s);
  let c,bank=0;
  const r=new V(cos(heading),0,sin(heading)),u=new V(0,1,0),f=new V(sin(heading),0,-cos(heading));
  if(s<WALL) c=new V(0,height(s),-s);
  else if(s<WALL_END){
    const i=4*(s-WALL),a=Math.floor(i);
    c=path[a].clone().lerp(path[a+1],i-a);
    const into=Math.min(s-WALL,WALL_END-s);
    bank=1.4*smooth(into/46)+(PI/2-1.4)*smooth((into-35)/18);
  }else{
    c=path.at(-1).clone();c.y=height(s);
    const angle=clamp((s-LOOP)/RADIUS,0,2*PI);
    c.x+=s-WALL_END-angle*RADIUS+sin(angle)*RADIUS;
    c.y+=RADIUS*(1-cos(angle));
    c.z+=16*smooth(angle/(2*PI));
    f.set(cos(angle),sin(angle),0);u.set(-sin(angle),cos(angle),0);
    bank=.125*sin(angle);
  }
  if(bank){
    const horizontal=r.clone();
    r.multiplyScalar(cos(bank)).addScaledVector(u,-sin(bank));
    u.multiplyScalar(cos(bank)).addScaledVector(horizontal,sin(bank));
  }
  return {s,c,r,u,f,heading,bank};
}
export function spawn(cp=0){
  const frame=section(CHECKS[cp]);
  return {pos:frame.c,angle:-frame.heading};
}
export function at(row,lateral=0,above=0){
  const d=Math.max(Math.min(row.s-WALL,WALL_END-row.s),Math.min(row.s-LOOP,LOOP_END-row.s));
  const rise=lateral*lateral*smooth(d/16)*(row.s<700 ? 0.024:.022);
  return row.c.clone().addScaledVector(row.r,lateral).addScaledVector(row.u,above+rise);
}
function strip(a,b,width,step=2,x=0,kind='road'){
  const rows=[],n=Math.ceil((b-a)/step);
  for(let i=0;i<=n;i++){
    const row=section(a+(b-a)*i/n);
    row.left=at(row,x-width/2);row.right=at(row,x+width/2);
    rows.push(row);
  }
  return {rows,kind,width,x};
}
export const strips=[
  strip(-16,12,27),strip(12,74,20,.5),strip(109,149,29),strip(149,284,18),
  strip(284,311,20),strip(349,356,18),strip(394,WALL,21),
  strip(WALL,WALL_END,21,.5,0,'wall'),strip(WALL_END,630,22),
  strip(630,750,24,1),strip(750,LOOP,15),strip(LOOP,LOOP_END,15,.38,0,'loop'),
  strip(LOOP_END,954,15),strip(954,980,24),
  ...LANES.map(([x,w])=>strip(...BEAM,w,2,x,x?'side':'gold')),
  strip(1042,1075,24),strip(1075,1091,24,.5),strip(1123,1200,34,.5,0,'finish')
];
export const surfaces=[];
for(const strip of strips){
  const {rows,kind}=strip;
  // The inclined road is split across its width to keep wheel normals continuous.
  const count=kind==='wall'||kind==='loop'?12:1;
  const vertices=[],indices=[];
  for(const [i,row] of rows.entries()){
    for(let j=0;j<=count;j++){
      const k=vertices.length/3;
      vertices.push(...at(row,strip.x+strip.width*(j/count-.5)).toArray());
      if(i&&j)indices.push(k-count-2,k-count-1,k,k-count-2,k,k-1);
    }
  }
  surfaces.push({strip,vertices:new Float32Array(vertices),indices:new Uint32Array(indices)});
}
// A continuous raised guide on the low side of the bank. Each piece has the
// same vertices in the drawing and the physical mesh.
export const lip=(()=>{
  const a=[],i=[];
  for(const row of strips.find(o=>o.kind==='wall').rows){
    const k=a.length/3;
    a.push(...row.right.toArray(),...at(row,10.5,1.2).toArray());
    if(k)i.push(k-2,k-1,k+1,k-2,k+1,k);
  }
  return {vertices:new Float32Array(a),indices:new Uint32Array(i)};
})();
export const pads=PADS.map(([a,b,speed])=>({...section((a+b)/2),length:b-a,speed}));
export const gates=CHECKS.map(section);
export function passed(frame,p){
  const v=p.clone().sub(frame.c),along=v.dot(frame.f);
  return Math.abs(v.dot(frame.r))<= (frame.s===1154?16:13)&&v.y>=-1&&v.y<32&&along>=0&&along<5;
}
