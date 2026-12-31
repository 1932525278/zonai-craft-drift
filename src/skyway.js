import * as T from '../vendor/three.module.min.js';
import {batch} from './parts.js';
import {at,section,surfaces,lip,gates,COINS,BRIDGES,BARRIERS,HAZARDS,pads,LOOP,LOOP_END} from './track.js';
import {hazardPose,ARM,PLANK,BALL_RADIUS} from './arena.js';
const V=T.Vector3,PI=Math.PI,TAU=PI*2;
const ink=0x183950,teal=0x008d96,mint=0x3bffd3,gold=0xffbb26,amber=0xff6b21,white=0xfffae5,purple=0x7144dc;
const rainbow=[0xff4347,0xff8221,0xffbd19,0x13c294,0x0096ce,0x664ede,0xae49d3];
function surface(parent,data,color){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(data.vertices,3));
  g.setIndex(new T.BufferAttribute(data.indices,1));
  g.computeVertexNormals();
  const m=new T.Mesh(g,new T.MeshLambertMaterial({color,side:T.DoubleSide}));
  m.receiveShadow=true;parent.add(m);return m;
}
function ribbons(parent,display){
  const extras=[],colors=[];
  function face(color,...p){
    const c=new T.Color(color);
    for(const j of [0,1,2,0,2,3]){
      extras.push(p[j].x,p[j].y,p[j].z);colors.push(c.r,c.g,c.b);
    }
  }
  for(const shape of surfaces){
    const {kind,rows,width,x}=shape.strip;
    if(display&&kind!=='loop')continue;
    const loop=kind==='loop',wall=kind==='wall',golden=kind==='gold',thin=golden||kind==='side';
    const start=rows[0].s;
    const accent=wall?purple:golden?gold:start<109?amber:start<311?teal:start<460?gold:start<750?amber:start<980?purple:teal;
    surface(parent,shape,golden?0xffc02c:loop?0x37336a:wall?0x5544ad:start<12?0x278e99:0x27778f);
    const subdiv=wall||loop?12:1;
    for(let i=0;i<rows.length-1;i++){
      const a=rows[i],b=rows[i+1],mid=(a.s+b.s)/2;
      const stripe=Math.floor(mid/2),color=loop?rainbow[Math.floor((mid-LOOP)/4)%7]:accent;
      // Linear interpolation on the very same triangles keeps the painted
      // graphics flush even through the bank, crest and inverted section.
      const pt=(l,t,h=.028)=>{
        const u=T.MathUtils.clamp(((l-x)/width+.5)*subdiv,0,subdiv);
        const k=Math.min(Math.floor(u),subdiv-1),v=u-k;
        const j=i*(subdiv+1)+k;
        const read=index=>new V().fromArray(shape.vertices,index*3);
        const p=read(j).multiplyScalar(1-Math.max(v,t));
        p.addScaledVector(read(j+subdiv+2),Math.min(v,t));
        p.addScaledVector(read(v>=t?j+1:j+subdiv+1),Math.abs(v-t));
        return p.addScaledVector(a.u,h);
      };
      function paint(c,l,r,h=.025){
        face(c,pt(l,0,h),pt(r,0,h),pt(r,1,h),pt(l,1,h));
      }
      for(const sign of [-1,1]){
        const edge=x+sign*width/2;
        const band=(c,l,r,h)=>paint(c,edge-sign*l,edge-sign*r,h);
        const curb=thin ? 0.22:.58;
        const flag=wall||start>=630&&start<750?stripe%2?ink:gold:stripe%2?white:color;
        band(flag,0,curb);band(ink,curb,curb+.11);
        band(color,curb+.11,curb+(thin ? 0.25:1.23));
        if(!thin)band(white,curb+1.33,curb+1.45);
        for(const [top,bottom,c] of [[.01,-.29,color],[-.29,-1.06,ink],[-1.06,-1.24,stripe%3?color:white]]){
          face(c,pt(edge,0,top),pt(edge,1,top),pt(edge,1,bottom),pt(edge,0,bottom));
        }
        if(!thin&&!loop&&stripe%4<2)paint(0x8fdce0,sign*3.54,sign*3.64);
        if(loop){
          for(let j=0;j<4;j++)band(j===0?white:color,2.14+j*1.25,2.14+(j+1)*1.25,.04);
        }
      }
      if(!thin&&stripe%4<2&&!loop&&kind!=='finish')paint(white,-.1,.1);
      if((mid>=7&&mid<9||mid>=1139&&mid<1143)&&!display){
        for(let k=-10;k<10;k++)paint((k+stripe)%2?ink:white,k,k+1,.07);
      }
      const pad=pads.find(o=>Math.abs(mid-o.s)<o.length*.5);
      if(pad){
        paint(ink,-9,9,.08);
        for(const j of [-1,1]){
          paint(mint,j*8.5,j*8.9,.095);
          paint(teal,j*8.14,j*8.5,.095);
        }
      }
    }
  }
  function arrow(s,x,w,c,height){
    for(const j of [-1,1]){
      const point=(d,dx)=>at(section(s+d),x+j*dx,height);
      face(c,point(-.15,0),point(-1.32,w),point(-.38,w),point(.79,0));
    }
  }
  if(!display){
    surface(parent,lip,gold);
    for(const pad of pads)for(let i=-1;i<=1;i++)for(const x of [-5.36,0,5.36])
      arrow(pad.s+i*2.53,x,2.49,i===1?white:mint,.13);
    for(const s of [15,19,68,71,118,128,155,161,292,298,401,405,593,601,634,639,761,765,1084,1088,1130,1135]){
      arrow(s,0,2.65,gold,.09);
    }
    for(let s=462;s<586;s+=5)arrow(s,0,2.22,white,.13);
  }
  for(let s=LOOP+2;s<LOOP_END-2;s+=4.5)arrow(s,0,2.15,white,.126);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(extras,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
  const graphics=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  graphics.receiveShadow=true;parent.add(graphics);
}
function tag(text,w=7){
  const label=document.createElement('canvas');label.width=768;label.height=192;
  const c=label.getContext('2d');
  c.fillStyle='#063d46';c.fillRect(0,0,768,192);
  c.lineWidth=11;c.strokeStyle='#ffcf49';c.strokeRect(7,7,754,178);
  c.fillStyle='#fff9db';c.textAlign='center';c.font='900 111px Microsoft YaHei, sans-serif';c.fillText(text,384,137,719);
  const map=new T.CanvasTexture(label);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(new T.PlaneGeometry(w,w/4),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
}
function arch(parent,row,i){
  const g=new T.Group(),b=batch();g.position.copy(row.c);g.rotation.y=-row.heading;parent.add(g);
  const finish=i===7,w=finish?16:row.s===775?7.35:9.25,h=finish?12:9;
  const light=new T.MeshBasicMaterial({color:mint,transparent:true,opacity:.78,depthWrite:false});
  const beam=new T.MeshBasicMaterial({color:mint,transparent:true,opacity:.18,depthWrite:false});
  for(const sign of [-1,1]){
    const x=sign*w;
    b.box(ink,x,4,0,.94,h+2,1.15);
    b.box(teal,x,h-.8,0,1.52,2.46,1.48);
    for(const y of [.36,1.85,h-2,h+.3])b.box(gold,x,y,0,1.76,.31,1.62);
    b.box(ink,x-sign*1.52,h-1.34,0,.69,4.44,.91,0,0,-sign*PI/4);
    b.box(gold,x,h+1.4,0,1.78,1.78,1.18,0,0,PI/4);
    b.box(teal,x,h+1.4,.21,1.22,1.22,1.19,0,0,PI/4);
    const post=new T.Mesh(new T.BoxGeometry(.51,h+5,.32),light);
    post.position.set(x,(h+5)/2,.72);g.add(post);
    const glow=new T.Mesh(new T.CylinderGeometry(.31,1.47,39,10),beam);
    glow.position.set(x,19.5,0);g.add(glow);
    if(finish)for(let j=0;j<5;j++)b.box(rainbow[j],x+sign*(2+j*1.5),4,0,1.2,13-j*1.57,1.4,0,0,-sign*.12);
  }
  b.box(ink,0,h,0,w*2+.84,.98,1.01);
  b.box(gold,0,h+.55,0,w*2+1.64,.19,1.1);
  for(let k=-7;k<=7;k++)b.box(finish?rainbow[(k+7)%7]:k%2?teal:mint,k*w/8,h,.55,w/8-.11,.47,.14);
  b.mesh(g);
  const text=tag(finish?'终点  7 / 7':i?'CP  '+i+' / 7':'云端发车台',finish?11:7.6);
  text.position.set(0,h+.08,.79);g.add(text);
  return {beam,light};
}
function machinery(parent){
  const still=batch();
  const hazards=HAZARDS.map((h,i)=>{
    const b=batch(),{pivot,q}=hazardPose(h,0);
    if(h.x){
      b.box(0xf13f3a,0,0,0,...ARM.map(x=>2*x));
      for(let j=-8;j<=8;j+=2)b.box(white,j,0,0,.83,1.16,1.18);
      for(const j of [-1,1])b.box(ink,j*8.66,0,0,.5,1.18,1.2);
      b.cyl(ink,0,.12,0,1.11,1.52,1.11,12);b.cyl(gold,0,.87,0,.9,.25);
      b.cyl(0xff353b,0,1.06,0,.58,.18);
      still.cyl(ink,h.x,71.24,-h.s,.98,.54);
    }else{
      const center=section(h.s).c;
      for(const j of [-1,1]){
        still.box(ink,j*10,76.25,center.z,.86,13.3,1.07);
        for(let t=0;t<6;t++)still.box(gold,j*10,72+t*1.7,center.z,.91,.76,1.12);
      }
      still.box(ink,0,82.45,center.z,21,1.24,1.11);
      still.box(amber,0,82.44,center.z+.57,19,.44,.14);
      b.cyl(ink,0,5.34,0,.24,7.62);
      for(let j=0;j<7;j++)b.cyl(gold,0,2.52+j,0,.255,.55);
      b.orb(0xff362c,0,0,0,2.18,2.18,2.18);
      b.cyl(ink,0,0,0,2.195,.7,2.195,20);
      for(let j=0;j<12;j++){
        const a=j*PI/6;
        b.box(gold,Math.sin(a)*2.18,0,Math.cos(a)*2.18,.59,.69,.08,0,a,.35);
      }
      b.cyl(gold,0,9.05,0,.81,1.9,.81,12,PI/2);
    }
    const m=b.mesh(parent);m.position.copy(pivot);m.quaternion.copy(q);return m;
  });
  const planks=BRIDGES.map(s=>{
    const b=batch(),[w,h,d]=PLANK;
    b.box(ink,0,-.12,0,w*2,h*2-.24,d*2);
    b.box(teal,0,h-.12,0,w*2,.24,d*2);
    for(const j of [-1,1]){
      b.box(gold,j*(w-.95),h,0,.21,.023,2*d);
      for(let z=-17;z<18;z+=2)b.box(z%4===1||z%4===-3?ink:gold,j*(w-.38),h,z,.74,.028,2);
      b.box(amber,0,h,j*(d-.49),w*2,.02,.98);
      still.cyl(ink,8.52*j,70.42,-s,.2,6,2.45,3);
      still.cyl(gold,8.42*j,70.43,-s,1.14,1.34,1.14,12,0,0,PI/2);
    }
    for(let j=-4;j<=4;j++)b.box(white,0,h+.014,j*3.86,.2,.01,1.75);
    const m=b.mesh(parent);m.position.set(0,71-h,-s);return m;
  });
  const balls=rainbow.map(color=>{
    const b=batch(),r=BALL_RADIUS;
    b.orb(color,0,0,0,r,r,r);
    b.cyl(white,0,0,0,r+.01,.37,r+.01,20);
    for(let i=0;i<3;i++)b.cyl(ink,Math.cos(i*TAU/3)*.34,1.825,Math.sin(i*TAU/3)*.34,.153,.061,.153,8);
    return b.mesh(parent,{flatShading:true});
  });
  for(const [start,end,side] of BARRIERS){
    for(let s=start;s<end;s+=2)for(const j of [-1,1]){
      const row=section(s+1),p=at(row,side*j,-.37);
      still.box(s%4?gold:ink,...p.toArray(),.54,1.46,1.92,0,-row.heading);
    }
  }
  still.mesh(parent);
  return {hazards,planks,balls};
}
function clouds(parent){
  let seed=137;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const low=batch(),land=batch(),haze=batch();
  for(let i=0;i<255;i++){
    const x=rnd()*1100-340,z=190-rnd()*1100,y=6+22*rnd();
    for(let j=0;j<5;j++)low.ball(0xfffdf7,x+17*j,y+(j===2?6:0),z+9*rnd(),25+14*rnd(),10+10*rnd(),30+rnd()*24);
    if(i%2)continue;
    const h=75+rnd()*62;
    if(x>-70&&x<73||z>-610&&z<-460)continue;
    if(i%6===0){
      const r=6+rnd()*15;
      land.cyl(0x9d6960,x,h-r*.67,z,.24*r,r*1.34,r,7);land.cyl(0xc9976f,x,h,z,r,.25*r,r*1.04,7);
      land.cyl(0x82cd58,x,h+.15*r,z,1.07*r,.13*r,r,7);
      for(let j=0;j<6;j++){
        const xx=x+(rnd()-.5)*r,zz=z+(rnd()-.5)*r;
        land.cyl(0x2c9959,xx,h+r*.42,zz,.14*r,.5*r,.01,7);
      }
    }else if(i%4===0){
      const color=rainbow[i%7];
      land.orb(color,x,h,z,4.7,5.9,4.7);land.cyl(white,x,h,z,4.72,1.22,4.72,18);
      land.cyl(ink,x,h-5,z,1.65,1.42,2.8);land.cyl(gold,x,h-7.51,z,1.08,1.57,1.32,8);
      for(const j of [-1,1])land.cyl(ink,x+j,h-6,z,.086,2);
    }else{
      for(let j=0;j<6;j++)haze.ball(0xfffefa,x+j*8,h+5*rnd(),z,10,7+rnd()*8,12);
    }
  }
  for(const m of [low.mesh(parent,{emissive:0x687b88}),haze.mesh(parent,{emissive:0x868993}),land.mesh(parent)]){
    m.receiveShadow=m.castShadow=false;
  }
}
export function skyway(parent){
  ribbons(parent,false);clouds(parent);
  const markers=gates.map((g,i)=>arch(parent,i===7?section(1141):i===0?section(-11):g,i));
  const podium=batch(),center=section(1154).c;
  podium.cyl(ink,0,-.07,0,3.84,.16,3.84,48);
  podium.cyl(gold,0,-.054,0,3.65,.148,3.65,48);
  podium.cyl(teal,0,-.046,0,3.28,.15,3.28,48);
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    podium.box(i%2?white:gold,Math.sin(a)*3,.033,Math.cos(a)*3,.28,.02,.28,0,a+PI/4);
  }
  for(const j of [-1,1]){
    for(let k=0;k<5;k++){
      const x=8-k*3.8,z=j*14;
      podium.cyl(ink,x,2.7,z,.082,5.4,.082,8);
      podium.box(rainbow[k],x,4.5,z,.08,1.82,1.5);
      podium.box(gold,x,3.68,z,.095,.19,1.58);
      podium.box(white,x,4.57,z,.11,.75,.75,PI/4);
    }
  }
  podium.mesh(parent).position.copy(center);
  const machines=machinery(parent);
  const coins=COINS.map(s=>{
    const m=new T.Mesh(new T.TorusGeometry(1.77,.165,8,40),new T.MeshStandardMaterial({color:gold,emissive:0xff7800,emissiveIntensity:.55}));
    m.position.copy(at(section(s),0,1.7));parent.add(m);return m;
  });
  return (run,t)=>{
    for(const [i,{light,beam}] of markers.entries()){
      light.color.setHex(i<=run.checkpoint?0xffcf39:mint);
      beam.color.copy(light.color);beam.opacity=.19+.046*Math.sin(3*t+i);
    }
    for(const [key,meshes] of Object.entries(machines)){
      meshes.forEach((m,i)=>{
        const rb=run.arena[key][i].rb;
        m.position.copy(rb.translation());m.quaternion.copy(rb.rotation());
      });
    }
    coins.forEach((o,i)=>{o.rotation.y=PI/2+.35*Math.sin(t*3+i);o.visible=!run.collected.has(i);});
  };
}
export function showroom(root){
  const turn=new T.Group();ribbons(turn,true);root.add(turn);
  const center=section(LOOP+PI*16).c;center.y-=16;
  turn.scale.setScalar(.51);turn.rotation.y=1.06;
  turn.position.copy(center).applyQuaternion(turn.quaternion).multiplyScalar(-.51).add(new V(51,2,2));
  const b=batch();
  for(const [x,y,z,r] of [[13,-1,-31,6],[39,1,-60,7],[48,2,19,6],[24,-6,7,3],[-24,-4,-25,7],[0,-3,30,6]]){
    b.cyl(0x9c6860,x,y-r,z,.19*r,r*2,r,7);b.cyl(0xd19666,x,y,z,r,.3*r,r*1.04,7);
    b.cyl(0x9cdf55,x,y+.23*r,z,1.07*r,.19*r,r,7);
    for(let i=-1;i<2;i++){
      for(let j=0;j<3;j++)b.cyl([0x07775e,0x12a364,0x7bcd43][j],x+i*1.75,y+r*.36+j*.87,z+i*.63,1.23-.2*j,2+i*.38,.06,6);
    }
  }
  for(const [x,y,z,r,c] of [[12,4,-29,1.6,amber],[19,6,-31,2.1,teal],[18,2,9,1.1,0xff4341]]){
    b.orb(c,x,y,z,r,1.26*r,r);b.cyl(white,x,y,z,r+.01,r*.34,r+.01,20);
    b.cyl(ink,x,y-1.32*r,z,r*.19,r*.83,.27*r,8);b.cyl(gold,x,y-1.68*r,z,.23*r,.31*r,.28*r,8);
  }
  b.mesh(root);
  const sky=batch();
  for(let i=0;i<56;i++){
    const a=i*TAU/56,r=41+13*Math.sin(9*a);
    sky.ball(white,Math.sin(a)*r,-10+Math.cos(5*a)*1.1,Math.cos(a)*r,9,5,8);
    sky.ball(white,Math.sin(a)*r*2.4,1+Math.cos(4*a)*2,Math.cos(a)*r*2.4,9,3,9);
  }
  sky.mesh(root,{emissive:0x788696}).castShadow=false;
}
