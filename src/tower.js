import * as T from '../vendor/three.module.min.js';
import * as route from './trials.js';
import {festival,lettering} from './festival.js';
import {finish} from './finish.js';
import {batch} from './parts.js';
const PI=Math.PI,H=PI/2,ink=0x173546,emerald=0x00867a,gold=0xffae16,cream=0xfff0c2,light=0x52ffd8;
const tones=[0x217895,0xba6523,0x35738d,0x45367a,0x6453a1,0x1c929e,0x17698d,0x51428c,
  0x158a94,0xff5d0e,0x307cc4,0x3a458d,0x205e71,0xffba18];
const at=(r,x,y=0)=>r.c.clone().addScaledVector(r.r,x).addScaledVector(r.u,y).toArray();
function deck(parent,{tiles,vertices,indices},i){
  const geo=new T.BufferGeometry(),uv=[],b=batch(),lanterns=batch(),colors=[];
  const kind=i===9?'track':i===1?'wood':'steel',accent=i===13?gold:light;
  for(const {s,w,a,b:end} of tiles){
    const pad=w>=10,cube=i===10&&!pad,jump=i===3&&w<10;
    const top=pad?0x18706e:cube?[0xfb5f32,0x00b9a4,0x3474cd,0xe94d90][Math.floor(s/15)%4]:tones[i];
    for(const d of [s,s+1])for(const x of [-1,1]){
      uv.push(x*w/6,d/3);colors.push(...new T.Color(top).toArray());
    }
    const thick=cube?4:jump?1.45:.44;
    for(const sign of [-1,1]){
      const edge=w*.5*sign;
      const band=(l,r,y,c)=>b.quad(c,at(a,edge-l*sign,y),at(a,edge-r*sign,y),
        at(end,edge-r*sign,y),at(end,edge-l*sign,y));
      band(.012,.112,.02,s%6<3?cream:i===9?ink:gold);
      band(.135,.174,.022,accent);
      b.quad(pad?gold:ink,at(a,edge),at(a,edge,-thick),at(end,edge,-thick),at(end,edge));
      if(s%5===0){
        const [x,y,z]=at(a,edge+.11*sign);
        b.cyl(ink,x,y-.13,z,.105,.57,.096,6);
        lanterns.cyl(i===13?gold:light,x,y+.217,z,.079,.166,.076,8);
      }
      if(s%10===1&&w>=2.3){
        const p=at(a,.31*sign,.036);
        b.box(cream,...p,.78,.025,.142,0,-a.heading-sign*.53);
      }
    }
    if(cube||jump||pad||route.gaps.some(([x,y])=>x===s+1||y===s)){
      for(const r of [a,end])b.quad(top,at(r,-w/2),at(r,w/2),at(r,w/2,-thick),at(r,-w/2,-thick));
    }
    b.quad(ink,at(a,-w/2,-thick),at(a,w/2,-thick),at(end,w/2,-thick),at(end,-w/2,-thick));
  }
  geo.setAttribute('position',new T.BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(new T.BufferAttribute(indices,1));geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
    roughness:.44,metalness:i===1?.02:.31,...finish(kind)}));
  mesh.receiveShadow=true;parent.add(mesh);
  b.mesh(parent,{side:T.DoubleSide,metalness:.32,roughness:.38}).castShadow=false;
  lanterns.mesh(parent,{emissive:0x16a185}).castShadow=false;
}
function gate(parent,row,i){
  const b=batch(),g=new T.Group();parent.add(g);g.position.copy(row.c);g.rotation.y=-row.heading;
  if(!i)g.position.z=11.5;
  const final=i===14,h=final?11:6,w=final?8:4.32;
  for(const sign of [-1,1]){
    const x=sign*w;
    b.box(ink,x,h/2,0,.43,h,.5);b.box(emerald,x,h/2,0,.53,h*.83,.54);
    b.box(gold,x,h*.13,0,.66,.28,.72);b.box(gold,x,h*.87,0,.66,.28,.72);
    b.box(gold,x*.85,h-.44,0,.281,2.05,.44,0,0,-.77*sign);
    b.box(cream,x,h,.02,1.15,1.15,.78,0,0,PI/4);
    b.box(gold,x,h,.451,.73,.73,.1,0,0,PI/4);
  }
  b.box(ink,0,h,0,2*w,.94,.43);
  b.box(gold,0,h+.49,0,2*w+.49,.144,.46);
  b.mesh(g);
  const text=lettering(final?'云巅神殿  ·  '+route.peak+' m':(i?'CP '+i+'  ·  ':'')+route.STAGES[i],final?9:5.75,final?2:1.3);
  text.position.set(0,h,.291);g.add(text);
  const beam=new T.Mesh(new T.BoxGeometry(.1,4.9,.086),new T.MeshStandardMaterial({emissive:light,color:light}));
  beam.position.set(w,3,.32);
  const other=beam.clone();other.position.x*=-1;g.add(beam,other);
  return {material:beam.material,g};
}
function temple(parent){
  const b=batch();
  for(const j of [-1,1])for(let i=0;i<6;i++){
    const x=j*8.4,z=20-i*7;
    const h=9+2*Math.cos(i*1.5);
    b.cyl(0xfcd696,x,h*.5,z,.68,h,.54,10);
    for(const y of [0,1,h-1,h]){
      b.cyl(y===h||!y?ink:emerald,x,y,z,1,.47,.89,8);
      b.cyl(gold,x,y+.28,z,.92,.15,.89,8);
    }
    b.box(gold,x,h+1,z,.88,.88,.88,0,0,PI/4);
    b.box(light,x,h+1,z+.22,.65,.65,.65,0,0,PI/4);
    b.box(j===1?0xff5e23:0x22e7ae,x-j*.85,h-2,z,1.38,3,.085);
  }
  for(let i=0;i<4;i++)b.box([ink,emerald,gold,ink][i],0,11+i*.55,-6,21-3*i,.57,7-1.25*i);
  for(let k=0;k<5;k++){
    b.box(k%2?gold:ink,0,-.59-k*.56,-2,20-k*.74,.58,57-1.4*k);
  }
  b.cyl(0x907161,0,-8,0,3.4,12,14,8);
  for(let i=0;i<12;i++){
    const a=i*PI/6,x=8.4*Math.cos(a),z=19*Math.sin(a);
    b.cyl(emerald,x,-5.1,z,.77,5,1.35,8);
    b.cyl(gold,x,-7.34,z,.94,.26,.93,8);
    b.ball(light,x,-8.12,z,.6,1.21,.6);
  }
  for(const sign of [-1,1]){
    const x=sign*10;
    b.box(emerald,x,-.26,0,.41,.37,53);
    for(let i=0;i<5;i++)b.box(i%2?0x92edff:0x8ed7ee,x+sign*.4,-14,11+i*.74,.24,28,.81,0,0,sign*.035);
    for(let i=0;i<8;i++){
      const z=21-i*6;
      b.box(gold,sign*7.4,.036,z,.17,.043,5.7);
      b.box(cream,sign*6.9,.037,z,.36,.04,.36,0,PI/4);
    }
  }
  b.cyl(ink,0,-.18,0,5,.39,4.8,48);
  for(let j=0;j<32;j++){
    const t=j*PI/16;
    b.box(j%2?gold:cream,4.3*Math.sin(t),.028,4.3*Math.cos(t),.73,.025,.36,0,t);
  }
  const m=b.mesh(parent,{roughness:.35,metalness:.34});
  for(const radius of [5,6.2]){
    const ring=new T.Mesh(new T.TorusGeometry(radius,.096,8,48),
      new T.MeshStandardMaterial({color:gold,emissive:0xff9828,emissiveIntensity:1.22,metalness:.58,roughness:.23}));
    ring.position.set(0,7.52,-17);m.add(ring);
  }
  m.position.copy(route.gates.at(-1).c);m.rotation.y=-route.gates.at(-1).heading;
}
function machinery(parent){
  for(const h of route.logs){
    const b=batch(),row=route.section(h.s);
    if(h.box){
      b.box(0xbe6221,0,h.height/2,0,3.28,h.height,1.48);
      for(const x of [-1.45,1.45])b.box(gold,x,h.height/2,0,.11,h.height+.02,1.51);
    }else{
      b.cyl(0x8f4314,0,h.height-.24,0,.24,3.28,.24,16,0,0,H);
      for(const x of [-1.64,1.64])b.cyl(0xe7b065,x,h.height-.24,0,.226,.023,.226,14,0,0,H);
    }
    const m=b.mesh(parent,finish('wood'));m.position.copy(row.c);m.quaternion.copy(route.rotation(row));
  }
  return [...route.bridges,...route.hazards].map(h=>{
    const row=route.section(h.s),b=batch(),support=batch();
    if(h.axis){
      const color=h.axis==='roll'?0x7e5bee:h.axis==='pitch'?emerald:0x287ae7;
      b.box(color,0,0,0,h.w,.48,h.length);
      for(const x of [-1,1]){
        b.box(cream,x*(h.w/2-.12),.245,0,.135,.02,h.length);
        b.box(gold,x*h.w/2,0,0,.07,.14,h.length);
        support.box(ink,x*2,-1.1,0,.2,3.2,.44);
        support.cyl(light,x*2,.45,0,.17,.31,.17,8);
      }
      for(let j=-3;j<=3;j++)b.box(gold,0,.244,j*2,1.3,.02,.19);
    }else if(h.kind==='hammer'){
      b.orb(0xe4331d,0,0,0,1.26,1.26,1.26);
      b.cyl(ink,0,0,0,1.27,.42,1.27,20);
      b.cyl(gold,0,3,0,.136,6,.136,10);
      support.box(ink,0,7.21,0,10,.49,.49);
      for(const j of [-1,1])support.box(gold,j*4.9,3.43,0,.28,7.6,.47);
    }else if(h.kind==='sweep'){
      support.cyl(ink,-2.22,1.03,0,.38,3.3,.29);
      b.cyl(gold,0,0,0,.52,.7,.52);
      for(let j=0;j<16;j++)b.box(j%2?cream:0xff3418,j*.5-3.75,0,0,.505,.4,.42);
    }else{
      b.box(0xff3d29,0,0,0,2,2.1,.64);
      for(let j=-1;j<=1;j++)b.box(cream,0,.57*j,.33,1.95,.18,.03,0,0,.23);
      support.box(ink,0,-.21,0,8,.41,.64);
    }
    const base=support.mesh(parent);base.position.copy(row.c);base.quaternion.copy(route.rotation(row));
    return b.mesh(parent,h.axis?finish('steel'):{metalness:.42,roughness:.31});
  });
}
export function islands(parent,center,radius=190){
  const mist=batch(),rock=batch();
  for(let i=0;i<22;i++){
    const a=i*2.4+center.y*.034,d=radius*(1.12+.26*Math.sin(i*4.3)),x=d*Math.sin(a),z=d*Math.cos(a);
    const y=-32-(i%4)*29;
    for(let j=0;j<7;j++){
      const k=1-Math.abs(j-3)*.14;
      const offset=4*Math.cos(i*2+j*7);
      mist.orb(j%2?0xf3faff:0xd0e8ff,x+j*12,y+k*12+offset,z+12*Math.sin(j),22+offset,19*k+offset,24);
    }
    if(i%3)continue;
    const h=y+32;
    rock.cyl(0x9e7552,x,h-12,z,2,21,14,8);rock.cyl(0x71b94e,x,h,z,14.7,3,13,8);
    for(let j=-1;j<=1;j++){
      rock.cyl(cream,x+4*j,h+6,z,1,11+j*4,.9,8);
      rock.cyl(gold,x+4*j,h+10+j*2,z,1.3,.6,1.3,8);
    }
    for(let j=0;j<4;j++)rock.box(j%2?0x98e4ff:0xe5faff,x+j,h-22,z+13,1.05,47,1,-.048);
  }
  for(const m of [rock.mesh(parent),mist.mesh(parent,{emissive:0x334a62,roughness:1,metalness:0})]){
    m.position.copy(center);m.castShadow=m.receiveShadow=false;
  }
}
export function tower(parent){
  route.decks.forEach((data,i)=>deck(parent,data,i));
  const markers=route.gates.map((g,i)=>gate(parent,g,i));
  temple(parent);
  for(let i=0;i<4;i++)islands(parent,new T.Vector3(86,21+i*90,-26),400);
  const motion=machinery(parent),extras=festival(parent,'trials');
  return (run,camera)=>{
    extras(run,camera);
    markers.forEach(({material,g},i)=>{
      material.emissive.setHex(i<=run.checkpoint?gold:light);
      // An activated checkpoint is behind the rider. Hide its crossbar
      // while the chase camera passes through so it never fills the view.
      g.visible=i===14||i>run.checkpoint||run.car.s>route.CHECKS[i]+24;
    });
    motion.forEach((m,i)=>{
      const o=run.arena.objects[i];m.visible=!!o.active;
      if(m.visible){m.position.copy(o.rb.translation());m.quaternion.copy(o.rb.rotation());}
    });
  };
}
