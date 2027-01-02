import {paint,finish} from './finish.js';
import * as THREE from '../vendor/three.module.min.js';

const automotive={wheel:true,curve:3,traction:1.5,sideGrip:1.87,frontStiffness:100,referenceGrip:1};
export const PARTS = {
  frame:    { name:'木板车架', desc:'承重拼接', mass:2.4, hp:160, size:[1,.64,1] },
  seat:     { name:'操纵杆座椅', desc:'驾驶员 150 HP', mass:3.2, hp:999, driverHp:150, size:[.9,1,.96], capacity:120, recharge:8 },
  wheel:    { ...automotive, name:'越野全地形轮', desc:'加大强通过', mass:3.8, hp:215, size:[.78,.86,.94],
    radius:.60, width:.72, restOff:.14, strokeOff:.11, kMult:1.20, gripMult:1.12, ratedKg:11.5,
    peak:198, brake:310, maxSpeed:38, watts:1.62, rolling:.011 },
  thruster: { name:'涡轮推进器', desc:'空格喷射', mass:3.0, hp:140, size:[.94,.94,.98], thrust:295, wattsPerN:.044 },
  balloon:  { name:'浮力气球', desc:'升空滑翔', mass:.95, hp:75, size:[1,1.95,1], lift:225, watts:1.55 },
  bumper:   { name:'防撞保险杠', desc:'缓冲保护', mass:3.2, hp:310, size:[1,.7,.94] },
  stabilizer:{ name:'左纳乌不倒翁', desc:'陀螺平衡', mass:3.3, hp:175, size:[.92,.98,.92], watts:.8 },
  spring:   { name:'弹射弹簧', desc:'E 键弹射', mass:2.4, hp:165, size:[.94,.95,.94], cost:12 },
  wing:     { name:'左纳乌滑翔翼', desc:'升力与滚转', mass:1.5, hp:95, size:[.98,.24,.86], area:2.6, span:2.4 },
  fin:      { name:'气动尾翼', desc:'压地与配平', mass:1.1, hp:105, size:[.86,.96,.82], area:1.12, span:1.72 },
  moto_wheel:{ name:'摩托窄胎', desc:'压弯攀登', mass:2.2, hp:165, size:[.32,.86,.99], wheel:true,
    curve:2, traction:1.85, sideGrip:2.26, frontStiffness:185, referenceGrip:1.22,
    radius:.53, width:.32, restOff:.09, strokeOff:.09, kMult:.96, gripMult:1.22, ratedKg:11,
    peak:235, brake:285, maxSpeed:38, watts:1.18, rolling:.011 },
  battery:  { name:'左纳乌电池组', desc:'扩容高续航', mass:5.2, hp:135, size:[.88,.98,.88], capacity:160, recharge:5 },
  small_wheel:{ ...automotive, name:'竞速小轮', desc:'低耗高极速', mass:1.9, hp:145, size:[.64,.74,.80],
    radius:.40, width:.62, restOff:-.10, strokeOff:-.08, kMult:.99, gripMult:1.04, ratedKg:8,
    peak:135, brake:250, maxSpeed:44, watts:.88, rolling:.005 },
  monster_wheel:{ ...automotive, name:'怪兽卡车巨轮', desc:'高扭慢速巨胎', mass:8.2, hp:320, size:[.88,.92,.96],
    radius:.88, width:.90, restOff:.44, strokeOff:.26, kMult:1.74, gripMult:1.30, ratedKg:20,
    peak:335, brake:410, maxSpeed:28, watts:3.35, rolling:.014,
    portal:{inset:1.36,drop:.35,radius:.31} },
  fire_30:  { name:'窄角精准火控', desc:'30° 低耗索敌', mass:3, hp:150, size:[.88,.86,.88],
    fcs:true, angle:30, halfRad:Math.PI/12, vAngle:45, vHalfRad:Math.PI/4, range:95, turnRate:7.5, watts:12 },
  fire_90:  { name:'广角战术火控', desc:'90° 中耗索敌', mass:4, hp:165, size:[.92,.90,.92],
    fcs:true, angle:90, halfRad:Math.PI/4, vAngle:70, vHalfRad:70*Math.PI/180, range:80, turnRate:6.2, watts:28 },
  fire_180: { name:'全向半球火控', desc:'180° 半球索敌', mass:5.2, hp:185, size:[.96,.94,.96],
    fcs:true, angle:180, halfRad:Math.PI/2, vAngle:85, vHalfRad:85*Math.PI/180, range:70, turnRate:5.4, watts:52 },
  beam:     { name:'激光龙头', desc:'超远低伤无溅射', mass:3.2, hp:130, size:[.8,.8,.96],
    weapon:true, aimAngle:90, aimHalfRad:Math.PI/4, aimVAngle:65, aimVHalfRad:65*Math.PI/180,
    range:120, dps:34, watts:36, recoil:12, shockwave:.25, muzzle:.57 },
  cannon:   { name:'加农炮', desc:'慢弹巨爆强后坐', mass:4.8, hp:175, size:[.88,.86,1],
    weapon:true, aimAngle:120, aimHalfRad:Math.PI/3, aimVAngle:72, aimVHalfRad:72*Math.PI/180,
    range:92, speed:54, damage:195, radius:5.8, splash:110, cooldown:1.75, cost:34,
    recoil:460, shockwave:2.40, blast:540, muzzle:.72 },
  flame:    { name:'火焰龙头', desc:'近战灼烧三件', mass:2.8, hp:125, size:[.86,.78,.96],
    weapon:true, aimAngle:150, aimHalfRad:5*Math.PI/12, aimVAngle:75, aimVHalfRad:75*Math.PI/180,
    range:24, halfRad:20*Math.PI/180, dps:64, watts:34, recoil:48, shockwave:.70, muzzle:.55 },
  frost:    { name:'冰霜龙头', desc:'急冻打滑 3 秒', mass:2.8, hp:125, size:[.84,.88,.96],
    weapon:true, aimAngle:150, aimHalfRad:5*Math.PI/12, aimVAngle:75, aimVHalfRad:75*Math.PI/180,
    range:34, halfRad:18*Math.PI/180, dps:16, watts:28, freeze:3, grip:.36,
    recoil:18, shockwave:.45, muzzle:.55 },
  missile:  { name:'追踪弹巢', desc:'远距追踪爆破', mass:4.4, hp:155, size:[.98,.75,1],
    weapon:true, aimAngle:180, aimHalfRad:Math.PI/2, aimVAngle:85, aimVHalfRad:85*Math.PI/180,
    range:110, speed:52, turnRate:2.5, damage:105, radius:3.6, splash:62, cooldown:1.8, cost:54,
    recoil:210, shockwave:1.35, blast:260, muzzle:.61 }
};
export const isWheel=p=>Boolean(PARTS[p.type]?.wheel);
export const PART_KEYS='1234567890-=[]UIOJKLNM';
export function wheelInfo(spec){
  return spec.name+' · 直径 '+(2*spec.radius).toFixed(2)+' m · 扭力 '+spec.peak+' N · 极速 '+
    Math.round(spec.maxSpeed*3.6)+' km/h · '+spec.mass.toFixed(1)+' kg · '+spec.watts.toFixed(2)+' W';
}
export const PITCH=['水平后喷','垂直下喷','斜下 45°','向前倒喷'];
export const ANGLES=[0,Math.PI/2,Math.PI/4,Math.PI];
export const AIM_PITCH=['水平平射','斜上 45°','垂直朝上','斜下 45°'];
export const AIM_ANGLES=[0,Math.PI/4,Math.PI/2,-Math.PI/4];
export const Y=new THREE.Vector3(0,1,0);
const X=new THREE.Vector3(1,0,0);
export const yaw=p=>-p.rot*Math.PI/2;
export const isAimed=p=>!!(PARTS[p.type].fcs||PARTS[p.type].weapon);
// The socket yaws about the chassis up axis. Elevation is about its local right axis.
export const aimQuaternion=p=>new THREE.Quaternion().setFromAxisAngle(Y,yaw(p))
  .multiply(new THREE.Quaternion().setFromAxisAngle(X,AIM_ANGLES[p.pitch]));
export const aimForward=p=>new THREE.Vector3(0,0,-1).applyQuaternion(aimQuaternion(p));
const DIRECTIONS=['前','右','后','左'];
export const facingText=p=>DIRECTIONS[p.rot]+' · '+AIM_PITCH[p.pitch];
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
// Revolve a section around the axle. The recessed spoke bed, flared
// beadlock lip and tyre shoulders have distinct depths, including the back.
const polar=(x,r,t)=>[x,r*Math.cos(t),r*Math.sin(t)];
function revolve(b,profile,count=36){
  for(let i=0;i<count;i++){
    const t=i*2*Math.PI/count,u=(i+1)*2*Math.PI/count;
    for(let k=1;k<profile.length;k++){
      const [x,r]=profile[k-1],[y,s,c]=profile[k];
      b.quad(c,polar(x,r,t),polar(x,r,u),polar(y,s,u),polar(y,s,t));
    }
  }
}
// Closed, tapered tread blocks. Interpolating the chevrons in polar space
// keeps even the tips of the shoulder lugs on the nominal rolling radius.
function lug(b,side,x0,x1,r0,r1,t,sweep,span,c){
  const point=(x,r,a)=>polar(x*side,r,t+a*side);
  const layer=(r,h)=>[point(x0,r,-h),point(x0,r,h),point(x1,r,sweep+h),point(x1,r,sweep-h)];
  const lo=layer(r0,span*.58),hi=layer(r1,span*.46);
  b.quad(c,...hi);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    b.quad(i%2?tire:0x293947,lo[i],lo[j],hi[j],hi[i]);
  }
}
function tireMesh(type,roll){
  const {radius:r,width}=PARTS[type],half=width/2,w=batch(true);
  const race=type==='small_wheel',heavy=type==='monster_wheel';
  const rim=r*(race?.76:heavy?.49:.56),belt=r*(race?.973:heavy?.845:.89);
  const silver=0xb9d2d9,steel=0x415666;
  const sidewall=[[0,belt],[half*.83,belt,tire],[half*.96,belt*.966,0x293947],
    [half,belt*.9,tire],[half,belt*.82,0x293947],[half*.96,rim*1.06,tire],
    [half*.94,rim,steel],[half*.93,rim*.89,brass],[half*.87,rim*.85,gold],
    [half*.55,rim*.78,steel],[half*.49,rim*.72,dark],[half*.49,0,0x14232e]];
  const count=race?36:heavy?16:20;
  for(const j of [-1,1]){
    // Reversing the profile on the left also reverses the vertex normals.
    const profile=sidewall.map(([x,y,c],i)=>[j*x,y,j>0?c:sidewall[i+1]?.[2]]);
    revolve(w,j>0?profile:profile.reverse(),count*2);
    for(let i=0;i<count;i++){
      const t=2*Math.PI*i/count,c=i%2?0x304353:0x293947;
      if(heavy){
        // Twin halves meet at the raised centre ridge. Staggered secondary
        // teeth wrap over the shoulder, leaving deep open mud channels.
        lug(w,j,0,.23,belt-.03,r,t,-j*.119,.157,c);
        lug(w,j,.228,half,belt-.058,r-.012,t-.119,-j*.155,.157,c);
        lug(w,j,.31,half+.012,belt-.09,r-.069,t+.012,-j*.086,.089,0x304353);
      }else if(race){
        lug(w,j,.012,.13,belt-.012,r,t,0,.165,0x293947);
        lug(w,j,.151,.28,belt-.024,r-.003,t,-j*.12,.147,c);
      }else{
        lug(w,j,.006,.158,belt-.016,r,t,-j*.054,.208,c);
        lug(w,j,.152,.365,belt-.045,r-.006,t+.112,-j*.096,.18,0x304353);
      }
    }
    const outer=j*half;
    const cap=(color,depth,rad,len,k=16)=>w.cyl(color,outer*depth,0,0,rad,len,rad,k,0,0,H);
    // Recessed brake rotor and alternating forged spokes.
    cap(steel,.523,rim*.68,.025,28);
    cap(dark,.573,rim*.55,.023,24);
    const spokes=race?10:heavy?6:8;
    for(let i=0;i<spokes;i++){
      const t=i*2*Math.PI/spokes;
      const rib=(c,x,d,depth,length,width,lean=0)=>w.box(c,...polar(outer*x,rim*d,t),depth,rim*length,rim*width,t+lean);
      rib(heavy?steel:jade,.708,.555,half*.35,.69,heavy?.28:.154);
      rib(race?gold:green,.895,.556,.025,.63,race?.066:.105,.15*j);
      if(race)rib(glow,.914,.57,.021,.58,.039,-.21*j);
      if(heavy)rib(brass,.923,.685,.022,.17,.197);
      rib(silver,.963,.342,.064,.096,.095);
    }
    // Brass beadlock and individual steel hex bolts around the lip.
    w.ring(heavy?brass:gold,outer*.961,0,0,rim*.948,rim*(heavy?.078:.045),H);
    w.ring(race?glow:jade,outer*.966,0,0,rim*.872,rim*.031,H);
    const bolts=heavy?20:12;
    for(let i=0;i<bolts;i++){
      const t=i*2*Math.PI/bolts;
      w.cyl(heavy?silver:brass,...polar(outer*1.026,rim*.948,t),rim*.047,.032,rim*.047,6,0,0,H);
      if(heavy)w.box(0x304353,...polar(outer,belt*.81,t),.026,.109,.061,t+.28);
    }
    cap(brass,.84,rim*.309,.087,spokes);
    cap(jade,.93,rim*.239,.071,12);
    cap(glow,.995,rim*.155,.045,8);
    if(race)w.ring(gold,outer,0,0,belt*.877,.006,H);
  }
  w.mesh(roll);
}

// Upright, steering knuckle and two pivoted control arms. All distances
// are socket-local metres. The fork clears the tyre even at the bump stop.
function wheelRig(p,root,b){
  const lateral=Math.round(p.x*Math.cos(yaw(p))-p.z*Math.sin(yaw(p)));
  const a=root.userData,s=PARTS[p.type],j=lateral<0?-1:1;
  const heavy=!!s.portal,race=p.type==='small_wheel',r=s.radius;
  const x=j*(s.width/2+(heavy?.285:race?.14:.21));
  const gauge=heavy?1.28:race?.77:1,span=.72*r;
  const roof=2*r-.46-s.restOff+s.strokeOff+.091;
  const hinge=roof*.37,shockX=x+j*.17*gauge;
  a.outward=j;a.stub=s.width*.5;
  a.steer=sub(root);a.roll=sub(a.steer);tireMesh(p.type,a.roll);
  const hub=a.hub=sub(root),h=batch(true);
  hub.position.x=x;
  const cap=(c,d,size,w)=>h.cyl(c,j*d*gauge,0,0,size*gauge,w*gauge,size*gauge,12,0,0,H);
  cap(dark,0,.146,.112);cap(brass,.063,.123,.044);
  cap(jade,.094,.096,.04);cap(glow,.118,.067,.015);
  cap(gold,.128,.035,.014);
  const link=batch(true);
  link.cyl(0x415666,0,.5,0,.057*gauge,1,.057*gauge,12);
  link.cyl(brass,0,.48,0,.067*gauge,.32,.067*gauge,12);
  a.axle=link.mesh(root);
  // Top yoke is braced back to the adjacent frame cell.
  const mount=heavy?.67:.49;
  b.box(dark,-j*mount,roof/2,0,.1,roof,.29);
  b.box(brass,-j*mount,.13,0,.122,.082,.34);
  b.box(jade,(x-j*mount)/2,roof,0,Math.abs(x)+mount+.09,.078*gauge,.36);
  b.box(dark,x,roof,0,.14*gauge,.093*gauge,span*2+.065);
  for(const side of [-1,1]){
    b.box(gold,(x-j*mount)/2,roof+.02,side*.165,Math.abs(x)+mount+.08,.081*gauge,.036);
    b.box(glow,x,roof+.058*gauge,side*span*.52,.086,.015,span*.45);
    if(heavy){
      // Folded fender over the twin shock towers. Leave the entire leading
      // face of the chevrons exposed. The red lamps face the rear.
      const z=side*.365;
      b.box(dark,j*.045,roof-.029,z,1.36,.094,.402,side*.19);
      b.box(jade,j*.054,roof+.024,z,1.26,.052,.382,side*.19);
      b.box(brass,j*.051,roof-.023,side*.554,1.34,.083,.058,side*.19);
      b.box(dark,j*.036,roof-.095,side*.51,.706,.128,.121,side*.19);
      for(const dx of [-.215,0,.215]){
        b.box(side<0?ivory:red,dx,roof-.092,side*.585,.159,.072,.046,side*.19);
        b.box(dark,dx,roof+.058,z,.128,.017,.213,side*.19,0,-.29*j);
      }
      b.box(jade,-j*mount,roof*.58,side*.189,.12,.93,.081,side*.399);
      b.box(brass,-j*mount,roof*.76,0,.155,.05,.51);
      b.box(dark,x,roof-.131,side*.544,.154,.26,.128,-side*.6);
      b.cyl(brass,x,roof,side*span,.12,.144,.12,8,0,0,H);
      b.cyl(0xb9d2d9,x+j*.086,roof,side*span,.071,.035,.071,6,0,0,H);
    }
  }
  if(heavy){
    b.box(dark,0,roof+.056,0,.673,.067,.294);
    for(const dx of [-.2,0,.2])b.box(glow,dx,roof+.094,0,.14,.018,.09,0,Math.PI/4);
    b.box(jade,-j*.562,.06,0,.34,.27,.36);
  }
  a.arms=[];
  for(const side of [-1,1]){
    const z=side*span;
    b.box(jade,x,(roof+hinge)/2,z,.098*gauge,roof-hinge,.086*gauge);
    b.cyl(brass,x,hinge,z,.078*gauge,.14*gauge,.078*gauge,8,0,0,H);
    b.cyl(glow,x+j*.079*gauge,hinge,z,.034*gauge,.024,.034*gauge,6,0,0,H);
    const arm=batch(true);
    arm.cyl(dark,0,.5,0,.043*gauge,1,.043*gauge,8);
    arm.cyl(green,0,.293,0,.056*gauge,.46,.047*gauge,8);
    arm.cyl(gold,0,.56,0,.058*gauge,.09,.058*gauge,8);
    const bar=arm.mesh(root);
    bar.position.set(x,hinge,z);a.arms.push(bar);
  }
  a.shocks=[];
  const turns=race?5:heavy?9:7,points=[];
  for(let i=0;i<=turns*12;i++){
    const t=i*Math.PI/6;
    points.push(new THREE.Vector3(.083*gauge*Math.sin(t),i/(turns*12),.083*gauge*Math.cos(t)));
  }
  const helix=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),turns*14,.017*gauge,7);
  const alloy=new THREE.MeshStandardMaterial({color:race?0x40eec9:0xffb52c,roughness:.29,metalness:.46});
  const top=roof-.094*gauge,foot=.114*gauge;
  for(const side of heavy?[-1,1]:[0]){
    const z=side*.202,dx=shockX-x;
    h.box(dark,dx*.5,.044,z*.5,Math.abs(dx)+.06,.073*gauge,Math.abs(z)+.094);
    h.cyl(gold,dx,foot-.035,z,.098*gauge,.073,.098*gauge,12);
    b.box(jade,x+dx*.5,roof,z,Math.abs(dx)+.111,.094*gauge,.149);
    b.cyl(brass,shockX,top+.028,z,.112*gauge,.065,.112*gauge,12);
    // Chrome piston slides into a fixed armoured sleeve at the top.
    const sleeve=top*.48;
    b.cyl(dark,shockX,top-sleeve/2,z,.052*gauge,sleeve,.052*gauge,12);
    if(heavy){
      b.cyl(jade,shockX,top-.177,z,.086,.305,.086,16);
      for(const y of [.047,.297])b.cyl(brass,shockX,top-y,z,.102,.05,.102,16);
      b.cyl(glow,shockX,top-.255,z,.09,.027,.09,16);
    }
    for(const y of [top-sleeve,top-.06])b.cyl(green,shockX,y,z,.064*gauge,.035,.064*gauge,12);
    const piston=batch(true);
    piston.cyl(0xe8f6e3,0,.5,0,.033*gauge,1,.033*gauge,10);
    const rod=piston.mesh(hub);
    rod.position.set(dx,foot,z);
    const coil=new THREE.Mesh(helix,alloy);
    root.add(coil);coil.position.set(shockX,0,z);coil.castShadow=true;
    a.shocks.push({coil,rod,top,foot});
  }
  if(heavy&&Math.abs(lateral)>=2){
    // The stepped gear housing and driven inboard roller share the wheel's
    // vertical travel. The roller's lower tangent matches the beam probe.
    const {inset,drop,radius}=s.portal;
    const bridge=a.bridge=sub(root),housing=batch(true),drum=batch(true);
    const inner=-j*(s.width/2+.13);
    housing.cyl(0x415666,inner,-drop/2,0,.122,drop,.13,10);
    for(const y of [0,-drop])housing.cyl(brass,inner,y,0,.146,.135,.146,10,0,0,H);
    housing.cyl(dark,inner/2,0,0,.076,Math.abs(inner),.076,10,0,0,H);
    housing.cyl(jade,(inner-j*inset)/2,-drop,0,.107,inset-Math.abs(inner),.107,10,0,0,H);
    housing.mesh(bridge);
    drum.cyl(tire,0,0,0,radius,.34,radius,24,0,0,H);
    for(const sign of [-1,1]){
      drum.cyl(brass,.17*sign,0,0,.205,.038,.205,12,0,0,H);
      drum.cyl(dark,.196*sign,0,0,.126,.031,.126,8,0,0,H);
    }
    for(let i=0;i<12;i++)drum.box(0x415666,...polar(0,radius-.012,i*Math.PI/6),.326,.024,.045,i*Math.PI/6);
    a.drum=drum.mesh(bridge);a.drum.position.set(-j*inset,-drop,0);
    a.gear=r/radius;
  }
  h.mesh(hub);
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
  a.axle.position.copy(a.hub.position);
  shaft.set(a.outward*a.stub,travel,0).applyAxisAngle(Y,steer).sub(a.axle.position);
  a.axle.scale.y=shaft.length();a.axle.quaternion.setFromUnitVectors(Y,shaft.normalize());
  for(const arm of a.arms){
    shaft.copy(a.hub.position).sub(arm.position);
    arm.scale.y=shaft.length();arm.quaternion.setFromUnitVectors(Y,shaft.normalize());
  }
  const k=THREE.MathUtils.clamp((load-.85)*.23,0,.95);
  for(const {coil,rod,top,foot} of a.shocks){
    coil.position.y=travel+foot;
    coil.scale.y=rod.scale.y=top-coil.position.y;
    coil.material.emissive.setRGB(k*k,.56*k,.18*k*(1-k));
  }
  if(a.bridge){a.bridge.position.y=travel;a.drum.rotation.x=spin*a.gear;}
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

// All eight attachments share a socket and two bearings. The sculptures
// and the energy lens rotate independently of the bolted lower pedestal.
function ordnance({type,pitch},root,b){
  const s=PARTS[type],a=root.userData;
  // Leave the foot flat. Both gimbal axes follow the inclined mounting plate.
  const plate=sub(root);
  plate.rotation.x=AIM_ANGLES[pitch];
  const turret=a.turret=sub(plate),barrel=a.barrel=sub(turret),muzzle=a.muzzle=sub(barrel);
  muzzle.position.z=-(s.muzzle??.48);
  if(type==='missile')muzzle.position.x=-.235;
  const cradle=batch(true),head=batch(true),light=batch();
  const ice=0xb7f5ff,copper=0xc45125,slate=0x305669;
  const lens=type==='frost'?0x70dfff:type==='flame'?0xff7332:type==='cannon'?0xffb52a:glow;
  b.cyl(dark,0,-.406,0,.396,.13,.366,12);
  b.cyl(brass,0,-.333,0,.35,.045,.35,12);
  b.cyl(jade,0,-.273,0,.282,.085,.271,12);
  b.cyl(glow,0,-.224,0,.256,.022,.256,12);
  for(let i=0;i<8;i++){
    const t=i*Math.PI/4;
    b.box(i%2?gold:jade,.382*Math.sin(t),-.41,.382*Math.cos(t),.08,.06,.022,0,t);
  }
  cradle.cyl(dark,0,-.176,0,.26,.099,.21,8);
  for(const j of [-1,1]){
    cradle.box(jade,.305*j,-.158,.04,.089,.34,.16,0,0,-.32*j);
    for(const [depth,r,c] of [[.34,.131,brass],[.376,.094,dark],[.397,.048,gold]])
      cradle.cyl(c,depth*j,0,0,r,.047,r,8,0,0,H);
  }
  const tube=(c,z,r,len,t=r)=>head.cyl(c,0,0,z,r,len,t,12,H);
  // Raised sight and split, forward-pointing chevron, readable from behind
  // and above even on the nearly spherical hemisphere scanner.
  const sight=s.fcs?.39:type==='missile'?.315:.34;
  head.box(dark,0,sight-.06,-.19,.095,.18,.17);
  head.box(brass,0,sight,-.21,.28,.045,.24);
  for(const j of [-1,1]){
    light.box(s.fcs?glow:gold,j*.057,sight+.028,-.215,.05,.028,.18,0,j*.66);
    head.box(gold,j*.148,sight+.025,-.3,.032,.109,.042);
  }
  light.box(lens,0,sight+.059,-.336,.047,.105,.035);
  if(s.fcs){
    const narrow=s.angle===30,dome=s.angle===180;
    if(dome){
      head.cyl(dark,0,-.091,0,.342,.184,.369,12);
      head.orb(0x168197,0,.033,0,.352,.32,.352);
      head.cyl(gold,0,.031,0,.383,.043,.383,16);
      const rim=new THREE.Mesh(new THREE.TorusGeometry(.445,.024,6,40),
        new THREE.MeshStandardMaterial({color:gold,metalness:.52,roughness:.28,emissive:0x643008}));
      rim.rotation.x=H+.19;rim.position.y=.155;barrel.add(rim);
      for(let i=0;i<8;i++){
        const t=i*Math.PI/4;
        head.cyl(i%2?brass:gold,.322*Math.sin(t),.15,.322*Math.cos(t),.054,i%2?.22:.36,.006,4);
        light.ball(glow,.44*Math.sin(t),.155-.083*Math.cos(t),.44*Math.cos(t),.036,.056,.036);
      }
      light.ball(glow,0,.35,0,.082,.109,.082);
    }else{
      head.ball(jade,0,.042,.012,narrow?.269:.458,.322,narrow?.478:.364);
      tube(dark,.269,narrow?.168:.208,.133);tube(gold,.333,.125,.033);
      for(const j of [-1,1]){
        if(narrow){
          head.box(gold,.307*j,.136,.089,.074,.349,.166,.52,0,-j*.52);
          head.box(brass,.169*j,.122,-.229,.134,.121,.442,.19,0,j*.31);
        }else{
          head.box(green,.215*j,.11,-.153,.324,.214,.283,.12,-j*.38,-j*.18);
          head.cyl(brass,.322*j,.24,.015,.106,.39,.055,6,.56,0,-j*.34);
          head.ball(gold,.384*j,.407,.107,.067,.081,.071);
          head.box(gold,.217*j,-.129,-.221,.209,.052,.149,0,-j*.51,j*.28);
        }
      }
    }
    const radius=narrow?.132:dome?.114:.183;
    tube(brass,-.312,radius*1.35,.147);tube(gold,-.386,radius*1.18,.056);
    tube(dark,-.427,radius,.047);
    light.orb(glow,0,0,-.455,radius*.78,radius*.74,.046);
    head.box(dark,0,0,-.499,radius*.42,radius*.42,.016,0,0,.785);
  }else if(type==='cannon'){
    tube(dark,.173,.306,.54,.265);
    const breech=batch(true);
    breech.cyl(jade,0,0,.316,.326,.091,.326,12,H);
    breech.cyl(brass,0,0,.38,.305,.052,.305,12,H);
    breech.mesh(barrel);
    for(const z of [.37,.23,.149])light.cyl(lens,0,0,z,.31,.035,.31,16,H);
    tube(slate,-.267,.232,.773,.258);
    for(const z of [-.62,-.51,-.21,-.052])tube(z===-.62?gold:brass,z,.271,.062);
    tube(dark,-.664,.224,.059);tube(0x071f24,-.698,.15,.022);
    head.ring(copper,0,0,-.712,.126,.022);
    for(let i=0;i<6;i++){
      const t=i*Math.PI/3;
      head.box(jade,.244*Math.sin(t),.244*Math.cos(t),-.36,.086,.038,.244,0,0,-t);
    }
  }else if(type==='missile'){
    head.box(jade,0,0,.04,.873,.336,.724);
    for(const j of [-1,1]){
      const x=j*.235;
      for(const [z,r,w,c] of [[.014,.263,.862,dark],[.35,.275,.085,brass],[-.34,.275,.102,gold],[-.425,.205,.068,slate]])
        head.cyl(c,x,0,z,r,w,r,6,H);
      head.cyl(jade,x,0,-.461,.136,.13,.165,8,H);
      light.cyl(glow,x,0,-.546,.016,.155,.135,8,H);
      for(let i=0;i<3;i++)head.box(i?brass:glow,x,.25,.1*i-.08,.123,.023,.045);
    }
  }else{
    const cold=type==='frost',hot=type==='flame',skin=cold?ice:hot?copper:jade;
    head.ball(skin,0,.044,.12,.348,.309,.343);
    tube(dark,-.158,.222,.46);tube(skin,-.367,.256,.121,.202);
    head.ring(hot?gold:brass,0,0,-.441,.207,.035);
    tube(dark,-.45,.184,.082);
    light.ball(lens,0,0,-.488,.148,.146,.092);
    for(const j of [-1,1]){
      head.box(skin,j*.194,.135,-.226,.158,.173,.456,-.13,j*.16,-j*.4);
      head.box(dark,j*.224,.147,-.266,.153,.078,.247,.12,-j*.43,-j*.31);
      light.box(lens,j*.272,.154,-.286,.109,.035,.187,.12,-j*.43,-j*.31);
      head.box(cold?slate:brass,j*.198,-.15,-.197,.108,.113,.458,-.11,j*.08,j*.23);
      head.cyl(cold?ice:ivory,j*.205,-.181,-.4,.009,.204,.057,5,.27,0,-j*.18);
      head.cyl(cold?ice:gold,j*.195,.274,.166,.106,.39,.009,5,.85,0,-j*.33);
      if(hot)head.cyl(copper,j*.148,.158,-.409,.101,.18,.072,7,1.19,-j*.24);
    }
    for(let i=-1;i<=1;i++)head.cyl(cold?ice:green,i*.127,.277,-.05,.079,cold?.365:.19,.006,4,.43,0,-i*.47);
    head.box(gold,0,.24,-.278,.123,.054,.123,0,.785);
  }
  // Recoil moves the barrel assembly along its own axis. The launch socket
  // stays at the exact pre-recoil transform used by the ballistic solver.
  const slide=s.speed?(a.breech=sub(barrel)):barrel;
  cradle.mesh(turret);head.mesh(slide);
  a.core=light.mesh(slide,{emissive:lens,emissiveIntensity:.74,toneMapped:false});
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
export function syncFinish(root,damage,flash,energy,frost=0){
  const {cells}=root.userData;
  if(cells)for(const [i,cell] of cells.entries()){
    const level=THREE.MathUtils.clamp(4*energy-i,0,1),m=cell.material;
    const low=energy<=.25;
    m.color.setHex(level>0?(low?0xb74c07:chargedCell):0x102d30);
    m.emissive.setHex(low?0xff790a:cellGlow);m.emissiveIntensity=1.28*level;
  }
  if(damage<=.25&&!flash&&!frost)return;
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
    const white=flash**3;
    m.color.addScalar(white*.88);
    if(m.emissive){
      m.emissive.multiplyScalar(1-.85*burn);
      m.emissive.addScalar(white*2.4);
      m.emissive.r+=.65*flash+.033*burn;
      if(frost){
        const r=Math.min(1,frost*3);
        m.color.r*=1-.54*r;m.emissive.g+=.22*r;m.emissive.b+=.56*r;
      }
    }
  }
}

export function makePart(p){
  const root=new THREE.Group(), b=batch(true),{box,cyl}=b;
  root.position.set(p.x,p.y,p.z);
  root.rotation.y=yaw(p);
  const a=root.userData;
  if(isAimed(p)){
    ordnance(p,root,b);
  }else if(p.type==='frame'){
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
  }else if(isWheel(p)){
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
// Static display uses a lightly compressed balanced suspension. Adjust
// travel for the small gap between tread tips on a stationary wheel.
export function displayWheel(rig,spec){
  const depth=.88+spec.restOff;
  rig.treadY??=new THREE.Box3().setFromObject(rig.roll,true).min.y;
  moveWheel(rig,-rig.treadY-depth,1,0,0);
  return depth;
}
export function displayCar(car,plan,floor){
  let height=.51;
  for(const [i,p] of plan.entries()){
    if(!isWheel(p))continue;
    const depth=displayWheel(car.children[i].userData,PARTS[p.type]);
    height=Math.max(height,depth-p.y);
  }
  car.position.y=floor+height;
}
// Short bridges join the battery and the two adjacent equipment sockets
// when the battery itself replaces the central motorcycle frame.
function bikeCradle(root,p,plan){
  const brace=batch(true);
  for(const end of [-1,1]){
    if(!plan.some(q=>q.y===p.y-1&&q.z===p.z+end))continue;
    for(const j of [-1,1]){
      const x=j*.336;
      brace.box(dark,x,-.8,end*.67,.104,.152,1.35);
      brace.box(jade,x,-.927,end*.73,.083,.09,1.3,-end*.31);
      brace.box(brass,x,-.818,end*1.41,.112,.13,.49,end*.37);
      brace.box(glow,x,-.715,end*.56,.044,.02,.84);
      for(const z of [.25,1.13]){
        brace.cyl(brass,x,-.803,end*z,.123,.144,.123,8,0,0,H);
        brace.cyl(dark,x+j*.085,-.803,end*z,.071,.052,.071,6,0,0,H);
      }
    }
    brace.box(green,0,-.81,end*1.23,.74,.086,.13);
  }
  brace.mesh(root);
}
export function makeCar(plan){
  const car=new THREE.Group();
  const bike=plan.some(p=>p.type==='moto_wheel')&&plan.every(p=>p.x===0);
  for(const p of plan){
    const part=makePart(p);car.add(part);
    if(!bike)continue;
    if(p.type==='seat'&&!p.rot&&plan.some(q=>q.type==='battery'&&q.y===p.y-1&&q.z===p.z))
      bikeCradle(part,p,plan);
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
