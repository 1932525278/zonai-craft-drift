import {paint,finish} from './finish.js';
import * as THREE from '../vendor/three.module.min.js';

export const PARTS = {
  frame:    { name:'木板车架', desc:'承重拼接', mass:2.4, hp:160, size:[1,.64,1] },
  seat:     { name:'操纵杆座椅', desc:'驾驶核心', mass:3.2, hp:999, size:[.9,1,.96], capacity:120, recharge:8 },
  wheel:    { name:'大号驱动轮', desc:'独立悬架', mass:2.8, hp:185, size:[.78,.86,.94], watts:1.45 },
  thruster: { name:'涡轮推进器', desc:'空格喷射', mass:2.4, hp:140, size:[.94,.94,.98], thrust:295, wattsPerN:.044 },
  balloon:  { name:'浮力气球', desc:'升空滑翔', mass:.7, hp:75, size:[1,1.95,1], lift:225, watts:1.55 },
  bumper:   { name:'防撞保险杠', desc:'缓冲保护', mass:3.2, hp:310, size:[1,.7,.94] },
  stabilizer:{ name:'左纳乌不倒翁', desc:'陀螺平衡', mass:2.8, hp:175, size:[.92,.98,.92], watts:.8 },
  spring:   { name:'弹射弹簧', desc:'E 键弹射', mass:2, hp:165, size:[.94,.95,.94], cost:12 },
  wing:     { name:'左纳乌滑翔翼', desc:'升力与滚转', mass:1.5, hp:95, size:[.98,.24,.86], area:2.6, span:2.4 },
  fin:      { name:'气动尾翼', desc:'压地与配平', mass:1.1, hp:105, size:[.86,.96,.82], area:1.12, span:1.72 },
  moto_wheel:{ name:'摩托窄胎', desc:'压弯攀登', mass:2, hp:165, size:[.32,.86,.99], watts:1.18 },
  battery:  { name:'左纳乌电池组', desc:'扩容高续航', mass:4.4, hp:135, size:[.88,.98,.88], capacity:160, recharge:5 }
};
export const isWheel=p=>p.type==='wheel'||p.type==='moto_wheel';
export const PITCH=['水平后喷','垂直下喷','斜下 45°','向前倒喷'];
export const ANGLES=[0,Math.PI/2,Math.PI/4,Math.PI];
export const Y=new THREE.Vector3(0,1,0);
export const yaw=p=>-p.rot*Math.PI/2;
export const thrustOf=p=>p.pitch===1?860:PARTS.thruster.thrust;
export const exhaust=p=>new THREE.Vector3(0,-Math.sin(ANGLES[p.pitch]),Math.cos(ANGLES[p.pitch])).applyAxisAngle(Y,yaw(p));
export const inGrid=({x,y,z})=>[x,y,z].every(Number.isInteger)&&Math.abs(x)<=3&&y>=0&&y<=4&&Math.abs(z)<=4;
export function overlap(a,b){
  return a.x===b.x&&a.z===b.z&&a.y+(a.type==='balloon'?1:0)>=b.y&&b.y+(b.type==='balloon'?1:0)>=a.y;
}
export function validPlan(plan){
  return Array.isArray(plan)&&plan.length<=315&&plan.every((p,i)=>p&&typeof p.type==='string'&&Object.hasOwn(PARTS,p.type)&&inGrid(p)
    &&[p.rot,p.pitch].every(v=>Number.isInteger(v)&&v>=0&&v<4)
    &&!plan.some((q,j)=>j<i&&overlap(q,p)))&&plan.some(p=>p.type==='seat');
}

// Each static assembly uses one vertex-coloured geometry and one material.
const primitive=new Map();
function shape(key,factory){
  if(!primitive.has(key)){
    const g=factory();
    primitive.set(key,g.index?g.toNonIndexed():g);
  }
  return primitive.get(key);
}
export function batch(detailed=false){
  const pos=[],colors=[],normals=[],m=new THREE.Matrix4(),n=new THREE.Matrix3();
  const v=new THREE.Vector3(),q=new THREE.Quaternion(),e=new THREE.Euler(),s=new THREE.Vector3();
  function put(g,c,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const col=new THREE.Color(c);
    m.compose(v.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz)),s.set(w,h,d));
    n.getNormalMatrix(m);
    const {position,normal}=g.attributes;
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(m);
      pos.push(v.x,v.y,v.z);
      v.fromBufferAttribute(normal,i).applyNormalMatrix(n);
      normals.push(v.x,v.y,v.z);
      colors.push(col.r,col.g,col.b);
    }
  }
  return {
    quad(c,a,b,d,e){
      const col=new THREE.Color(c);
      for(const [p,q,r] of [[a,b,d],[a,d,e]]){
        if(p===r)continue;
        const normal=new THREE.Triangle(...[p,q,r].map(t=>new THREE.Vector3(...t))).getNormal(new THREE.Vector3());
        for(const point of [p,q,r]){
          pos.push(...point);normals.push(normal.x,normal.y,normal.z);colors.push(col.r,col.g,col.b);
        }
      }
    },
    box:(...a)=>put(shape('box',()=>new THREE.BoxGeometry()),...a),
    cyl:(c,x,y,z,r,h,t=r,k=12,...rot)=>put(shape('c'+k+'/'+t/r,()=>new THREE.CylinderGeometry(t/r,1,1,k)),c,x,y,z,r,h,r,...rot),
    ball:(...a)=>put(shape('ball',()=>new THREE.DodecahedronGeometry(1,0)),...a),
    ring:(c,x,y,z,r,t,rot=0)=>put(shape('ring'+t/r,()=>new THREE.TorusGeometry(1,t/r,10,44)),c,x,y,z,r,r,r,0,rot),
    orb:(...a)=>put(shape('orb',()=>new THREE.SphereGeometry(1,16,10)),...a),
    mesh(parent,options={}){
      const geo=new THREE.BufferGeometry();
      for(const [name,arr] of [['position',pos],['normal',normals],['color',colors]])
        geo.setAttribute(name,new THREE.Float32BufferAttribute(arr,3));
      if(options.map){
        const uv=[];
        for(let i=0;i<pos.length;i+=3){
          const side=Math.abs(normals[i])>.6;
          uv.push(side?pos[i+2]:pos[i],Math.abs(normals[i+1])>.6?pos[i+2]:pos[i+1]);
        }
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      }
      const material=detailed?paint(geo,colors,options):new THREE.MeshStandardMaterial({
        vertexColors:true,roughness:.54,metalness:.14,...options});
      const obj=new THREE.Mesh(geo,material);
      obj.castShadow=obj.receiveShadow=true;
      parent?.add(obj);
      return obj;
    }
  };
}
export function disposeTree(root){
  const materials=new Set(),geometries=new Set();
  root.traverse(o=>{
    if(o.geometry) geometries.add(o.geometry);
    if(o.material) for(const m of [o.material].flat()) materials.add(m);
    if(o.isInstancedMesh) o.dispose();
  });
  for(const g of geometries) g.dispose();
  for(const m of materials) {if(!m.map?.userData.shared)m.map?.dispose();m.dispose();}
  root.removeFromParent();
}
const dark=0x19323b,tire=0x182632,brass=0xec992b,gold=0xffcd56,jade=0x008674,
  green=0x00bb8b,glow=0x79ffde,ivory=0xfff1c9,red=0xf24921,wood=0xcd6a29,H=Math.PI/2;
const sub=parent=>{const o=new THREE.Group();parent.add(o);return o;};
// The fork stays fixed to the chassis. A pair of pivoted links and the
// concentric shock meet on the sliding upright, outside the steering envelope.
function wheelRig(p,root,b){
  const a=root.userData,j=p.x<0?-1:1,x=j*.57,shockX=j*.729;
  a.outward=j;
  b.box(dark,-j*.47,.29,0,.078,.64,.19);
  b.box(brass,-j*.47,.11,0,.1,.082,.24);
  b.box(jade,j*.055,.611,0,1.09,.083,.43);
  b.box(green,j*.04,.658,0,.19,.017,.43);
  b.box(dark,x,.59,0,.118,.106,.84);
  const hub=a.hub=sub(root),h=batch();
  hub.position.x=x;
  h.cyl(dark,0,0,0,.154,.078,.154,10,0,0,H);
  h.cyl(brass,j*.05,0,0,.118,.038,.118,10,0,0,H);
  h.cyl(jade,j*.076,0,0,.087,.034,.087,8,0,0,H);
  h.cyl(glow,j*.097,0,0,.052,.01,.052,6,0,0,H);
  const shaft=batch();
  shaft.cyl(0xe8f6e3,0,.5,0,.029,1,.029,10);
  a.rod=shaft.mesh(hub);a.rod.position.set(shockX-x,.1,0);
  h.box(dark,j*.108,.065,0,.174,.076,.103);
  h.cyl(gold,shockX-x,.109,0,.103,.047,.103,12);
  h.mesh(hub);
  b.box(jade,j*.64,.58,0,.284,.105,.159);
  b.cyl(dark,shockX,.409,0,.052,.318,.052,12);
  b.cyl(brass,shockX,.516,0,.106,.062,.106,12);
  b.cyl(green,shockX,.266,0,.062,.042,.062,12);
  const link=batch();
  link.cyl(brass,0,.5,0,.047,1,.047,10);
  a.axle=link.mesh(root);
  a.arms=[];
  for(const side of [-1,1]){
    b.box(gold,j*.037,.614,side*.20,1.075,.096,.048);
    b.box(jade,x,.395,side*.379,.094,.426,.081);
    b.cyl(brass,x,.22,side*.379,.078,.135,.078,8,0,0,H);
    b.cyl(glow,x+j*.076,.22,side*.379,.032,.028,.032,6,0,0,H);
    const arm=batch();
    arm.cyl(dark,0,.5,0,.044,1,.044,8);
    arm.cyl(green,0,.292,0,.056,.527,.049,8);
    arm.cyl(gold,0,.559,0,.055,.083,.055,8);
    const bar=arm.mesh(root);
    bar.position.set(x,.22,side*.379);
    a.arms.push(bar);
  }
  const turns=[];
  for(let i=0;i<=72;i++){
    const t=i*Math.PI/6;
    turns.push(new THREE.Vector3(.083*Math.sin(t),i/72,.083*Math.cos(t)));
  }
  const coil=a.shock=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(turns),84,.018,6),
    new THREE.MeshStandardMaterial({color:0xffb52c,roughness:.31,metalness:.36}));
  coil.position.x=shockX;root.add(coil);
  moveWheel(a,0,0,0,0);
}
function motoRig(p,root,b){
  const a=root.userData;
  a.moto=true;a.steer=sub(root);a.roll=sub(a.steer);
  const wheel=batch(true),silver=0xd5ebfc;
  // Rounded shoulders and two rows of chevron tread, 320 mm section.
  wheel.ring(tire,0,0,0,.405,.119,H);
  for(const j of [-1,1]){
    wheel.ring(0x304353,.093*j,0,0,.403,.057,H);
    wheel.ring(silver,.055*j,0,0,.319,.021,H);
    wheel.ring(gold,.068*j,0,0,.34,.012,H);
    for(let i=0;i<32;i++){
      const t=i*Math.PI/16;
      wheel.box(i%2?0x304353:0x293947,.063*j,.508*Math.cos(t),.508*Math.sin(t),.141,.044,.054,t,.35*j);
      if(i%2===0)wheel.box(silver,j*.052,.185*Math.cos(t),.185*Math.sin(t),.014,.28,.012,t+.26*j);
    }
    wheel.cyl(brass,j*.11,0,0,.089,.103,.089,12,0,0,H);
    wheel.cyl(dark,j*.155,0,0,.061,.036,.061,8,0,0,H);
  }
  wheel.cyl(jade,0,0,0,.087,.146,.087,16,0,0,H);
  // Segmented rotor with actual vents between its bridges.
  for(const radius of [.114,.182])wheel.ring(silver,.126,0,0,radius,.012,H);
  for(let i=0;i<21;i++){
    const t=i*Math.PI*2/21;
    wheel.box(silver,.126,.15*Math.cos(t),.15*Math.sin(t),.016,.066,.026,t+.17);
  }
  wheel.mesh(a.roll);
  const clamp=batch(true);
  clamp.box(0xf21a22,.148,.065,.142,.084,.17,.077,-.4);
  clamp.box(gold,.189,.066,.14,.013,.092,.024,-.4);
  a.hub=clamp.mesh(a.steer);
  const crown=a.crown=sub(root),fork=batch(true),rod=batch(true);
  a.arms=[];
  for(const j of [-1,1]){
    fork.cyl(0xffb52c,j*.216,.342,0,.058,.585,.058,16);
    for(const y of [.09,.13,.5,.58])fork.cyl(y<.3?dark:brass,j*.216,y,0,.069,.037,.069,16);
    rod.cyl(silver,j*.216,.5,0,.037,1,.037,14);
    const link=batch(true);
    link.cyl(jade,0,.5,0,.037,1,.047,8);
    link.cyl(brass,0,.19,0,.053,.2,.052,8);
    const bar=link.mesh(root);bar.position.set(j*.217,.16,p.z>0?-.58:.58);
    bar.userData.x=j*.216;a.arms.push(bar);
  }
  fork.box(jade,0,.53,0,.57,.086,.119);
  fork.box(brass,0,.611,0,.54,.038,.109);fork.mesh(crown);
  b.box(dark,0,.347,p.z>0?-.4:.4,.35,.14,.84,p.z>0?-.48:.48);
  b.box(green,0,.596,0,.28,.069,.33);
  a.rod=rod.mesh(a.steer);
  moveWheel(a,0,0,0,0);
}
const shaft=new THREE.Vector3();
export function moveWheel(a,travel,load,steer,spin){
  if(a.moto){
    a.steer.position.y=travel;a.roll.rotation.x=spin;
    a.crown.rotation.y=a.steer.rotation.y=steer;
    a.rod.scale.y=Math.max(.06,.22-travel);
    for(const link of a.arms){
      shaft.set(link.userData.x,travel,0).applyAxisAngle(Y,steer).sub(link.position);
      link.scale.y=shaft.length();link.quaternion.setFromUnitVectors(Y,shaft.normalize());
    }
    return;
  }
  a.steer.position.y=a.hub.position.y=travel;
  a.steer.rotation.y=steer;a.roll.rotation.x=spin;
  // Track the turned hub cap with a telescoping ball joint.
  a.axle.position.copy(a.hub.position);
  shaft.set(.442*Math.cos(steer)-.57,0,-.442*Math.sin(steer)).multiplyScalar(a.outward);
  a.axle.scale.y=shaft.length();a.axle.quaternion.setFromUnitVectors(Y,shaft.normalize());
  for(const arm of a.arms){
    shaft.copy(a.hub.position).sub(arm.position);
    arm.scale.y=shaft.length();arm.quaternion.setFromUnitVectors(Y,shaft.normalize());
  }
  a.rod.scale.y=.26-travel;
  a.shock.position.y=travel+.126;
  a.shock.scale.y=.378-travel;
  const k=THREE.MathUtils.clamp((load-.85)*.23,0,.95);
  a.shock.material.emissive.setRGB(k*k,.56*k,.18*k*(1-k));
}

// Build an aerofoil as a closed, cambered section. The gold leading edge and
// jade upper skin share vertices along the span; the hinge line stays straight.
function blade(b,width,y,z,depth){
  const stations=[[-1,.73],[-.87,.83],[-.34,1],[.34,1],[.87,.83],[1,.73]];
  const profile=[[0,0],[.09,.059],[.38,.078],[1,.018],[1,-.029],[.22,-.047]];
  for(let j=1;j<stations.length;j++){
    const ring=([u,t])=>profile.map(([l,h])=>[u*width,y+h*t,z-(1-l)*depth*t]);
    const left=ring(stations[j-1]),right=ring(stations[j]);
    for(let i=0;i<profile.length;i++){
      const k=(i+1)%profile.length;
      const c=i===0?gold:i===1?green:i===2?jade:dark;
      b.quad(c,left[i],left[k],right[k],right[i]);
    }
    for(let k=1;k<profile.length-1;k++){
      if(j===1)b.quad(brass,left[0],left[k+1],left[k],left[0]);
      if(j===stations.length-1)b.quad(brass,right[0],right[k],right[k+1],right[0]);
    }
  }
}
function airframe(p,root,b){
  const tail=p.type==='fin',a=root.userData;
  const half=PARTS[p.type].span/2,y=tail ? .39:0,z=tail ? .175:.242;
  blade(b,half,y,z,tail ? .55:.775);
  a.flaps=[];
  for(const j of [-1,1]){
    const tip=j*half;
    b.box(brass,tip,y+.062,z-.184,.049,.205,.401,-.18);
    b.box(glow,tip,y+.164,z-.133,.054,.025,.231,-.18);
    b.cyl(gold,tip*.55,y,z,.037,.82*half,.037,8,0,0,H);
    b.box(gold,tip*.35,y+.078,z-.281,.045,.018,.39,0,-j*.43);
    b.box(glow,tip*.76,y+.073,z-.218,half*.36,.021,.038);
    for(let i=1;i<=4;i++)b.box(0xb9d2d9,tip*i/5,y+.054,z-.22,.016,.016,.381,.067);
    b.orb(j===1?0xff3811:glow,tip,y+.177,z-.18,.044,.045,.082);
    const pivot=sub(root),flap=batch(true);
    pivot.position.set(tip*.51,y,z);a.flaps.push(pivot);
    flap.box(dark,0,-.006,.112,half*.92,.066,.222);
    flap.box(green,0,.024,.109,half*.89,.028,.186);
    flap.box(gold,0,.009,.214,half*.91,.049,.035);
    for(let i=0;i<3;i++)flap.box(glow,j*(.09*i-.088),.042,.1,.028,.01,.128,0,j*.44);
    flap.mesh(pivot);
  }
  if(tail){
    b.box(dark,0,-.41,-.077,.437,.14,.847);
    b.box(jade,0,-.01,-.059,.142,.82,.487,.13);
    b.box(brass,0,-.018,-.303,.164,.835,.061,.13);
    b.box(glow,0,.01,-.205,.155,.574,.041,.13);
    const pivot=a.rudder=sub(root),rudder=batch();
    pivot.position.set(0,-.016,.213);
    rudder.box(green,0,0,.109,.114,.671,.216);
    rudder.box(gold,0,0,.212,.126,.683,.048);
    rudder.box(dark,0,0,.05,.13,.063,.15);
    rudder.mesh(pivot);
  }else{
    b.box(dark,0,-.078,-.09,.315,.181,.727);
    b.box(gold,0,.084,-.13,.231,.024,.231,0,Math.PI/4);
    b.box(dark,0,.102,-.13,.178,.023,.178,0,Math.PI/4);
    b.box(glow,0,.122,-.13,.095,.017,.095,0,Math.PI/4);
    for(const j of [-1,1]){
      const towardCenter=j*(p.x*Math.cos(yaw(p))-p.z*Math.sin(yaw(p)))<0;
      if(towardCenter&&p.y){
        b.box(jade,j*.44,-.376,0,1.17,.113,.23,0,0,-j*.58);
        b.box(brass,j*.87,-.642,0,.285,.13,.251);
      }
      for(let i=0;i<3;i++)b.box(glow,j*(.47+.129*i),.073,-.091,.055,.018,.125,0,-j*.57);
    }
  }
}

const chargedCell=0x006b47,cellGlow=0x00de88;
function battery(root,b){
  const cells=root.userData.cells=[];
  const crystal=new THREE.CylinderGeometry(.347,.337,.129,12,1,false,Math.PI/12);
  b.cyl(dark,0,-.422,0,.44,.135,.426,12);
  b.cyl(jade,0,-.335,0,.425,.07,.372,12);
  b.cyl(dark,0,0,0,.284,.74,.284,12);
  for(let i=0;i<4;i++){
    const y=(i-1.5)*.164;
    const cell=new THREE.Mesh(crystal,new THREE.MeshStandardMaterial({
      color:chargedCell,emissive:cellGlow,emissiveIntensity:1.28,roughness:.29,metalness:.12,
      flatShading:true,envMapIntensity:.35,toneMapped:false}));
    cell.position.y=y;root.add(cell);cells.push(cell);
    b.cyl(brass,0,y-.075,0,.36,.023,.36,12);
    b.cyl(gold,0,y+.071,0,.356,.012,.356,12);
  }
  for(const side of [-1,1]){
    b.cyl(gold,0,.336*side,0,.409,.044,.409,12);
    b.cyl(brass,0,.391*side,0,.425,.032,.425,12);
  }
  for(let i=0;i<4;i++){
    const t=H*(i+.5),x=Math.sin(t),z=Math.cos(t);
    b.box(dark,.366*x,0,.366*z,.071,.714,.082,0,t);
    b.box(green,.413*x,0,.413*z,.028,.552,.018,0,t);
    for(const y of [-.29,.29])b.box(gold,.381*x,y,.381*z,.096,.078,.096,0,t);
  }
  b.cyl(jade,0,.377,0,.413,.07,.374,12);
  b.cyl(dark,0,.419,0,.358,.067,.317,12);
  b.cyl(gold,0,.457,0,.202,.024,.171,8);
  b.cyl(jade,0,.473,0,.131,.02,.131,8);
  b.box(glow,0,.488,0,.114,.012,.114,0,Math.PI/4);
  for(let i=0;i<12;i++){
    const t=i*Math.PI/6;
    b.box(i%3?brass:glow,.27*Math.sin(t),.454,.27*Math.cos(t),.031,.016,.075,0,t);
  }
}

// Each batch owns its material, including the custom paint shader. Cache
// only mutable colours on the first hit. Geometry and texture maps stay put.
const finishes=new WeakMap();
export function restoreFinish(root){
  const saved=finishes.get(root);
  if(!saved)return;
  for(const {material,color,emissive} of saved){
    material.color.copy(color);
    if(emissive)material.emissive.copy(emissive);
  }
}
export function syncFinish(root,damage,flash,energy){
  const {cells}=root.userData;
  if(cells)for(const [i,cell] of cells.entries()){
    const level=THREE.MathUtils.clamp(4*energy-i,0,1),m=cell.material;
    const low=energy<=.25;
    m.color.setHex(level>0?(low?0xb74c07:chargedCell):0x102d30);
    m.emissive.setHex(low?0xff790a:cellGlow);m.emissiveIntensity=1.28*level;
  }
  if(damage<=.25&&!flash)return;
  let saved=finishes.get(root);
  if(!saved){
    saved=[];
    root.traverse(({material:m})=>{
      if(m?.color)saved.push({material:m,color:m.color.clone(),emissive:m.emissive?.clone()});
    });
    finishes.set(root,saved);
  }
  const burn=Math.max(0,(damage-.25)/.75);
  for(const {material:m} of saved){
    m.color.r*=1-.74*burn;m.color.g*=1-.92*burn;m.color.b*=1-.95*burn;
    m.color.r+=flash*.65;
    if(m.emissive){
      m.emissive.multiplyScalar(1-.85*burn);
      m.emissive.r+=1.8*flash+.033*burn;
    }
  }
}

export function makePart(p){
  const root=new THREE.Group(), b=batch(true),{box,cyl}=b;
  root.position.set(p.x,p.y,p.z);
  root.rotation.y=yaw(p);
  const a=root.userData;
  if(p.type==='frame'){
    box(dark,0,-.07,0,.986,.47,.97);
    for(const i of [-1,0,1]){
      box([0xe2903f,0xf4ac51,0xdc8034][i+1],i*.33,.217,0,.319,.18,.99);
      box(wood,.33*i,.117,0,.32,.04,.98);
    }
    for(const i of [-1,1]){
      box(wood,0,-.008,.48*i,.96,.27,.04);
      box(0xae5126,.48*i,-.008,0,.04,.27,.91);
      box(jade,0,.22,.374*i,1,.186,.105);
      box(brass,0,-.22,.49*i,1,.063,.02);
      box(gold,.49*i,-.21,0,.02,.073,1);
      box(green,.501*i,.01,0,.026,.12,.57);
      for(const j of [-1,1]){
        box(jade,.466*i,-.018,j*.375,.096,.484,.109);
        cyl(gold,.399*i,.32,j*.375,.048,.035,.044,6);
        cyl(brass,.508*i,0,j*.375,.053,.045,.05,6,0,0,H);
      }
    }
    box(brass,0,.315,0,.32,.025,.32,0,Math.PI/4);
    box(jade,0,.33,0,.23,.02,.23,0,Math.PI/4);
    box(glow,0,.343,0,.113,.012,.113,0,Math.PI/4);
    for(const side of [-1,1])box(0xb9d2d9,side*.505,-.037,0,.023,.043,.76,-.37);
  }else if(p.type==='battery'){
    battery(root,b);
  }else if(p.type==='moto_wheel'){
    motoRig(p,root,b);
  }else if(p.type==='wheel'){
    const steer=a.steer=sub(root),roll=a.roll=sub(steer);
    const w=batch(true);
    const axle=(c,x,r,h,k=20)=>w.cyl(c,x,0,0,r,h,r,k,0,0,-H);
    axle(tire,0,.455,.57);
    for(let i=0;i<16;i++){
      const t=i*Math.PI/8;
      for(const j of [-1,1]) w.box(i%2?0x304353:0x293947,j*.146,.466*Math.cos(t),.466*Math.sin(t),.303,.067,.115,t,j*.21);
    }
    for(const j of [-1,1]){
      axle(tire,.292*j,.425,.053);
      axle(0x415666,.321*j,.36,.018);
      axle(dark,.335*j,.332,.022);
      axle(brass,.347*j,.298,.022);
      axle(jade,.361*j,.253,.028);
      for(let i=0;i<8;i++){
        const t=i*Math.PI/4;
        w.box(green,j*.38,.183*Math.cos(t),.183*Math.sin(t),.04,.15,.064,t+.23);
        w.box(gold,j*.367,.276*Math.cos(t),.276*Math.sin(t),.034,.035,.037,t);
      }
      w.ring(0xb9d2d9,.389*j,0,0,.197,.02,H);
      for(let k=0;k<16;k++){
        const a=k*Math.PI/8;
        w.box(tire,.41*j,.198*Math.sin(a),.198*Math.cos(a),.008,.025,.021,-a);
      }
      axle(dark,.388*j,.154,.055,8);
      axle(glow,.419*j,.122,.02,8);
      axle(brass,.437*j,.087,.026,6);
      axle(gold,.455*j,.061,.022,6);
    }
    w.mesh(roll);
    wheelRig(p,root,b);
  }else if(p.type==='wing'||p.type==='fin'){
    airframe(p,root,b);
  }else if(p.type==='seat'){
    cyl(dark,0,p.y?-.514:-.425,0,.397,p.y ? 0.311 : 0.15,.379,8);
    cyl(brass,0,-.39,0,.401,.082,.401,8);
    box(jade,0,-.292,0,.78,.17,.76);
    box(dark,0,-.113,.32,.75,.45,.168,-.13);
    box(brass,0,.107,.343,.76,.049,.189);
    box(green,0,-.04,.42,.53,.125,.039);
    const rider=a.rider=sub(root),r=batch(true);
    rider.position.y=-.245;
    r.orb(0x156374,0,.133,0,.239,.247,.198);
    r.cyl(red,0,.292,0,.244,.105,.225,12);
    r.box(red,.19,.273,.223,.155,.07,.411,-.23,.47);
    r.orb(0x203742,0,.481,-.02,.324,.278,.311);
    r.orb(0xffac21,0,.565,-.002,.355,.297,.337);
    r.orb(ivory,0,.572,-.001,.101,.3,.344);
    r.orb(0x242b37,0,.478,-.179,.336,.187,.21);
    r.orb(0x104450,0,.468,-.197,.311,.145,.206);
    for(const i of [-1,1]){
      r.orb(glow,.112*i,.453,-.385,.025,.06,.016);
      r.cyl(brass,.333*i,.47,0,.109,.078,.109,12,0,0,H);
      r.cyl(jade,.38*i,.47,0,.076,.026,.076,12,0,0,H);
      r.orb(0x1e6b79,i*.251,.15,-.139,.092,.093,.219,0,-i*.34);
      r.orb(0x60391e,.292*i,.194,-.307,.105,.108,.099);
      cyl(brass,i*.29,-.164,-.33,.045,.385,.045,8,.21);
      cyl(glow,i*.29,.022,-.289,.06,.136,.06,10,.21);
    }
    r.box(ivory,0,.565,-.384,.145,.019,.015,0,0,.05);
    r.box(0xff6733,-.092,.255,.34,.139,.044,.48,-.32,-.23);
    r.orb(0xd5ebfc,-.127,.525,-.363,.087,.016,.016,0,.33,.15);
    r.mesh(rider);
  }else if(p.type==='thruster'){
    const nozzle=a.nozzle=sub(root);
    nozzle.rotation.x=ANGLES[p.pitch];
    if(p.pitch===2)nozzle.scale.set(1,.78,.78);
    const fan=a.fan=sub(nozzle),f=batch();
    const tube=(c,z,rad,len,top=rad)=>cyl(c,0,0,z,rad,len,top,16,H);
    for(const z of [-.46,-.414,.492])b.ring(z>0?glow:brass,0,0,z,.314,.025);
    tube(dark,-.445,.293,.025);
    tube(glow,-.463,.193,.019);
    tube(dark,0,.324,.86);
    tube(jade,-.04,.347,.738,.432);
    tube(brass,-.359,.383,.082);
    tube(gold,.318,.45,.091);
    tube(green,.391,.404,.086);
    tube(tire,.442,.353,.055);
    tube(glow,.472,.302,.022);
    tube(dark,.484,.26,.012);
    for(let i=0;i<8;i++){
      const t=i*Math.PI/4;
      box(i%2?green:brass,.389*Math.cos(t),.389*Math.sin(t),-.016,.07,.088,.539,0,.105,t);
      f.box(0x79c2ad,.154*Math.cos(t),.154*Math.sin(t),.491,.199,.07,.019,.23,0,t+.38);
    }
    f.cyl(gold,0,0,.496,.096,.037,.067,10,H);f.mesh(fan);
    b.mesh(nozzle);
    const core=new THREE.Mesh(new THREE.SphereGeometry(.082,10,8),
      new THREE.MeshStandardMaterial({color:0xffdf71,emissive:0xff7520,emissiveIntensity:2.1}));
    core.position.z=.516;nozzle.add(core);
    const flame=a.flame=new THREE.Mesh(new THREE.ConeGeometry(.29,1.64,9),
      new THREE.MeshBasicMaterial({color:0x56ffda,transparent:true,opacity : 0.76,depthWrite:false}));
    flame.rotation.x=H;flame.visible=false;flame.position.z=1.27;nozzle.add(flame);
    return root;
  }else if(p.type==='balloon'){
    cyl(jade,0,p.y?-.453:-.364,0,.264,p.y ? 0.448 : 0.27,.219,10);
    cyl(gold,0,-.261,0,.273,.086,.273,10);
    cyl(glow,0,-.141,0,.124,.173,.124,10);
    for(let i=0;i<4;i++){
      const t=i*H;
      cyl(wood,.21*Math.cos(t),.075,.21*Math.sin(t),.019,.696,.019,6);
    }
    cyl(brass,0,.319,0,.196,.135,.248);
    const bag=new THREE.SphereGeometry(.496,24,12).toNonIndexed(), colors=[];
    const vertex=new THREE.Vector3();
    for(let i=0;i<bag.attributes.position.count;i+=3){
      let x=0,z=0;
      for(let j=0;j<3;j++){
        vertex.fromBufferAttribute(bag.attributes.position,i+j);x+=vertex.x;z+=vertex.z;
      }
      const c=new THREE.Color([red,ivory,green,ivory][Math.floor((Math.atan2(z,x)+Math.PI)*6/Math.PI)%4]);
      for(let j=0;j<3;j++) colors.push(c.r,c.g,c.b);
    }
    bag.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    const bagMesh=new THREE.Mesh(bag,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.38,flatShading:true}));
    a.bag=bagMesh;bagMesh.scale.y=1.19;bagMesh.position.y=.872;bagMesh.castShadow=true;root.add(bagMesh);
    cyl(gold,0,.88,0,.501,.061,.501,24);
    cyl(brass,0,1.448,0,.144,.066,.106);
  }else if(p.type==='stabilizer'){
    cyl(dark,0,-.385,0,.44,.16,.455);
    cyl(gold,0,-.278,0,.455,.065,.39);
    cyl(jade,0,-.061,0,.385,.38,.292);
    for(let i=0;i<8;i++){
      const t=i*Math.PI/4;
      box(i%2?green:brass,.34*Math.sin(t),-.065,.34*Math.cos(t),.085,.312,.042,-.21,t);
    }
    cyl(brass,0,.127,0,.32,.064,.352);
    cyl(glow,0,.245,0,.119,.238,.088);
    const rotor=a.rotor=sub(root),r=batch();
    rotor.position.y=.302;
    for(let i=0;i<16;i++){
      const t=i*Math.PI/8;
      r.box(i%4?gold:jade,.342*Math.sin(t),0,.342*Math.cos(t),.135,.082,.092,0,t);
      if(!(i%4)) r.box(glow,.372*Math.sin(t),.053,.372*Math.cos(t),.083,.099,.182,0,t);
    }
    r.ball(glow,0,.039,0,.16,.15,.16);r.mesh(rotor,{emissive:0x14665b});
    const halo=new THREE.Mesh(new THREE.TorusGeometry(.29,.026,6,32),new THREE.MeshBasicMaterial({color:0x76ffeb}));
    halo.rotation.x=H;rotor.add(halo);
  }else if(p.type==='spring'){
    cyl(dark,0,-.403,0,.47,.134,.46,8);
    cyl(brass,0,-.32,0,.45,.058,.425,8);
    const piston=a.piston=sub(root);piston.position.y=-.302;
    const coil=batch();
    coil.cyl(jade,0,.292,0,.157,.598,.149,10);
    for(let j=0;j<2;j++) for(let i=0;i<40;i++){
      const t=i*Math.PI/8+j*Math.PI;
      coil.box(j?green:gold,.328*Math.sin(t),.028+i*.014,.328*Math.cos(t),.144,.075,.08,0,t,.106);
    }
    coil.cyl(jade,0,.622,0,.454,.119,.456,8);
    coil.cyl(gold,0,.697,0,.455,.052,.437,8);
    coil.cyl(dark,0,.734,0,.351,.034,.345,8);
    for(const j of [-1,1])coil.box(glow,j*.105,.76,0,.291,.018,.079,0,-j*.69);
    a.coil=coil.mesh(piston);
  }else{
    box(dark,0,0,.379,.87,.434,.225);
    for(const i of [-1,1]){
      cyl(dark,i*.298,0,.106,.094,.474,.094,10,H);
      for(let j=0;j<5;j++) cyl(gold,i*.298,0,-.098+j*.086,.159,.045,.159,10,H);
      box(brass,i*.421,0,-.284,.158,.57,.349);
      box(ivory,i*.405,.19,-.461,.113,.114,.036);
    }
    box(jade,0,0,-.258,.827,.484,.355);
    box(dark,0,0,-.438,.698,.239,.06);
    box(glow,0,0,-.476,.634,.078,.022);
    box(gold,0,0,-.48,.207,.207,.03,0,0,Math.PI/4);
    box(green,0,0,-.498,.119,.119,.018,0,0,Math.PI/4);
    box(dark,0,-.264,-.34,.99,.114,.27);
  }
  b.mesh(root,p.type==='frame'?finish('wood'):{});
  return root;
}
export function makeCar(plan){
  const car=new THREE.Group();
  const bike=plan.some(p=>p.type==='moto_wheel')&&plan.every(p=>p.x===0);
  for(const p of plan){
    const part=makePart(p);car.add(part);
    if(!bike)continue;
    // Slim the bodywork, preserving every editable socket and wheel pivot.
    if(p.type==='frame'){
      part.scale.set(.66,.76,1);
      const skin=batch(true);
      for(const j of [-1,1]){
        skin.box(jade,.54*j,0,0,.09,.44,.98);
        skin.box(0xd5ebfc,.59*j,.071,0,.035,.064,.96,-.2);
        skin.box(gold,.593*j,-.11,0,.039,.048,.98,-.18);
        for(let k=0;k<4;k++)skin.box(dark,.609*j,.05,k*.105-.34,.036,.17,.046,-.34);
      }
      const above=plan.find(k=>k.z===p.z&&k.y===p.y+1);
      if(above){
        const tall=above.type==='spring'?.65:.45;
        skin.box(dark,0,.29+tall*.5,0,.71,tall,.64);
        for(const j of [-1,1]){
          skin.box(brass,.397*j,.39+tall*.38,0,.082,.124,.89,.56);
          skin.box(jade,.403*j,.4+tall*.38,0,.094,.116,.89,-.56);
        }
        skin.cyl(gold,0,.27+tall,0,.52,.064,.52,12);
      }
      if(p.z===-1){
        skin.box(dark,0,.71,-.52,1.14,.48,.53,.25);
        skin.box(glow,0,.72,-.792,.88,.173,.035,.25);
        skin.box(brass,0,.89,-.781,1.07,.061,.101,.25);
      }
      skin.mesh(part);
    }
    if(p.type==='thruster'){
      part.scale.set(.69,.69,.94);
      const pipes=batch(true);
      pipes.cyl(0xb9d2d9,0,0,-.43,.201,.48,.248,10,H);
      pipes.cyl(dark,0,0,-.47,.308,.09,.308,12,H);
      for(const j of [-1,1]){
        pipes.box(dark,.35*j,0,-.29,.12,.35,.61);
        pipes.box(brass,.35*j,p.y?-.49:.49,0,.12,.71,.19);
      }
      pipes.mesh(part);
    }
    if(p.type==='battery')part.scale.set(.72,.95,.8);
    if(p.type==='spring')part.scale.set(.68,.67,.71);
    if(p.type==='stabilizer'||p.type==='bumper')part.scale.x=.76;
  }
  return car;
}
