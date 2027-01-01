import * as T from '../vendor/three.module.min.js';
import {batch} from './parts.js';
import {layout,brickPosition} from './interactions.js';
import {finish} from './finish.js';
const PI=Math.PI,TAU=2*PI,H=PI/2;
const gold=0xffc232,ink=0x113552,jade=0x068c8c,aqua=0x5afff6,ivory=0xfff9e2,
  orange=0xff5a1a,palette=[0xe8243c,0xffbf00,0x0082e6,0x00bf73];

function hoop(parent,r,t,color,light=color){
  const obj=new T.Mesh(new T.TorusGeometry(r,t,10,48),new T.MeshStandardMaterial({
    color,metalness:.52,roughness:.18,emissive:light,emissiveIntensity:.78}));
  parent.add(obj);return obj;
}
export function lettering(text,w=5,h=1.3,question=false){
  const canvas=document.createElement('canvas');canvas.width=question?256:768;canvas.height=192;
  const ctx=canvas.getContext('2d'),size=canvas.width;
  if(!question){
    const grad=ctx.createLinearGradient(0,0,0,192);
    grad.addColorStop(0,'#0b455f');grad.addColorStop(1,'#05283a');
    ctx.fillStyle=grad;ctx.fillRect(0,0,size,192);
    ctx.strokeStyle='#ffd45e';ctx.lineWidth=12;ctx.strokeRect(6,6,size-12,180);
    ctx.strokeStyle='rgba(121,255,222,0.42)';ctx.lineWidth=3;ctx.strokeRect(18,18,size-36,156);
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font=question?'1000 185px Arial':'900 101px Microsoft YaHei, sans-serif';
  ctx.shadowColor=question?'#ff9600':'#00d4a8';ctx.shadowBlur=16;
  ctx.fillStyle=question?'#fffec0':'#f0fffa';ctx.fillText(text,size/2,105,size-34);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:question,toneMapped:false}));
}
function item(parent){
  const box=new T.Mesh(new T.BoxGeometry(1.9,1.9,1.9),new T.MeshStandardMaterial({
    color:0x17cad6,emissive:0x07989c,emissiveIntensity:.52,metalness:.58,roughness:.12,transparent:true,opacity:.76,depthWrite:false}));
  parent.add(box);
  const heart=new T.Mesh(new T.OctahedronGeometry(.84),new T.MeshStandardMaterial({
    color:gold,emissive:0xff8410,emissiveIntensity:.95,metalness:.62,roughness:.18}));
  box.add(heart);
  const halo=hoop(parent,1.45,.045,aqua,aqua);
  halo.rotation.x=H;halo.position.y=.08;
  const trim=batch(),symbol=lettering('?',1.78,1.78,true);
  for(const x of [-.94,.94])for(const z of [-.94,.94]){
    trim.box(gold,x,0,z,.12,1.96,.12);
    trim.box(gold,x,z,0,.11,.11,1.99);
    trim.box(gold,0,x,z,1.99,.11,.11);
    for(const y of [-.94,.94])trim.ball(ivory,x,y,z,.16,.16,.16);
  }
  for(let i=0;i<4;i++){
    const q=symbol.clone();q.position.set(.97*Math.sin(i*H),0,.97*Math.cos(i*H));q.rotation.y=i*H;box.add(q);
  }
  trim.mesh(box,{metalness:.72,roughness:.2,emissive:0x864c00});
  return (o,t)=>{
    const live=o.until<=t;
    box.visible=halo.visible=live;
    box.position.y=1.68+.2*Math.sin(t*3);box.rotation.y=t*1.42;
    heart.rotation.set(t*2.1,t*3.4,0);
    halo.scale.setScalar(.94+.08*Math.sin(t*4));
  };
}
function mushroom(parent){
  const b=batch();
  b.cyl(ink,0,-.52,0,1.98,1.1,2.6,32);
  b.cyl(gold,0,-.34,0,2.52,.18,2.58,32);
  // Warm cream gill skirt beneath the crimson lacquered cap
  b.cyl(0xffeec0,0,-.15,0,2.76,.14,2.52,44);
  b.cyl(0xe62038,0,.06,0,2.88,.48,2.52,44);
  b.cyl(0xff4238,0,.30,0,2.54,.07,2.24,44);
  for(let i=0;i<10;i++){
    const a=TAU*i/10;
    b.orb(ivory,1.92*Math.sin(a),.34,1.92*Math.cos(a),.38,.07,.38);
    b.box(ivory,2.72*Math.sin(a),.04,2.72*Math.cos(a),.56,.22,.09,0,a);
  }
  const cap=b.mesh(parent,{roughness:.24,metalness:.14});
  for(const r of [.72,1.32,2.42]){
    const ring=hoop(cap,r,.056,r===1.32?gold:ivory,r===1.32?0xffa820:0xfff4c2);
    ring.rotation.x=H;ring.position.y=.35;
  }
  return (o,t)=>{
    const dt=t-o.hit,k=dt<.97?Math.sin(dt*19)*Math.exp(-4.8*dt):0;
    cap.scale.set(1+.22*k,1-.88*k,1+.22*k);cap.position.y=-.24*k;
  };
}
function fan(parent,m){
  const mount=batch(),blades=batch(),air=batch();
  mount.box(ink,0,1.86,0,1.06,6.4,2.68);
  mount.box(gold,0,1.36,0,1.16,.52,2.82);
  mount.box(jade,0,-.65,0,2.24,.68,4.24);
  mount.box(aqua,0,2.95,1.36,.32,2.6,.08);
  mount.mesh(parent,{roughness:.36,metalness:.36});
  const core=new T.Group();parent.add(core);core.position.y=4.1;core.rotation.y=-m.side*(H-.33);
  for(const [z,r,c] of [[-.72,4.24,ink],[0,4.16,jade],[.68,4.24,gold],[.86,3.84,aqua]]){
    const rim=hoop(core,r,r===3.84?.09:.25,c,c===ink?0x04191b:c);rim.position.z=z;
  }
  for(let i=0;i<8;i++){
    const a=i*PI/4;
    blades.box(i%2?0xdffaf0:0x4fd1d2,2.06*Math.sin(a),2.06*Math.cos(a),0,1.02,3.22,.27,.17,.18,-a+.16);
    blades.box(gold,3.48*Math.sin(a),3.48*Math.cos(a),0,.92,.32,.32,.17,.18,-a+.16);
  }
  blades.cyl(ink,0,0,0,.98,1.72,.82,20,H);
  blades.cyl(aqua,0,0,.92,.62,.28,.42,16,H);
  const rotor=blades.mesh(core,{metalness:.58,roughness:.2});
  const range=Math.min(m.w+3,10.5);
  const stream=new T.Group();parent.add(stream);stream.position.y=4.1;stream.rotation.y=-m.side*H;
  for(let j=0;j<15;j++){
    const a=j*2.4,r=1.08+j*.17;
    for(let i=0;i<5;i++){
      air.box(ivory,r*Math.sin(a)+.18*Math.sin(i*.89+j),r*Math.cos(a),j%4*.39+.46*i,
        .034,.092,.54,0,.32*Math.cos(i*.89+j));
    }
  }
  const strip=air.mesh(stream,{transparent:true,opacity:.58,depthWrite:false,emissive:0xa2f5ff});
  strip.castShadow=false;
  const next=strip.clone();stream.add(next);
  return (_,t)=>{
    rotor.rotation.z=t*7.44;
    for(const [j,r] of [strip,next].entries()){
      const u=(t*1.26+j*.5)%1;
      r.position.z=.85+u*(range-2.4);r.rotation.z=t*.51+j*1.7;
      r.scale.y=.76+.17*Math.sin(u*PI);
    }
  };
}
function nitro(parent){
  // Anchored bronze-and-ink twin side pylons framing the Hot Wheels plasma booster ring
  const frame=batch();
  for(const j of [-1,1]){
    frame.box(ink,j*4.18,1.2,0,.58,2.6,.72,0,0,-j*.14);
    frame.box(gold,j*4.24,.22,0,.84,.36,.92);
    frame.box(aqua,j*4.02,1.65,.34,.14,1.5,.1);
  }
  frame.mesh(parent,{roughness:.34,metalness:.46});
  const core=new T.Group();parent.add(core);core.position.y=2.64;
  for(const [r,t,c] of [[4,.25,orange],[3.66,.098,aqua],[4.34,.08,gold]]){
    const loop=hoop(core,r,t,c);
    loop.material.emissiveIntensity=1.62;
  }
  const b=batch();
  for(let i=0;i<24;i++){
    const a=i*PI/12;
    b.box(i%3?ivory:orange,4*Math.sin(a),4*Math.cos(a),.12,.32,.39,.36,0,0,-a);
  }
  const rotor=b.mesh(core,{emissive:0x9c3a04,roughness:.24,metalness:.36});
  const marks=batch();
  for(let j=0;j<4;j++)for(const sign of [-1,1])marks.box(j%2?ivory:aqua,sign*.72,0,-j*1.19,1.82,.085,.35,0,-sign*.56);
  const arrows=marks.mesh(parent,{emissive:0x44d0dc});
  return (o,t)=>{
    rotor.rotation.z=t*1.35;arrows.position.set(0,.095,3.05-t*5.4%1.19);
    core.scale.setScalar(1+.14*Math.max(0,1-3*(t-o.hit)));
  };
}
function bricks(parent,def){
  const b=batch();
  b.box(0xffffff,0,0,0,1.147,.874,.954);
  for(const x of [-.29,.29])for(const z of [-.232,.232])b.cyl(0xffffff,x,.482,z,.155,.12,.155,14);
  const mesh=b.mesh(null,{...finish('brick'),roughness:.22,metalness:.06});
  const pieces=new T.InstancedMesh(mesh.geometry,mesh.material,12),temp=new T.Object3D();
  parent.add(pieces);pieces.castShadow=pieces.receiveShadow=true;pieces.frustumCulled=false;
  for(let i=0;i<12;i++)pieces.setColorAt(i,new T.Color(palette[(i+Math.floor(i/4)*2)%4]));
  const inv=def.q.clone().invert();
  let whole=false;
  return (o,t)=>{
    pieces.visible=!o.until||!!o.blocks.length;
    if(!pieces.visible||whole&&!o.until)return;
    whole=!o.until;
    for(let i=0;i<12;i++){
      const rb=o.blocks[i];
      temp.position.copy(rb?rb.translation():brickPosition(o,i)).sub(def.p).applyQuaternion(inv);
      temp.quaternion.copy(rb?rb.rotation():o.q).premultiply(inv);
      temp.updateMatrix();pieces.setMatrixAt(i,temp.matrix);
    }
    pieces.instanceMatrix.needsUpdate=true;
  };
}
export function festival(parent,map){
  const make={item,bounce:mushroom,fan,nitro,brick:bricks};
  const groups=layout(map).map(m=>{
    const g=new T.Group();parent.add(g);g.name=m.kind+' '+m.s;
    g.position.copy(m.p);g.quaternion.copy(m.q);
    return {g,sync:make[m.kind](g,m)};
  });
  return (run,camera)=>{
    groups.forEach(({g,sync},i)=>{
      g.visible=g.position.distanceToSquared(camera.position)<240**2;
      if(g.visible)sync(run.arena.extras[i],run.arena.time);
    });
  };
}
