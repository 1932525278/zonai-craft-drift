import {Vector3 as V,MathUtils,IcosahedronGeometry} from '../vendor/three.module.min.js';

export const LENGTH=2400,TOTAL=10,peak=134;
export const CHECKS=Array.from({length:TOTAL+1},(_,i)=>240*i);
export const STAGES=['青溪出发谷','乱石搓板坡','翠岭盘山脊','黑泥沼泽洼','清潭涉水渡','巨石攀岩峡','云雾木栈桥','泥水双连涧','绝壁盘龙道','翡翠云顶台','翡翠云顶'];
export const extras=[
  ...[98,335,578,806,896,1056,1260,1368,1578,1812,2032,2288].map(s=>['cell',s,0]),
  ...[183,513,851,1180,1629,2100].map((s,i)=>['item',s,i%2?5:-5]),
  ['brick',121,12.65],['brick',612,-12.65],['brick',1140,12.65],['brick',2208,-12.65]
];
export const energyCrates=[[84,11.8],[475,-11.8],[826,11.8],[1042,11.8],[1650,-11.8],[1798,-11.8]];
const {sin,cos,abs,PI}=Math,{lerp,clamp,smoothstep:smooth}=MathUtils;
const elev=[[-30,12],[15,12],[68,15],[110,14],[162,20],[192,19],[240,28],
  [325,40],[360,39],[480,58],[540,50],[595,44],[635,52],[658,51],[720,66],
  [796,44],[838,42],[875,31],[930,31],[960,30],[1010,24],[1080,24],[1200,46],
  [1272,51],[1380,78],[1440,80],[1512,64],[1566,64],[1620,74],[1640,73],
  [1680,88],[1740,80],[1785,72],[1824,72],[1920,100],[1990,109],[2020,107],
  [2108,122],[2160,124],[2220,130],[2265,127],[2340,133],[2380,134],[2460,134]];
// Station is horizontal arc length. Integrating the heading keeps the width
// constant around bends. The minimum turn radius exceeds the 65 m banks.
const turns=[[-30,0],[40,0],[120,.48],[240,-.48],[388,.66],[545,-.57],[690,.53],
  [802,0],[953,0],[1020,-.27],[1095,-.27],[1230,.65],[1362,-.26],[1500,-.52],
  [1570,-.52],[1700,.53],[1830,-.27],[1970,.82],[2160,-.78],[2330,.38],[2460,.38]];
function profile(keys,s){
  let i=1;
  while(i<keys.length-1&&keys[i][0]<s)i++;
  const [a,y]=keys[i-1],[b,z]=keys[i];
  return lerp(y,z,smooth(s,a,b));
}
export const altitude=s=>profile(elev,s);
export const widthAt=s=>lerp(23+1.8*sin(s*.03)+1.1*cos(s*.063),20,smooth(s,1490,1512)*(1-smooth(s,1566,1588)));
export const STEP_S=.75,MIN=-30,MAX=2460;
const path=[];
let cx=0,cz=-MIN;
for(let s=MIN;s<=MAX;s+=STEP_S){
  const a=profile(turns,s);
  if(s>MIN){
    const mid=(path.at(-1).a+a)*.5;
    cx+=STEP_S*sin(mid);cz-=STEP_S*cos(mid);
  }
  path.push({s,x:cx,z:cz,a,rx:cos(a),rz:sin(a),y:altitude(s)});
}
const indexAt=s=>clamp(Math.floor((s-MIN)/STEP_S),0,path.length-2);
function frame(s){
  const i=indexAt(s),a=path[i],b=path[i+1],t=clamp((s-a.s)/STEP_S,0,1);
  return {s,x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t),a:lerp(a.a,b.a,t),
    rx:lerp(a.rx,b.rx,t),rz:lerp(a.rz,b.rz,t),y:lerp(a.y,b.y,t)};
}
export function locate(x,z,hintS){
  let s=hintS;
  if(!Number.isFinite(s)||abs(path[indexAt(s)].z-z)>42){
    let a=0,b=path.length-1;
    while(a+1<b){const i=(a+b)>>1;if(path[i].z>z)a=i;else b=i;}
    s=path[a].s;
  }
  // Invert the ruled strip with Newton steps (also works after a CP reset).
  for(let j=0;j<6;j++){
    const i=indexAt(s),a=path[i],b=path[i+1],t=(s-a.s)/STEP_S;
    const dx=x-lerp(a.x,b.x,t),dz=z-lerp(a.z,b.z,t);
    const rx=lerp(a.rx,b.rx,t),rz=lerp(a.rz,b.rz,t);
    const ds=dx*rz-dz*rx;
    if(abs(ds)<.0001)return {s,x:dx*rx+dz*rz};
    s=clamp(s+ds*STEP_S/Math.max(.06,(b.x-a.x)*rz-(b.z-a.z)*rx-dx*(b.rz-a.rz)+dz*(b.rx-a.rx)),MIN,MAX);
  }
  const f=frame(s);
  return {s,x:(x-f.x)*f.rx+(z-f.z)*f.rz};
}
export const progress=(p,hintS)=>locate(p.x,p.z,hintS).s;
export const BRIDGE=[1512,1566];
export const wetland=[
  // [start, end, left bank, right bank, depth, material]
  [69,90,-5,4,.30,'water'],[784,839,-10,5.7,.29,'mud'],[866,934,-10,5.6,.36,'mud'],
  [1014,1069,-30,5.65,.64,'water'],[1580,1616,-5.6,10,.26,'mud'],
  [1712,1763,-10,5.7,.35,'mud'],[1787,1823,-5.7,11,.46,'water']
];
const gravel=[[136,218],[254,469],[554,590],[1827,1911],[1934,2144]];
export const potholes=[];
for(const [start,count] of [[267,22],[1944,20]]){
  for(let i=0;i<count;i++){
    const s=start+i*9;
    potholes.push({s,x:(i%2?1:-1)*(i%3?1.25:1.875),depth:.25+.05*(i%4)});
    potholes.push({s:s+3,x:(i%2?-1:1)*(5+i%4*.625),depth:.27+.05*(i%4)});
  }
}
const bell=(x,r)=>abs(x)<r?(1-(x/r)**2)**2:0;
export const rut=(s,x)=>bell(abs(x-.23*sin(.093*s))-1.42,.74)+.55*bell(abs(x+.35*cos(.05*s))-4.8,.76);
export function washboard(s,x){
  const w=sin(s*1.96+.22*x)+.44*cos(2.63*s-.61*x);
  return w*(s<240?.031:.064)*(.76+.24*cos(.15*s));
}
function patch(s,x){
  const area=wetland.find(w=>s>=w[0]&&s<=w[1]);
  if(!area)return null;
  const [a,b,l,r,depth,kind]=area;
  const bank=Math.min(x-l+.45*cos(s*.33),r-x+.35*sin(s*.29));
  const end=Math.min(s-a+.6*sin(x),b-s+.6*cos(x));
  const fill=smooth(bank,0,2.4)*smooth(end,0,4);
  if(fill<=0)return {surface:'gravel',depth:0};
  const variation=kind==='mud'?.66+.24*rut(s,x)+.1*cos(x*2+s*.29):
    .85+.09*cos(s*.22+x*.6)+.06*sin(x*2.4-s*.53);
  return {surface:kind,depth:depth*fill*variation};
}
export function surfaceAt(s,x){
  const bridge=s>=BRIDGE[0]&&s<=BRIDGE[1];
  if(bridge&&abs(x)<=10)return {surface:'bridge',depth:0};
  const wet=patch(s,x);
  if(wet?.depth>0)return wet;
  if(abs(x)>widthAt(s)/2+.34*sin(.6*s+x))return {surface:'grass',depth:0};
  return {surface:wet||gravel.some(([a,b])=>s>=a&&s<=b)?'gravel':
    s>=1224&&s<=1418?'rock':'dirt',depth:0};
}
export function sampleSurface(x,z,hintS,contactY){
  const p=locate(x,z,hintS),{s}=p,{surface}=surfaceAt(s,p.x);
  let waterDepth=0,mudDepth=0;
  if(surface==='water'||surface==='mud'){
    const depth=interpolate(s,p.x,terrain().depths,1,0);
    if(surface==='mud')mudDepth=depth;
    // A tyre on a submerged stone has less water above it than the bed.
    else waterDepth=contactY==null?depth:clamp(depth+heightAt(s,p.x)-contactY,0,depth);
  }
  return {s,surface,waterDepth,mudDepth};
}
function shoulder(s,x){
  const d=abs(x),side=Math.sign(x);
  const hills=sin(.031*s+.4*side)+.56*cos(.071*s-.105*d)+.24*sin(s*.17+x*.34);
  const overlook=smooth(s,455,500)*(1-smooth(s,695,720))*(x>0?1:0)
    +smooth(s,1910,1970)*(1-smooth(s,2130,2180))*(x<0?1:0);
  const ridge=cos(.012*s+side*1.52)*.58+.21;
  const edge=smooth(d,12,52);
  let dy=edge*(16*ridge+8*hills-25*overlook)+smooth(d,14,22)*(1.6+1.1*hills);
  if(s>2320)dy=lerp(dy,-smooth(d,17,52)*37,smooth(s,2320,2380));
  dy-=smooth(s,2418,2458)*38;
  // A ravine directly under the wooden deck, with a pool below the falls.
  const gap=smooth(s,1480,1518)*(1-smooth(s,1560,1595));
  dy=lerp(dy,-15+.62*sin(s*.3+x*.5),gap*smooth(d,10,15));
  const ford=smooth(s,1003,1018)*(1-smooth(s,1065,1080));
  if(x<0)dy=lerp(dy,.2+.3*cos(s*.4),ford);
  return dy;
}
function relief(s,x,surface,depth){
  const d=abs(x);
  if(surface==='bridge')return 0;
  if(surface==='water')return -depth;
  if(surface==='grass')return shoulder(s,x);
  let h=-.037*rut(s,x)+.018*sin(s*.9+x*.5)+.016*cos(s*.36-x*1.7);
  if(surface==='mud')return h-depth*.54+.025*sin(2.8*x+.5*s);
  if(surface==='gravel'){
    h+=washboard(s,x);
    for(const hole of potholes){
      if(abs(s-hole.s)>2.25)continue;
      const r=((s-hole.s)/2.15)**2+((x-hole.x)/1.42)**2;
      if(r<1)h=lerp(h,-hole.depth,(1-r)**2);
      if(r>.6&&r<1.6)h+=.045*bell(r-1.1,.5);
    }
  }
  if(surface==='rock'){
    const stair=smooth(s,1245,1260)*(1-smooth(s,1395,1410));
    h+=stair*(.117*Math.tanh(3*sin(.81*s+.34*x))+.035*cos(1.7*x+s));
  }
  return h*smooth(s,12,28)*(1-smooth(s,2360,2380))*clamp((13.5-d)*.58,0,1);
}
const bank=[14,15,17,20,24,29,35,42,50,58,65];
export const columns=[...bank.map(x=>-x).reverse(),...Array.from({length:43},(_,i)=>(i-21)*.625),...bank];
const N=columns.length;
let data;
export function terrain(){
  if(data)return data;
  const vertices=new Float32Array(path.length*N*3),indices=new Uint32Array((path.length-1)*(N-1)*6);
  const surfaces=[],depths=new Float32Array(path.length*N);
  let k=0,t=0;
  for(const row of path)for(let j=0;j<N;j++,k++){
    const {s}=row,x=columns[j],{surface,depth}=surfaceAt(s,x);
    surfaces.push(surface);depths[k]=depth;
    vertices[3*k]=row.x+x*row.rx;
    vertices[3*k+1]=row.y+relief(s,x,surface,depth);
    vertices[3*k+2]=row.z+x*row.rz;
    if(j&&k>=N){
      indices[t++]=k-N-1;indices[t++]=k-N;indices[t++]=k;
      indices[t++]=k-N-1;indices[t++]=k;indices[t++]=k-1;
    }
  }
  return data={vertices,indices,surfaces,depths,rows:path};
}
// Interpolate the same diagonal used by both THREE and Rapier.
function interpolate(s,x,v,stride,offset){
  const i=indexAt(s);
  let j=0,last=N-1;
  while(j+1<last){
    const m=(j+last)>>1;
    if(columns[m]<=x)j=m;else last=m;
  }
  const k=(i*N+j)*stride+offset;
  const u=clamp((x-columns[j])/(columns[j+1]-columns[j]),0,1);
  const t=clamp((s-path[i].s)/STEP_S,0,1);
  return (1-Math.max(t,u))*v[k]+Math.min(t,u)*v[k+(N+1)*stride]+abs(u-t)*v[k+(u>t?1:N)*stride];
}
export function heightAt(s,x=0){
  return interpolate(s,x,terrain().vertices,3,1);
}
export function point(s,x=0,y=0){
  const f=frame(s);
  return new V(f.x+x*f.rx,heightAt(s,x)+y,f.z+x*f.rz);
}
export function section(s){
  const {a}=frame(s),r=new V(cos(a),0,sin(a)),c=point(s);
  const f=new V(sin(a),altitude(s+.5)-altitude(s-.5),-cos(a)).normalize();
  return {c,r,f,u:r.clone().cross(f),s,heading:a};
}
export function spawn(cp){
  const {c,heading}=section(CHECKS[cp]);
  return {pos:c,angle:-heading};
}
export function passed(cp,car){
  const s=CHECKS[cp+1];
  if(car.s<s||car.s>s+10)return false;
  const gate=section(s),d=car.pos.clone().sub(gate.c);
  return abs(d.dot(gate.r))<widthAt(s)/2&&d.y>-2&&d.y<13;
}
export function fallen(cp,car){
  return car.s>CHECKS[cp+1]+10||car.pos.y<altitude(car.s)-14||car.s< -23||
    abs(locate(car.pos.x,car.pos.z,car.s).x)>48;
}
export function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
// Facets are generated once. Bake these same triangles into the collider,
// including the low half-buried pebbles, not a bounding box or sphere.
let stones;
export function rocks(){
  if(stones)return stones;
  const rng=random(9027),geometry=new IcosahedronGeometry(1,0);
  const unit=geometry.attributes.position.array,groups=new Map();
  function add(s,x,w,h,d,kind,dy=0){
    const chunk=Math.floor(s/120);
    if(!groups.has(chunk))groups.set(chunk,[]);
    groups.get(chunk).push({s,x,p:point(s,x,dy),w,h,d,angle:rng()*PI,kind});
  }
  for(let s=10;s<LENGTH;s+=.28){
    const x=(rng()-.5)*21,{surface}=surfaceAt(s,x);
    if(!['gravel','rock','water'].includes(surface))continue;
    if(potholes.some(hole=>abs(s-hole.s)<.5&&abs(x-hole.x)<.55))continue;
    const size=.074+rng()**2*.29;
    add(s,x,size,size*(.16+.21*rng()),size*(.6+.7*rng()),surface);
  }
  for(let i=0;i<62;i++){
    const x=(i%2?1:-1)*(1.8+rng()*7.6);
    // The top vertex of the unit icosahedron sits at 0.85065.
    add(1240+i*2.62,x,.65+rng()*.76,(.24+rng()*.18)/.850651,.84+rng()*.98,'step');
  }
  for(let s=22;s<2380;s+=4.7){
    const x=(rng()<.5?-1:1)*(14+rng()*5);
    if(surfaceAt(s,x).surface!=='grass'||s>1495&&s<1580)continue;
    const size=.48+rng()**2*2.2;
    add(s,x,size,size*(.6+rng()),size*(.7+rng()*.55),'boulder');
  }
  for(const [a,b,l,r,,kind] of wetland){
    for(let s=a+1;s<b-1;s+=.73){
      for(const edge of [l,r]){
        const x=edge+Math.sign(edge)*(.13+.21*sin(.32*s)),w=.24+.35*rng();
        add(s,x,w,w*.47,w*1.3,kind==='mud'?'berm':'bank',-.086);
      }
      if(kind==='water')for(let i=0;i<16;i++){
        const size=.08+.24*rng();
        add(s+rng()*.5,l+rng()*(r-l),size,.04+size*.28,size*.74,'bed',-.024);
      }
    }
  }
  for(let i=0;i<38;i++){
    const s=1017+rng()*49,x=i%2?-9-rng()*13:5.45+rng()*.34,w=.36+.74*rng();
    add(s,x,w,.73*w,.81*w,'stream',23.98-heightAt(s,x));
  }
  const list=[...groups.values()].flat(),vertices=new Float32Array(unit.length*list.length);
  const indices=new Uint32Array(vertices.length/3);
  let j=0;
  for(const {p,w,h,d,angle} of list){
    const c=cos(angle),a=sin(angle);
    for(let i=0;i<unit.length;i+=3){
      const x=w*unit[i],z=d*unit[i+2];
      indices[j/3]=j/3;
      vertices[j++]=p.x+c*x+a*z;vertices[j++]=p.y+h*unit[i+1];vertices[j++]=p.z-a*x+c*z;
    }
  }
  return stones={geometry,vertices,indices,groups,list};
}
