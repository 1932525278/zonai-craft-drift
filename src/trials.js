// Stations are horizontal arc lengths. Rendering, tyre rays, gates and the
// local projection all use these same samples, including the stacked spiral.
import {Vector3 as V,Quaternion,Matrix4,MathUtils} from '../vendor/three.module.min.js';
const {clamp}=MathUtils,PI=Math.PI;
export const STAGES=['铁轨热身梁','原木搓板坡','积木冲撞坡','蘑菇三连跃','钢丝回旋道','双轴跷跷板','巨扇天桥',
  '升降石台','风车跳杆坡','45° 冲刺壁','云端跳格子','螺旋回旋塔','双锤细梁','金丝桥','云巅神殿'];
export const CHECKS=STAGES.map((_,i)=>150*i),TOTAL=14,LENGTH=CHECKS[TOTAL];
const rise=[16,22,24,18,26,14,20,18,19,55,20,32,16,18];
export const levels=rise.reduce((ys,y)=>[...ys,ys.at(-1)+y],[24]);
export const peak=levels.at(-1);
export const stage=s=>clamp(Math.floor(s/150),0,TOTAL-1);
export const hazards=[
  {s:1226,kind:'sweep',rate:2.35,phase:.9},{s:1266,kind:'sweep',rate:-2.7,phase:.5},
  {s:1830,kind:'hammer',rate:1.9,phase:.2},{s:1866,kind:'hammer',rate:1.9,phase:1.76},
  {s:1939,kind:'slider',rate:1.65,phase:2}
];
export const bridges=[
  {s:788,axis:'pitch',w:3,length:18},{s:822,axis:'roll',w:3,length:16},
  {s:1084,axis:'lift',w:3.6,length:16},{s:1121,axis:'slide',w:3.3,length:18}
];
export const logs=Array.from({length:8},(_,i)=>({s:168+i*8,box:i>=5,height:.12+.028*i}));
export const fungi=[473,515,557,1526,1596,2050];
// Flat ten-metre landing platforms only. Keep the centre clear for bikes.
export const energyCrates=[[154,3.95],[754,-3.95],[1504,3.95]];
// Gaps have no hidden collision floor. Platforms at each end are level.
export const extras=[
  ['item',49,0],['nitro',158,0],['item',254,0],
  ...[326,351,376].map(s=>['brick',s,0]),...fungi.map(s=>['bounce',s,0]),
  ['item',617,0],['item',749,0],['fan',933,-1],['fan',972,1],
  ['item',1136,0],['item',1289,0],['item',1362,0],['nitro',1378,0],
  ['item',1640,0],['item',1788,0],['item',1990,0],
  ...[80,392,675,954,1244,1370,1560,1710,1886].map(s=>['cell',s,0])
];
export const gaps=[...fungi.map((s,i)=>[s+4,s+(i===5?24:19)]),
  [1567,1569],[1582,1584],[1634,1636],...bridges.map(b=>[b.s-b.length/2-.12,b.s+b.length/2+.12])];
const spans=[[85,137],[85,137],[85,137],null,[10,140,PI],[88,139],[85,137],[88,139],[92,141],null,
  null,[9,141,132/18],[78,128,3*PI-132/18],null];
export function heading(s){
  let a=0;
  for(const [i,span] of spans.entries()){
    if(!span)continue;
    const [start,end,angle=PI/2]=span;
    a+=angle*clamp((s-150*i-start)/(end-start),0,1);
  }
  return a;
}
const points=[new V()];
for(let i=0;i<LENGTH+42;i++){
  const a=heading(i+.5);
  points.push(points[i].clone().add(new V(Math.sin(a),0,-Math.cos(a))));
}
function height(s){
  const i=stage(s),d=s-i*150,y=levels[i],h=rise[i];
  const ramp=(a,b)=>clamp((d-a)/(b-a),0,1);
  if(i===0)return y+13*ramp(12,137)+Array.from({length:12},(_,j)=>.25*ramp(19+j*5,20+j*5)).reduce((a,b)=>a+b,0);
  if(i===3)return y+6*(ramp(27,42)+ramp(69,84)+ramp(111,126));
  if(i===5||i===7)return y+h*(.2*ramp(9,24)+.25*ramp(48,60)+.55*ramp(83,137));
  if(i===9){
    // Two parabolic transitions and 41 m of exact 1:1 grade.
    const x=clamp(d-34,0,69);
    return y+(x<14?x*x/28:x>55?55-(69-x)**2/28:x-7);
  }
  if(i===10)return y+6*ramp(30,45)+2*ramp(50,67)+2*ramp(69,82)+2*ramp(84,94)+6*ramp(100,115)+2*ramp(117,134);
  if(i===13)return y+12*ramp(10,93)+6*ramp(104,124);
  return y+h*ramp(10,138);
}
export function width(s){
  const i=stage(s),d=s-i*150;
  if(s>=LENGTH-26)return 19;
  if(d<9||d>142)return 10;
  return [3.4-.8*clamp((d-10)/70,0,1),3.3,4.6,6.8,2.4+.2*Math.cos(d*.12),3,2.8,3.6,3.8,5.6,6,9,2.6,1.8][i];
}
export function section(s){
  const j=clamp(Math.floor(s),0,points.length-2),c=points[j].clone().lerp(points[j+1],s-j);
  c.y=height(s);
  const a=heading(s),r=new V(Math.cos(a),0,Math.sin(a)),f=new V(Math.sin(a),0,-Math.cos(a));
  const slope=(height(s+.025)-height(s-.025))*20;
  const along=f.clone();along.y=slope;along.normalize();
  const u=r.clone().cross(along);
  return {s,c,f,r,u,along,heading:a,bowl:0};
}
export const rotation=row=>new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(row.r,row.u,row.along.clone().negate()));
export const gates=CHECKS.map(section);
export function spawn(cp){
  const g=gates[cp];return {pos:g.c.clone(),angle:-g.heading};
}
export function progress(p,s){
  // Project in plan view so jumping a step never skips forward along its rise.
  const j=clamp(Math.round(s),0,LENGTH+36),a=points[j],b=points[j+1];
  return clamp(j+(p.x-a.x)*(b.x-a.x)+(p.z-a.z)*(b.z-a.z),-13,LENGTH+36);
}
export function passed(cp,car){
  const g=gates[cp+1];
  if(!g||car.s<g.s||car.s>g.s+7)return false;
  const d=car.pos.clone().sub(g.c);
  return Math.abs(d.dot(g.r))<width(g.s)/2&&d.y>-.6&&d.y<14;
}
export const fallen=(cp,car)=>car.pos.y<height(car.s)-5.5||car.s>CHECKS[cp+1]+7||car.s<CHECKS[cp]-15;
export const decks=[];
for(let i=0;i<TOTAL;i++){
  const vertices=[],indices=[],tiles=[];
  for(let s=i?i*150:-12;s<(i===TOTAL-1?LENGTH+30:(i+1)*150);s++){
    if(gaps.some(([a,b])=>s+.5>a&&s+.5<b))continue;
    const k=vertices.length/3,a=section(s),b=section(s+1),w=width(s+.5);
    for(const row of [a,b])for(const sign of [-1,1])
      vertices.push(...row.c.clone().addScaledVector(row.r,sign*w/2).toArray());
    indices.push(k,k+1,k+3,k,k+3,k+2);
    tiles.push({s,w,a,b});
  }
  decks.push({tiles,vertices:new Float32Array(vertices),indices:new Uint32Array(indices)});
}

export function movingPose(h,time){
  const row=h.row??section(h.s),a=time*h.rate+h.phase;
  const swing=Math.sin(a)*.72;
  const x=h.axis==='slide'?2.3*Math.sin(time*1.55):h.kind==='hammer'?6*Math.sin(swing):
    h.kind==='slider'?2.82*Math.sin(a):h.kind==='sweep'?-2.22:0;
  const y=h.axis==='lift'?.95*Math.sin(time*1.55)-.24:h.axis?-.24:h.kind==='hammer'?1.22+6*(1-Math.cos(swing)):
    h.kind==='sweep'?.75:1.06;
  const q=rotation(row);
  if(h.kind==='sweep')q.multiply(new Quaternion().setFromAxisAngle(new V(0,1,0),a));
  if(h.kind==='hammer')q.multiply(new Quaternion().setFromAxisAngle(new V(0,0,1),swing));
  return {p:row.c.clone().addScaledVector(row.r,x).addScaledVector(row.u,y),q};
}
