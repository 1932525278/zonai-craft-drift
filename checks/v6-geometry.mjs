import {MathUtils} from '../vendor/three.module.min.js';
import assert from 'node:assert/strict';
import {section,headingAt,HAIRPINS,TURNS,LENGTH,CHUNK,TOTAL,WALLS,LOOPS,gates,passed,at,widthAt,
  strips,LANES,pads,BEAMS,ROWS,BARRIERS,BRIDGES} from '../src/track.js';
const round=x=>+x.toFixed(4);
assert.deepEqual([LENGTH,TOTAL,CHUNK],[11200,27,500]);
const widths={grid:[34,36],finish:[34,36],road:[20,24],machine:[22,26],wall:[26,28],
  loop:[20,22],gold:[3.8,3.8],side:[8.5,8.5],approach:[11,11]};
for(const {rows,kind,a,b,width} of strips){
  const [min,max]=widths[kind];
  for(const {left,right} of rows){
    const w=left.distanceTo(right);
    assert.ok(w>=min-1e-5&&w<=max+1e-5,[a,kind,w]);
  }
  if(!['gold','side','approach'].includes(kind))assert.equal(width,widthAt((a+b)/2));
}
console.log('widths',JSON.stringify(Object.fromEntries(Object.keys(widths).map(k=>[k,
  [...new Set(strips.filter(t=>t.kind===k).map(t=>t.width))]]))));
for(const r of ROWS)assert.ok(widthAt(r.s)>=22&&widthAt(r.s)<=26);
for(const b of BRIDGES)assert.ok(Math.abs(b.x)+b.w<=widthAt(b.s)/2&&b.w*2===(b.x?10.5:12));
for(const p of pads)for(let s=p.s-p.length/2;s<p.s+p.length/2;s+=.25){
  const beam=BEAMS.some(([a,b])=>s>=a&&s<b);
  assert.ok(beam?p.width===3.8:p.width<=widthAt(s),[s,p.width]);
}
for(const g of gates)for(const side of [-1,1])for(const d of [-.01,.01]){
  const p=at(g,side*(widthAt(g.s)/2+d),1).addScaledVector(g.f,.25);
  assert.equal(passed(g,p),d<0);
}
for(const [s,e,x] of BARRIERS)for(let j=s;j<e;j++)assert.ok(Math.abs(x+.27-widthAt(j)/2)<1e-6);
assert.deepEqual(LANES.map(l=>l[1]),[3.8,8.5,8.5]);
assert.deepEqual(LOOPS.map(l=>l.r),[34,36,40]);
for(const {s,end,r} of [...LOOPS,...WALLS]){
  const start=section(s),mid=section((s+end)/2),exit=section(end);
  const dx=exit.c.clone().sub(start.c).dot(start.r);
  if(r){
    assert.ok(Math.abs(dx)>=28&&Math.abs(mid.c.y-start.c.y-2*r)<1e-6&&mid.u.y<-.999);
    assert.ok(Math.abs(exit.c.clone().sub(start.c).dot(start.f))<1e-6);
    console.log('loop',s,'R',r,'bearing',round(start.heading*180/Math.PI),'offset',round(dx));
  }else assert.ok(Math.abs(Math.abs(mid.bank)*180/Math.PI-83)<1e-5);
  for(const m of [s,end]){
    const p=section(m),before=p.c.clone().sub(section(m-.001).c).normalize();
    const after=section(m+.001).c.sub(p.c).normalize();
    assert.ok(before.dot(after)>.999999&&before.dot(p.f)>.999999);
  }
}
const line=Array.from({length:LENGTH+1},(_,s)=>section(s).c);
let total=0,bent=0,len=0,maxStep=0;
for(let j=1;j<=LENGTH;j++){
  const d=Math.abs(headingAt(j)-headingAt(j-1));
  total+=d;if(d>=.001)bent++;
  const step=line[j].distanceTo(line[j-1]);maxStep=Math.max(step,maxStep);len+=step;
}
const count=TURNS.filter(([s,e])=>Math.abs(headingAt(e)-headingAt(s))>=Math.PI/6).length;
console.log('chainage',LENGTH,'3D',round(len),'abs yaw rad',round(total),'deg',round(total*180/Math.PI),
  'curvature >= 0.001 rad/m',bent,'m',round(100*bent/LENGTH)+'%','turns >=30deg',count);
assert.ok(HAIRPINS.length===5&&HAIRPINS.every(([s,e,d],i)=>s>=5800&&e<=7800&&Math.abs(d)>=110&&
  Math.abs(d)<=155&&(!i||d*HAIRPINS[i-1][2]<0)&&Math.abs((headingAt(e)-headingAt(s))*180/Math.PI-d)<1e-6));
assert.ok(total>=28&&bent/LENGTH>=.6&&count>=20&&len>=10800);
let min=Infinity,pair;
// For arbitrary stations >180 apart rounded to the nearest metre, the
// indices differ by >=180. Test all such pairs including the equality case.
// |dc/ds| < 2: Hermite horizontal speed <=1.04 (unit tangents within
// .021 rad per span), ground grades <.5 + ripple .20, and loop speed
// sqrt(1+(62/(4*34))^2). Each rounding can decrease distance by <1m.
assert.ok(maxStep<1.2);
for(let i=0;i<line.length;i++)for(let j=i+180;j<line.length;j++){
  const d=line[i].distanceToSquared(line[j]);
  if(d<min){min=d;pair=[i,j];}
}
console.log('nearest 1m samples',pair,'distance',round(Math.sqrt(min)),'m; continuous lower bound',round(Math.sqrt(min)-2),'m');
assert.ok(Math.sqrt(min)-2>=55);

// Refine every cell which could still beat the measured minimum. A metre
// cell is centred at each integer (including half cells at both endpoints).
// Test all subcells whose rectangles intersect s2-s1 >= 180. Using the
// *centres* makes the remaining total distance uncertainty <2/N metres.
const sampleMin=Math.sqrt(min),N=64,blocks=new Map();
function block(i){
  if(!blocks.has(i))blocks.set(i,Array.from({length:N},(_,j)=>{
    const s=MathUtils.clamp(i-.5+(j+.5)/N,0,LENGTH);
    return {s,c:section(s).c};
  }));
  return blocks.get(i);
}
let cells=0;
for(let i=0;i<line.length;i++)for(let j=i+180;j<line.length;j++){
  if(line[i].distanceToSquared(line[j])>(sampleMin+2)**2)continue;
  cells++;
  const right=block(j);
  for(const a of block(i))for(const b of right){
    if(b.s-a.s<180-1/N)continue;
    const d=a.c.distanceToSquared(b.c);
    if(d<min){min=d;pair=[a.s,b.s];}
  }
}
assert.ok(Math.sqrt(min)-2/N>=55&&pair[1]-pair[0]>180);
console.log('refined cells',cells,'1/'+N+' m grid; nearest pair',pair,
  'distance',round(Math.sqrt(min)),'certified lower bound (rounded down)',Math.floor((Math.sqrt(min)-2/N)*100)/100);
