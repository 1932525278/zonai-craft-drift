import * as T from '../vendor/three.module.min.js';
import * as route from './trials.js';
import {festival,lettering} from './festival.js';
import {finish} from './finish.js';
import {batch} from './parts.js';
const PI=Math.PI,H=PI/2,ink=0x163547,emerald=0x008b7e,gold=0xffb824,cream=0xfff4cf,light=0x5affde;
const tones=[0x227894,0xb86628,0x33708a,0x45387a,0x61529e,0x1d909b,0x19688a,0x4f418a,
  0x178894,0xee5e18,0x2e78be,0x39458c,0x1f5f72,0xf6b420];
const at=(r,x,y=0)=>r.c.clone().addScaledVector(r.r,x).addScaledVector(r.u,y).toArray();

function deck(parent,{tiles,vertices,indices},i){
  const geo=new T.BufferGeometry(),uv=[],b=batch(),lanterns=batch(),colors=[];
  const kind=i===9?'track':i===1?'wood':i===13||i===0?'stone':'steel';
  const accent=i===13?gold:light;
  for(const {s,w,a,b:end} of tiles){
    const pad=w>=10,cube=i===10&&!pad,jump=i===3&&w<10;
    const top=pad?0x186f6d:cube?[0xf66035,0x00b6a2,0x3372c9,0xe64d8f][Math.floor(s/15)%4]:tones[i];
    for(const d of [s,s+1])for(const x of [-1,1]){
      uv.push(x*w/6,d/3);colors.push(...new T.Color(top).toArray());
    }
    const thick=cube?4:jump?1.45:.48;
    for(const sign of [-1,1]){
      const edge=w*.5*sign;
      const band=(l,r,y,c)=>b.quad(c,at(a,edge-l*sign,y),at(a,edge-r*sign,y),
        at(end,edge-r*sign,y),at(end,edge-l*sign,y));
      band(.012,.118,.022,s%6<3?cream:i===9?ink:gold);
      band(.14,.182,.024,accent);
      b.quad(pad?gold:ink,at(a,edge),at(a,edge,-thick),at(end,edge,-thick),at(end,edge));
      // Sculpted Zonai stone-bronze lantern posts & golden wind-chime brackets
      if(s%5===0){
        const [x,y,z]=at(a,edge+.12*sign);
        b.cyl(ink,x,y-.12,z,.11,.6,.1,6);
        b.cyl(gold,x,y+.14,z,.13,.06,.13,6);
        lanterns.cyl(i===13?gold:light,x,y+.25,z,.085,.18,.082,8);
        b.cyl(ink,x,y+.36,z,.12,.06,.04,6);
      }
      if(s%10===1&&w>=2.3){
        const p=at(a,.31*sign,.036);
        b.box(cream,...p,.78,.025,.142,0,-a.heading-sign*.53);
      }
    }
    // Engineered under-deck Zonai golden spine truss & cross-ribs on narrow skyways
    if(!pad&&!cube&&!jump){
      b.quad(gold,at(a,-.14,-thick-.02),at(a,.14,-thick-.02),at(end,.14,-thick-.02),at(end,-.14,-thick-.02));
      if(s%4===0){
        const [cx,cy,cz]=at(a,0,-thick-.38);
        b.box(ink,cx,cy,cz,w+.24,.22,.22,0,-a.heading);
        b.box(gold,cx,cy-.22,cz,.28,.44,.28,0,-a.heading);
        if(s%12===0){
          // Monumental diagonal tension struts descending into the clouds
          for(const sign of [-1,1]){
            const [px,py,pz]=at(a,sign*(w*.42),-thick-.75);
            b.box(emerald,px,py,pz,.16,1.3,.16,0,-a.heading,sign*.42);
          }
        }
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
    roughness:i===1?.56:.40,metalness:i===1?.04:kind==='stone'?.16:.36,...finish(kind)}));
  mesh.receiveShadow=true;parent.add(mesh);
  b.mesh(parent,{side:T.DoubleSide,metalness:.38,roughness:.34}).castShadow=false;
  lanterns.mesh(parent,{emissive:i===13?0xff9d18:0x18b89a,emissiveIntensity:1.15}).castShadow=false;
}

function gate(parent,row,i){
  const b=batch(),g=new T.Group();parent.add(g);g.position.copy(row.c);g.rotation.y=-row.heading;
  if(!i)g.position.z=11.5;
  const final=i===14,h=final?11.5:6.2,w=final?8.2:4.36;
  for(const sign of [-1,1]){
    const x=sign*w;
    b.box(ink,x,h/2,0,.46,h,.54);b.box(emerald,x,h/2,0,.56,h*.83,.58);
    b.box(gold,x,h*.13,0,.7,.3,.76);b.box(gold,x,h*.87,0,.7,.3,.76);
    b.box(gold,x*.85,h-.44,0,.28,2.08,.44,0,0,-.77*sign);
    b.box(cream,x,h,.02,1.18,1.18,.8,0,0,PI/4);
    b.box(gold,x,h,.46,.76,.76,.1,0,0,PI/4);
    // Hanging ceremonial silk banners on checkpoint gates
    b.box(final?0xff5a22:emerald,x-sign*.72,h*.66,0,.54,1.9,.06);
    b.box(gold,x-sign*.72,h*.66-.96,0,.58,.12,.08);
  }
  b.box(ink,0,h,0,2*w,.98,.46);
  b.box(gold,0,h+.52,0,2*w+.56,.18,.5);
  b.mesh(g,{roughness:.34,metalness:.38});
  const text=lettering(final?'云巅神殿  ·  '+route.peak+' m':(i?'CP '+i+'  ·  ':'')+route.STAGES[i],final?9.2:5.75,final?2:1.3);
  text.position.set(0,h,.32);g.add(text);
  const beam=new T.Mesh(new T.BoxGeometry(.12,5.1,.1),new T.MeshStandardMaterial({emissive:light,color:light,emissiveIntensity:1.2}));
  beam.position.set(w,3,.34);
  const other=beam.clone();other.position.x*=-1;g.add(beam,other);
  return {material:beam.material,g};
}

// Iconic 342 m Celestial Summit Sanctuary with rotating golden Astrolabe Halos & radiant sky spire
function temple(parent){
  const b=batch();
  for(const j of [-1,1])for(let i=0;i<6;i++){
    const x=j*8.4,z=20-i*7;
    const h=9.2+2*Math.cos(i*1.5);
    b.cyl(0xfce0a6,x,h*.5,z,.7,h,.56,12);
    for(const y of [0,1,h-1,h]){
      b.cyl(y===h||!y?ink:emerald,x,y,z,1.04,.48,.92,8);
      b.cyl(gold,x,y+.28,z,.96,.16,.92,8);
    }
    b.box(gold,x,h+1.05,z,.92,.92,.92,0,0,PI/4);
    b.box(light,x,h+1.05,z+.24,.66,.66,.66,0,0,PI/4);
    b.box(j===1?0xff5b24:0x1fe6ae,x-j*.88,h-2.1,z,1.42,3.2,.09);
    b.box(gold,x-j*.88,h-3.7,z,1.48,.16,.11);
  }
  for(let i=0;i<4;i++)b.box([ink,emerald,gold,ink][i],0,11.2+i*.58,-6,21.4-3*i,.6,7.2-1.25*i);
  for(let k=0;k<5;k++){
    b.box(k%2?gold:ink,0,-.59-k*.56,-2,20.2-k*.74,.58,57-1.4*k);
  }
  b.cyl(0x88695a,0,-8.2,0,3.4,12.4,14.2,8);
  for(let i=0;i<12;i++){
    const a=i*PI/6,x=8.4*Math.cos(a),z=19*Math.sin(a);
    b.cyl(emerald,x,-5.1,z,.78,5,1.38,8);
    b.cyl(gold,x,-7.34,z,.96,.28,.95,8);
    b.ball(light,x,-8.15,z,.62,1.24,.62);
  }
  for(const sign of [-1,1]){
    const x=sign*10;
    b.box(emerald,x,-.26,0,.44,.38,53);
    // Cascading sky waterfalls flowing off both sides of the Celestial Summit Temple
    for(let i=0;i<5;i++)b.box(i%2?0x9ef0ff:0xe0fbff,x+sign*.42,-15,11+i*.74,.26,30,.84,0,0,sign*.035);
    for(let i=0;i<8;i++){
      const z=21-i*6;
      b.box(gold,sign*7.4,.038,z,.19,.045,5.7);
      b.box(cream,sign*6.9,.039,z,.38,.042,.38,0,PI/4);
    }
  }
  b.cyl(ink,0,-.18,0,5.15,.39,4.9,48);
  for(let j=0;j<32;j++){
    const t=j*PI/16;
    b.box(j%2?gold:cream,4.35*Math.sin(t),.03,4.35*Math.cos(t),.74,.028,.37,0,t);
  }
  const m=b.mesh(parent,{roughness:.32,metalness:.38,...finish('stone')});
  const rings=[];
  for(const [radius,tube,col,emi] of [[5.1,.11,gold,0xffa226],[6.45,.085,light,0x25ffd4],[7.6,.07,gold,0xffb832]]){
    const ring=new T.Mesh(new T.TorusGeometry(radius,tube,10,56),
      new T.MeshStandardMaterial({color:col,emissive:emi,emissiveIntensity:1.35,metalness:.66,roughness:.2}));
    ring.position.set(0,7.7,-17);m.add(ring);rings.push(ring);
  }
  // Radiant celestial light pillar ascending from the sanctuary core
  const spire=new T.Mesh(
    new T.CylinderGeometry(.55,2.4,54,16,1,true),
    new T.MeshBasicMaterial({color:0xfff0b2,transparent:true,opacity:.14,side:T.DoubleSide,depthWrite:false})
  );
  spire.position.set(0,27,-17);m.add(spire);
  m.position.copy(route.gates.at(-1).c);m.rotation.y=-route.gates.at(-1).heading;
  return t=>{
    rings[0].rotation.z=t*.36;rings[0].rotation.y=Math.sin(t*.25)*.35;
    rings[1].rotation.x=t*.42;rings[1].rotation.z=-t*.28;
    rings[2].rotation.y=-t*.22;
    spire.material.opacity=.12+.04*Math.sin(t*2.2);
  };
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
      const color=h.axis==='roll'?0x7c58ec:h.axis==='pitch'?emerald:0x287ae7;
      b.box(color,0,0,0,h.w,.48,h.length);
      for(const x of [-1,1]){
        b.box(cream,x*(h.w/2-.12),.245,0,.135,.02,h.length);
        b.box(gold,x*h.w/2,0,0,.07,.14,h.length);
        support.box(ink,x*2,-1.1,0,.22,3.2,.44);
        support.cyl(light,x*2,.45,0,.18,.32,.18,8);
      }
      for(let j=-3;j<=3;j++)b.box(gold,0,.244,j*2,1.3,.02,.19);
    }else if(h.kind==='hammer'){
      b.orb(0xe4331d,0,0,0,1.26,1.26,1.26);
      b.cyl(ink,0,0,0,1.27,.42,1.27,20);
      b.cyl(gold,0,3,0,.14,6,.14,10);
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
    const base=support.mesh(parent,{roughness:.36,metalness:.36});base.position.copy(row.c);base.quaternion.copy(route.rotation(row));
    return b.mesh(parent,h.axis?finish('steel'):{metalness:.46,roughness:.28});
  });
}

// Sculpted floating Zonai sanctuary islands + warm-top / cool-bottom volumetric-style clouds
export function islands(parent,center,radius=190){
  const mist=batch(),rock=batch(),glow=batch();
  for(let i=0;i<24;i++){
    const a=i*2.4+center.y*.034,d=radius*(1.1+.26*Math.sin(i*4.3)),x=d*Math.sin(a),z=d*Math.cos(a);
    const y=-30-(i%4)*28;
    for(let j=0;j<6;j++){
      const k=1-Math.abs(j-2.5)*.14;
      const offset=4*Math.cos(i*2+j*7);
      const cx=x+j*12,cy=y+k*12+offset,cz=z+12*Math.sin(j);
      const rx=22+offset,ry=18*k+offset,rz=24;
      mist.orb(0xc4dcf8,cx,cy-ry*.24,cz,rx*1.04,ry*.66,rz*1.04);
      mist.orb(0xfff9ee,cx,cy+ry*.22,cz,rx*.96,ry*.78,rz*.96);
    }
    if(i%3)continue;
    const h=y+32;
    // Layered floating cliff sanctuary with ginkgo foliage, carved temple archway & cascading waterfall
    rock.cyl(0x705249,x,h-17,z,1.8,14,9.5,8);
    rock.cyl(0x9e7454,x,h-8,z,8.5,10,14.2,8);
    rock.cyl(0xd2a478,x,h-2.2,z,14.5,2.6,14.9,8);
    rock.cyl(i%2?0x72be4c:0x86cc4e,x,h+.4,z,15.2,2.6,13.6,8);
    for(let j=-1;j<=1;j+=2){
      rock.cyl(cream,x+4.6*j,h+6.4,z,1.05,11.5,.95,8);
      rock.cyl(gold,x+4.6*j,h+11.8,z,1.4,.7,1.4,8);
    }
    rock.box(ink,x,h+12.8,z,13.2,1.6,2.8);
    rock.box(gold,x,h+13.8,z,13.8,.6,3.1);
    // Golden ginkgo trees flanking the floating shrine
    for(const side of [-8.8,8.8]){
      rock.cyl(0x6e4124,x+side,h+4.2,z-2,.7,5.2,.5,6);
      rock.orb(0xffbe38,x+side,h+7.5,z-2,3.4,2.3,3.4);
      rock.orb(0xffe16e,x+side+1,h+8.6,z-1.2,2.2,1.6,2.2);
    }
    glow.box(light,x,h+7,z,1.8,3.2,1.8,PI/4,PI/4,0);
    for(let j=0;j<4;j++)glow.box(j%2?0x94ecff:0xe8fdff,x-1.5+j,h-22,z+13.5,1.1,48,1.05,-.048);
  }
  for(const m of [
    rock.mesh(parent,{roughness:.52,metalness:.14}),
    mist.mesh(parent,{emissive:0x425870,roughness:1,metalness:0}),
    glow.mesh(parent,{emissive:0x44c8e6,roughness:.2,metalness:.1})
  ]){
    m.position.copy(center);m.castShadow=m.receiveShadow=false;
  }
}

export function tower(parent){
  route.decks.forEach((data,i)=>deck(parent,data,i));
  const markers=route.gates.map((g,i)=>gate(parent,g,i));
  const animateTemple=temple(parent);
  for(let i=0;i<4;i++)islands(parent,new T.Vector3(86,21+i*90,-26),400);
  const motion=machinery(parent),extras=festival(parent,'trials');
  return (run,camera,t=run.time)=>{
    extras(run,camera);
    animateTemple(t);
    markers.forEach(({material,g},i)=>{
      material.emissive.setHex(i<=run.checkpoint?gold:light);
      g.visible=i===14||i>run.checkpoint||run.car.s>route.CHECKS[i]+24;
    });
    motion.forEach((m,i)=>{
      const o=run.arena.objects[i];m.visible=!!o.active;
      if(m.visible){m.position.copy(o.rb.translation());m.quaternion.copy(o.rb.rotation());}
    });
  };
}
