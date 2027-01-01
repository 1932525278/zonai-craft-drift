import * as T from '../vendor/three.module.min.js';
import {batch} from './parts.js';
import {layout,brickPosition} from './interactions.js';
import {finish} from './finish.js';
const PI=Math.PI,TAU=2*PI,H=PI/2;
const gold=0xffbd27,ink=0x103556,jade=0x058889,aqua=0x4ffff4,ivory=0xfff8df,
  orange=0xff5618,palette=[0xe62139,0xffbc00,0x007add,0x00bb6f];
function hoop(parent,r,t,color,light=color){
  const obj=new T.Mesh(new T.TorusGeometry(r,t,8,48),new T.MeshStandardMaterial({
    color,metalness:.42,roughness:.22,emissive:light,emissiveIntensity:.7}));
  parent.add(obj);return obj;
}
export function lettering(text,w=5,h=1.3,question=false){
  const canvas=document.createElement('canvas');canvas.width=question?256:768;canvas.height=192;
  const ctx=canvas.getContext('2d'),size=canvas.width;
  if(!question){
    ctx.fillStyle='#073951';ctx.fillRect(0,0,size,192);
    ctx.strokeStyle='#ffcf51';ctx.lineWidth=12;ctx.strokeRect(6,6,size-12,180);
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font=question?'1000 185px Arial':'900 101px Microsoft YaHei, sans-serif';
  ctx.shadowColor=question?'#ff8c00':'#00ab86';ctx.shadowBlur=14;
  ctx.fillStyle=question?'#fffca8':'#edfffa';ctx.fillText(text,size/2,105,size-34);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:question,toneMapped:false}));
}
function item(parent){
  const box=new T.Mesh(new T.BoxGeometry(1.88,1.88,1.88),new T.MeshStandardMaterial({
    color:0x11bac7,emissive:0x058786,emissiveIntensity:.43,metalness:.5,roughness:.17,transparent:true,opacity:.72,depthWrite:false}));
  parent.add(box);
  const heart=new T.Mesh(new T.OctahedronGeometry(.81),new T.MeshStandardMaterial({color:gold,emissive:0xf5720a}));
  box.add(heart);
  const trim=batch(),symbol=lettering('?',1.76,1.76,true);
  for(const x of [-.93,.93])for(const z of [-.93,.93]){
    trim.box(gold,x,0,z,.113,1.93,.113);
    trim.box(gold,x,z,0,.105,.105,1.97);
    trim.box(gold,0,x,z,1.97,.105,.105);
    for(const y of [-.93,.93])trim.ball(ivory,x,y,z,.149,.149,.149);
  }
  for(let i=0;i<4;i++){
    const q=symbol.clone();q.position.set(.956*Math.sin(i*H),0,.956*Math.cos(i*H));q.rotation.y=i*H;box.add(q);
  }
  trim.mesh(box,{metalness:.61,roughness:.25,emissive:0x774500});
  return (o,t)=>{box.visible=o.until<=t;box.position.y=1.65+.18*Math.sin(t*3);box.rotation.y=t*1.42;heart.rotation.set(t*2,t*3.4,0);};
}
function mushroom(parent){
  const b=batch();
  b.cyl(ink,0,-.52,0,1.98,1.1,2.6,32);b.cyl(gold,0,-.35,0,2.49,.17,2.56,32);
  b.cyl(0xe32438,0,.043,0,2.84,.45,2.52,44);
  b.cyl(0xff3838,0,.274,0,2.53,.047,2.31,44);
  for(let i=0;i<10;i++){
    const a=TAU*i/10;
    b.orb(ivory,1.94*Math.sin(a),.31,1.94*Math.cos(a),.365,.058,.365);
    b.box(ivory,2.69*Math.sin(a),.026,2.69*Math.cos(a),.54,.213,.087,0,a);
  }
  const cap=b.mesh(parent,{roughness:.31});
  for(const r of [.72,1.3,2.39]){
    const ring=hoop(cap,r,.053,r===1.3?gold:ivory);ring.rotation.x=H;ring.position.y=.32;
  }
  return (o,t)=>{
    const dt=t-o.hit,k=dt<.97?Math.sin(dt*19)*Math.exp(-4.8*dt):0;
    cap.scale.set(1+.22*k,1-.88*k,1+.22*k);cap.position.y=-.24*k;
  };
}
function fan(parent,m){
  const mount=batch(),blades=batch(),air=batch();
  mount.box(ink,0,1.86,0,1,6.4,2.6);
  mount.box(gold,0,1.36,0,1.09,.48,2.72);
  mount.box(jade,0,-.65,0,2.14,.64,4.12);
  mount.mesh(parent);
  const core=new T.Group();parent.add(core);core.position.y=4.1;core.rotation.y=-m.side*(H-.33);
  for(const [z,r,c] of [[-.7,4.2,ink],[0,4.14,jade],[.68,4.2,gold],[.85,3.84,aqua]]){
    const rim=hoop(core,r,r===3.84?.08:.24,c,c===ink?0x04191b:c);rim.position.z=z;
  }
  for(let i=0;i<8;i++){
    const a=i*PI/4;
    blades.box(i%2?0xd6f4e8:0x57cbcd,2.06*Math.sin(a),2.06*Math.cos(a),0,1.01,3.21,.27,.17,.18,-a+.16);
    blades.box(gold,3.48*Math.sin(a),3.48*Math.cos(a),0,.9,.31,.32,.17,.18,-a+.16);
  }
  blades.cyl(ink,0,0,0,.97,1.7,.82,20,H);
  blades.cyl(aqua,0,0,.9,.6,.26,.42,16,H);
  const rotor=blades.mesh(core,{metalness:.52,roughness:.23});
  const range=Math.min(m.w+3,10.5);
  const stream=new T.Group();parent.add(stream);stream.position.y=4.1;stream.rotation.y=-m.side*H;
  for(let j=0;j<13;j++){
    const a=j*2.4,r=1.14+j*.18;
    for(let i=0;i<5;i++){
      air.box(ivory,r*Math.sin(a)+.18*Math.sin(i*.89+j),r*Math.cos(a),j%4*.39+.46*i,
        .03,.083,.49,0,.32*Math.cos(i*.89+j));
    }
  }
  const strip=air.mesh(stream,{transparent:true,opacity:.55,depthWrite:false,emissive:0x96efff});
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
  const core=new T.Group();parent.add(core);core.position.y=2.64;
  for(const [r,t,c] of [[4,.24,orange],[3.67,.093,aqua],[4.32,.072,gold]]){
    const loop=hoop(core,r,t,c);
    loop.material.emissiveIntensity=1.48;
  }
  const b=batch();
  for(let i=0;i<24;i++){
    const a=i*PI/12;
    b.box(i%3?ivory:orange,4*Math.sin(a),4*Math.cos(a),.12,.31,.37,.35,0,0,-a);
  }
  const rotor=b.mesh(core,{emissive:0x893405});
  const marks=batch();
  for(let j=0;j<4;j++)for(const sign of [-1,1])marks.box(j%2?ivory:aqua,sign*.72,0,-j*1.19,1.77,.08,.33,0,-sign*.56);
  const arrows=marks.mesh(parent,{emissive:0x35afba});
  return (o,t)=>{
    rotor.rotation.z=t*1.2;arrows.position.set(0,.09,3.05-t*5%1.19);
    core.scale.setScalar(1+.13*Math.max(0,1-3*(t-o.hit)));
  };
}
function bricks(parent,def){
  const b=batch();
  b.box(0xffffff,0,0,0,1.147,.874,.954);
  for(const x of [-.29,.29])for(const z of [-.232,.232])b.cyl(0xffffff,x,.482,z,.15,.115,.15,12);
  const mesh=b.mesh(null,{...finish('brick'),roughness:.29,metalness:.04});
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
