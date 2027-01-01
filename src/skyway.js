import * as T from '../vendor/three.module.min.js';
import {festival} from './festival.js';
import {finish} from './finish.js';
import {GRID} from './ai.js';
import {batch} from './parts.js';
import {widthAt,TURNS,BEAMS,LANES,at,section,surfaces,lips,gates,AIR_RING,COINS,BRIDGES,BARRIERS,HAZARDS,FIXED,ROWS,HAMMER_R,ROD,coinHeight,opening,RIPPLES,pads,LOOP,LOOPS,WALLS,RADIUS,zone,CHUNK,LENGTH,TOTAL,JUMPS,SLOPES,ZONES} from './track.js';
import {hazardPose,baseFrame,ramps,extents,PLANK,BALL_RADIUS} from './arena.js';
const V=T.Vector3,PI=Math.PI,TAU=PI*2;
const ink=0x16364c,teal=0x008e94,mint=0x46ffda,gold=0xffc132,amber=0xff6d24,white=0xfffbe8,purple=0x6f44dc;
const rainbow=[0xff4347,0xff8221,0xffc122,0x14c898,0x0099d6,0x664ede,0xb24cd8];

function surface(parent,data,color){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(data.vertices,3));
  g.setIndex(new T.BufferAttribute(data.indices,1));
  g.computeVertexNormals();
  const uv=[],rows=data.strip?.rows,cols=rows?data.vertices.length/(3*rows.length):4;
  const steel=['side','gold','approach'].includes(data.strip?.kind);
  for(let k=0;k<data.vertices.length/3;k++){
    const i=Math.floor(k/cols);
    uv.push((k%cols)/(cols-1)*(data.strip?.width??6)/4,(rows?rows[i].s:i)/4);
  }
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const m=new T.Mesh(g,new T.MeshStandardMaterial({color,side:T.DoubleSide,metalness:steel?.48:.14,
    roughness:steel?.34:.58,...finish(steel?'steel':rows?'asphalt':'track')}));
  m.receiveShadow=true;parent.add(m);return m;
}
function ribbons(parent,startS,endS,display=false){
  const here=s=>s>=startS&&s<endS;
  const extras=[],colors=[];
  function face(color,...p){
    const c=new T.Color(color);
    for(const j of [0,1,2,0,2,3]){
      extras.push(p[j].x,p[j].y,p[j].z);colors.push(c.r,c.g,c.b);
    }
  }
  for(const shape of surfaces){
    const {kind,rows,width,x}=shape.strip;
    if(!here(rows[0].s)||display&&kind!=='loop')continue;
    const loop=kind==='loop',wall=kind==='wall',golden=kind==='gold',thin=golden||kind==='side'||kind==='approach';
    const start=rows[0].s;
    const accent=wall?purple:golden?gold:[amber,0x10cfa8,0xfc5678,gold,0xb46cff,0x3bf4f0][zone(start)];
    const circle=loop&&LOOPS.find(l=>start>=l.s&&start<l.end);
    // Harmonized satin zone road tones so glowing chevrons, rainbow loops, and cars read crisply
    surface(parent,shape,golden?0xf6b828:loop?0x333064:wall?0x4c3ea4:start<12?0x227e8c:[0x256d84,0x24536e,0x344673,0x22727e,0x3e3578,0x17425c][zone(start)]);
    const subdiv=wall||loop?12:1;
    for(let i=0;i<rows.length-1;i++){
      const a=rows[i],b=rows[i+1],mid=(a.s+b.s)/2;
      const stripe=Math.floor(mid/2),color=loop?rainbow[Math.floor((mid-circle.s)/6)%7]:accent;
      // Linear interpolation on the very same triangles keeps painted graphics
      // flush even through banked turns, crests and inverted mega-loops.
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
        const flag=wall||SLOPES.some(t=>mid>=t.s&&mid<t.end)?stripe%2?ink:gold:stripe%2?white:color;
        band(flag,0,curb);band(ink,curb,curb+.11);
        band(color,curb+.11,curb+(thin ? 0.25:1.23));
        if(!thin)band(white,curb+1.33,curb+1.45);
        for(const [top,bottom,c] of [[.02,-.28,color],[-.28,-1.08,ink],[-1.08,-1.28,stripe%3?gold:white]]){
          face(c,pt(edge,0,top),pt(edge,1,top),pt(edge,1,bottom),pt(edge,0,bottom));
        }
        if(!thin&&!loop&&stripe%4<2)paint(0x9ce4e8,sign*width*.19,sign*(width*.19+.15));
        if(loop){
          for(let j=0;j<4;j++)band(j===0?white:color,2.14+j*1.25,2.14+(j+1)*1.25,.04);
        }
      }
      if(!thin&&stripe%4<2&&!loop&&kind!=='finish')paint(white,-.1,.1);
      if((mid>=7&&mid<11||mid>=LENGTH-4&&mid<LENGTH)&&!display){
        for(let k=1-width/2;k<width/2-1;k++)paint((k+stripe)%2?ink:white,k,k+1,.07);
      }
      const pad=pads.find(o=>Math.abs(mid-o.s)<o.length*.5);
      if(pad&&kind!=='side'){
        const w=pad.width/2;
        for(let k=0;k<subdiv;k++){
          const l=Math.max(-w,(k/subdiv-.5)*width),r=Math.min(w,((k+1)/subdiv-.5)*width);
          if(l<r)paint(ink,l,r,.08);
        }
        for(const j of [-1,1]){
          paint(mint,j*(w-.45),j*w,.095);
          paint(teal,j*(w-.85),j*(w-.45),.095);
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
    for(const lip of lips)if(here(lip.strip.a))surface(parent,lip,gold);
    for(const pad of pads)if(here(pad.s))for(let i=-1;i<=1;i++)for(let j=-2;j<=2;j++)
      arrow(pad.s+i*pad.length*.27,j*pad.width*.192,pad.width*.078,i===1?white:mint,.185);
    for(const k of RIPPLES)if(here(k))for(const j of [-1,1])
      face(gold,...[[-.5,-.2],[.5,-.2],[.5,1-widthAt(k)/2],[-.5,1-widthAt(k)/2]].map(([ds,x])=>at(section(k+ds),x*j,.08)));
    for(const {s,kind,sign,ramp,parts,side} of ROWS)if(here(s)){
      const lanes=kind==='wall'?[sign*6.2]:kind==='shear'?[0]:kind==='island'?[-7.6,0,7.6]:
        kind==='arm'?parts.length===2?[0]:[-4.25,4.25]:kind==='funnel'&&sign===1?[0]:[];
      for(const lane of lanes)for(const ds of [17,24,31]){
        if(s<60||ramp&&!lane)continue;
        arrow(s-ds,lane,side?1.3:1.8,ds===17?white:mint,.17);
      }
      if(kind==='shear'||kind==='slider'||kind==='hammer'||kind==='arm'){
        for(const [x,w] of side?LANES.slice(1):[[0,widthAt(s)]]){
          const n=Math.round(w/1.7),step=w/n;
          for(let i=0;i<n;i++){
            const a=x-w/2+i*step,b=a+step;
            face(i%2?ink:gold,...[[-2,a],[-2,b],[-1.1,b],[-1.1,a]].map(([ds,l])=>at(section(s+ds),l,.12)));
          }
        }
      }
    }
    for(const [jump] of JUMPS)if(here(jump))for(let k=1;k<=3;k++)for(const x of [-6.7,0,6.7])arrow(jump-3*k,x,2.55,gold,.12);
    for(const wall of WALLS)for(let s=wall.s+2;s<wall.end;s+=6)if(here(s))
      for(const x of [0,Math.sign(wall.sign)*8.6])arrow(s,x,2.4,x?gold:white,.16);
    if(here(0))for(const [x,s] of [[0,0],...GRID]){
      for(const j of [-1,1])face(white,...[[2.49,3],[2.68,3],[2.68,-3],[2.49,-3]].map(([dx,d])=>at(section(s+d),x+j*dx,.05)));
      face(gold,...[[-2.68,3],[2.68,3],[2.68,3.35],[-2.68,3.35]].map(([dx,d])=>at(section(s+d),x+dx,.05)));
    }
  }
  for(const l of LOOPS)for(let s=l.s+2;s<l.end-2;s+=5)if(here(s))arrow(s,0,2.55,white,.16);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(extras,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
  // Upgraded PBR track ribbon graphics so curbs & gilded side rails catch golden sky specular!
  const graphics=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.42,metalness:.24}));
  graphics.receiveShadow=true;parent.add(graphics);
}

// A single unlit vertex-colour batch per 500 m. Faces approach drivers cleanly.
function chevrons(parent,start){
  const b=batch();
  let count=0;
  for(const [a,end,degrees] of TURNS){
    if(Math.abs(degrees)<19)continue;
    const dir=Math.sign(degrees),hair=Math.abs(degrees)>=110;
    const step=hair?16:28;
    for(let s=a-16;s<end-10;s+=step){
      if(s<start||s>=start+CHUNK||JUMPS.some(([x,y])=>s>x&&s<y)||
        LOOPS.some(l=>s>=l.s&&s<l.end)||BEAMS.some(([x,y])=>s>x&&s<y)||
        gates.some(g=>Math.abs(s-g.s)<5)||BRIDGES.some(p=>Math.abs(p.s-s)<20))continue;
      const row=section(s),foot=at(row,-dir*(widthAt(s)/2-.28));
      const point=(x,y,z=0)=>foot.clone().addScaledVector(row.r,dir*(.88*x+.47*z-1.55))
        .addScaledVector(row.u,y).addScaledVector(row.f,.47*x-.88*z).toArray();
      function rect(c,l,r,h,t,z){
        b.quad(c,point(l,h,z),point(r,h,z),point(r,t,z),point(l,t,z));
      }
      const trim=hair?0xff3722:0xffc609,arrow=hair?0xfffbed:0xffdf12;
      rect(0x12223a,1.43,1.95,-.14,1.1,-.025);
      rect(trim,1.46,1.92,.36,.81,.02);
      rect(0x17273b,-2.48,2.48,1.09,4.33,-.05);
      rect(trim,-2.48,2.48,1.09,4.33,0);
      rect(0x0c1725,-2.34,2.34,1.24,4.18,.035);
      for(const x of [-1.96,.12])for(const y of [-1,1]){
        const p=(dx,dy)=>point(x+dx,2.71+y*dy,.08);
        b.quad(arrow,p(0,1.22),p(.92,1.22),p(1.91,0),p(.99,0));
      }
      count++;
    }
  }
  if(!count)return;
  const signs=b.mesh(parent);
  signs.material.dispose();
  signs.material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false});
  signs.receiveShadow=signs.castShadow=false;
  signs.name='弯道箭牌';signs.userData.signCount=count;
}
function tag(text,w=7){
  const label=document.createElement('canvas');label.width=768;label.height=192;
  const c=label.getContext('2d');
  const g=c.createLinearGradient(0,0,0,192);
  g.addColorStop(0,'#094b56');g.addColorStop(1,'#042934');
  c.fillStyle=g;c.fillRect(0,0,768,192);
  c.lineWidth=11;c.strokeStyle='#ffd454';c.strokeRect(7,7,754,178);
  c.lineWidth=3;c.strokeStyle='rgba(110,255,222,0.45)';c.strokeRect(19,19,730,154);
  c.fillStyle='#fffbe2';c.textAlign='center';c.font='900 108px Microsoft YaHei, sans-serif';
  c.shadowColor='rgba(0,224,184,0.5)';c.shadowBlur=12;
  c.fillText(text,384,137,719);
  const map=new T.CanvasTexture(label);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return new T.Mesh(new T.PlaneGeometry(w,w/4),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
}
function arch(parent,row,i){
  const g=new T.Group(),b=batch();g.position.copy(row.c);g.rotation.y=-row.heading;g.rotateZ(-row.bank);parent.add(g);
  const finish=i===TOTAL,w=widthAt(row.s)/2,h=finish?14:10;
  const light=new T.MeshBasicMaterial({color:mint,transparent:true,opacity:.82,depthWrite:false});
  const beam=new T.MeshBasicMaterial({color:mint,transparent:true,opacity:.18,depthWrite:false});
  for(const sign of [-1,1]){
    const x=sign*w;
    b.box(ink,x,h/2,0,.98,h+2,1.22);
    b.box(teal,x,h-.8,0,1.56,2.52,1.52);
    for(const y of [.36,1.85,h-2,h+.3])b.box(gold,x,y,0,1.82,.32,1.68);
    b.box(ink,x-sign*1.52,h-1.34,0,.69,4.44,.91,0,0,-sign*PI/4);
    b.box(gold,x,h+1.4,0,1.84,1.84,1.22,0,0,PI/4);
    b.box(teal,x,h+1.4,.21,1.26,1.26,1.22,0,0,PI/4);
    b.box(white,x,h+1.4,.42,.62,.62,1.18,0,0,PI/4);
    const post=new T.Mesh(new T.BoxGeometry(.52,h+5,.34),light);
    post.position.set(x,(h+5)/2,.74);g.add(post);
    const glow=new T.Mesh(new T.CylinderGeometry(.32,1.52,42,10),beam);
    glow.position.set(x,21,0);g.add(glow);
    if(finish)for(let j=0;j<5;j++)b.box(rainbow[j],x-sign*(1.45+j*.98),2.6,-2,.78,6-j*.94,1.4,0,0,-sign*.12);
  }
  b.box(ink,0,h,0,w*2+.88,1.02,1.06);
  b.box(gold,0,h+.58,0,w*2+1.72,.22,1.16);
  for(let k=-7;k<=7;k++)b.box(finish?rainbow[(k+7)%7]:k%2?teal:mint,k*w/8,h,.58,w/8-.11,.48,.14);
  b.mesh(g,{roughness:.36,metalness:.36});
  const text=tag(finish?'冠军终点':i?'CP '+i+'  '+ZONES[zone(row.s)]:'云端起航',finish?14:11);
  text.position.set(0,h+.08,.82);g.add(text);
  return {beam,light};
}

function barricade(b,h){
  const [w,y,depth]=extents(h),moving=!!h.rate,split=h.kind==='island';
  const d=h.kind==='sleeve'?depth-.09:depth;
  const color=moving?0xffba09:h.x>0?0x00bbbd:0xff4930;
  b.box(ink,0,0,0,2*w,2*y,2*d);
  for(const sign of [-1,1]){
    b.box(color,0,sign*(y-.16),0,2*w,.29,2*d+.07);
    b.box(white,0,sign*(y-.38),d+.03,2*w,.078,.08);
    b.box(color,sign*(w-.23),0,0,.45,2*y,2*d+.22);
    b.box(mint,sign*(w-.2),0,d+.15,.22,2*y-.28,.13);
  }
  for(let x=1.35-w;x<w-1.1;x+=1.76){
    if(moving)b.quad(color,[x-.95,-y+.46,d+.06],[x-.05,-y+.46,d+.06],
      [x+1.12,y-.46,d+.06],[x+.22,y-.46,d+.06]);
    else{
      const direction=split?Math.sign(x):-Math.sign(h.x);
      for(const j of [-1,1])b.box(color,x,j*y*.32,d+.082,.64,y*.93,.15,0,0,j*direction*.68);
    }
  }
  if(moving){
    const sign=h.kind==='slider'?0:-Math.sign(h.x);
    for(const k of sign?[sign]:[-1,1]){
      const x=k*(w-2);
      b.box(ink,x,0,d+.18,2.7,2.64,.21);
      for(const j of [-1,1])b.box(mint,x,.49*j,d+.32,.43,1.6,.09,0,0,k*j*.68);
    }
  }
}
function machinery(group){
  const signals=[];
  for(const ramp of ramps){
    const {start,s,half,height}=ramp,parent=group(s);
    surface(parent,ramp,0xeb8628);
    const b=batch();
    const point=(t,x)=>at(section(start+(s-start)*t),x,height*t*t+.13).toArray();
    for(const sign of [-1,1]){
      for(let i=0;i<12;i++){
        const t=i/12,u=(i+1)/12,x=half*sign;
        b.quad(i%2?ink:white,point(t,x),point(t,x-.66*sign),point(u,x-.66*sign),point(u,x));
      }
      for(const a of [.15,.4,.65])b.quad(mint,point(a,3*sign),point(a+.12,0),
        point(a+.21,0),point(a+.09,3*sign));
    }
    b.mesh(parent,{side:T.DoubleSide,roughness:.36,metalness:.26});
  }
  for(const h of FIXED){
    const b=batch(),{pivot,q}=hazardPose(h,0);
    if(h.kind==='divider'){
      b.box(ink,0,0,0,.72,2.35,2.48);
      for(let i=0;i<3;i++)b.box(i===2?mint:gold,0,i*.78-.66,0,.75,.4,2.57);
    }else if(h.kind==='pin'){
      const [w,y]=extents(h);
      b.box(purple,0,0,0,2*w,2*y,2*w);
      for(const j of [-1,1]){
        b.box(ink,0,j*(y-.37),0,2*w+.21,.75,2*w+.21);
        b.box(mint,0,j*(y-.72),0,2*w+.28,.34,2*w+.28);
        for(const k of [-1,1])b.box(gold,j*w,0,k*w,.28,2*y,.28);
      }
      b.box(0xff5273,0,0,0,2*w+.12,.48,2*w+.12);
      b.cyl(gold,0,y+.1,0,1.58,.25,1.58,8);b.ball(mint,0,y+.76,0,.81,.91,.81);
    }else barricade(b,h);
    const mesh=b.mesh(group(h.s),h.kind==='pin'?{emissive:0x281254,roughness:.32,metalness:.36}:{roughness:.38,metalness:.34});
    mesh.position.copy(pivot);mesh.quaternion.copy(q);
  }
  for(const {kind,s,parts} of ROWS){
    if(kind!=='shear'&&kind!=='hammer'&&kind!=='slider')continue;
    const b=batch(),high=kind==='hammer',height=high?ROD+HAMMER_R-.12:7.45;
    const {p,q}=baseFrame(parts[0]),edge=widthAt(s)/2;
    for(const j of [-1,1]){
      b.box(ink,edge*j,height/2,0,1.08,height+2,1.08);
      for(let y=1;y<height;y+=2)b.box(gold,edge*j,y,0,1.16,.94,1.16);
      b.box(ink,j*(edge-1.82),height-2,0,.7,6.2,.9,0,0,-j*PI/4);
    }
    b.box(ink,0,height,0,2*edge+1,1.35,1.38);
    b.box(gold,0,height+.65,0,2*edge+1,.2,1.49);
    for(let k=1-edge/2;k<edge/2;k++)b.box(high?amber:gold,k*2,height,.72,1,.85,.12,0,0,-.44);
    if(high)for(const h of parts)b.cyl(gold,h.x,height,0,1.08,2.25,1.08,14,PI/2);
    const arch=b.mesh(group(s),{roughness:.36,metalness:.38});arch.position.copy(p);arch.quaternion.copy(q);
    if(kind==='shear'){
      const lamp=new T.Mesh(new T.BoxGeometry(2*Math.abs(parts[0].travel),.91,.31),new T.MeshBasicMaterial({color:mint}));
      lamp.position.set(0,height,.93);arch.add(lamp);signals.push({lamp,h:parts[0]});
    }
  }
  const hazards=HAZARDS.map(h=>{
    const b=batch(),{pivot,q}=hazardPose(h,0),parent=group(h.s);
    if(h.kind==='arm'){
      const [w,y,d]=extents(h);
      const dx=h.armOffset;
      b.box(0xf13f3a,dx,0,0,w*2,y*2,d*2);
      for(let j=1-w;j<w;j+=2)b.box(white,dx+j,0,0,.85,2*y+.03,2*d+.04);
      for(const j of [-1,1])b.box(gold,dx+j*(w-.28),0,0,.52,1.21,1.27);
      b.cyl(ink,0,-.1,0,1.11,1.86,1.11,12);
      b.cyl(gold,0,.87,0,.9,.25);b.cyl(0xff353b,0,1.06,0,.58,.18);
      for(const j of [-1,1])b.box(gold,j*.69,.59,0,.5,.09,.58);
    }else if(h.kind==='hammer'){
      const r=HAMMER_R;
      b.cyl(ink,0,ROD/2,0,.23,ROD);
      for(let j=4;j<ROD;j+=1.5)b.cyl(gold,0,j,0,.263,.64);
      b.orb(0xfe313c,0,0,0,r,r,r);
      b.cyl(ink,0,0,0,r+.018,.97,r+.018,28);
      for(const j of [-1,1]){
        b.cyl(gold,0,.54*j,0,r+.03,.14,r+.03,28);
        b.cyl(gold,0,j*(r-.31),0,1.65,.52,1.65,16);
      }
      for(let j=0;j<16;j++){
        const a=j*PI/8;
        b.box(gold,Math.sin(a)*r,0,Math.cos(a)*r,.64,.8,.13,0,a,.45);
      }
    }else barricade(b,h);
    const m=b.mesh(parent,{roughness:.34,metalness:.36});m.position.copy(pivot);m.quaternion.copy(q);return m;
  });
  const planks=BRIDGES.map(({s,x,w,axis})=>{
    const b=batch(),[,h,d]=PLANK,stand=batch(),parent=group(s);
    b.box(ink,0,-.12,0,w*2,h*2-.24,d*2);
    b.box(axis==='roll'?purple:teal,0,h-.12,0,w*2,.24,d*2);
    for(const j of [-1,1]){
      b.box(gold,j*(w-.95),h,0,.21,.023,2*d);
      for(let z=-17;z<18;z+=2)b.box(z%4===1||z%4===-3?ink:gold,j*(w-.38),h,z,.74,.028,2);
      b.box(amber,0,h,j*(d-.49),w*2,.02,.98);
      if(axis==='roll'){
        stand.cyl(ink,0,-1.7,j*(d-1.3),.2,6,2.45,3);
        stand.cyl(gold,0,-.6,j*(d-.5),.89,1.38,.89,12,PI/2);
        for(let z=-12;z<=12;z+=6)b.box(mint,j*2,h+.035,z,.21,.05,3.55);
      }else{
        stand.cyl(ink,(w-.6)*j,-1.7,0,.2,6,2.45,3);
        stand.cyl(gold,(w-.55)*j,-.59,0,1.14,1.34,1.14,12,0,0,PI/2);
      }
    }
    for(let j=-4;j<=4;j++)b.box(white,0,h+.014,j*3.86,.2,.01,1.75);
    const row=section(s),foot=stand.mesh(parent,{roughness:.36,metalness:.36}),m=b.mesh(parent,{roughness:.38,metalness:.32});
    foot.position.copy(at(row,x));m.position.copy(at(row,x,-h));
    foot.rotation.y=m.rotation.y=-row.heading;return m;
  });
  const balls=SLOPES.flatMap(slope=>Array.from({length:slope.count},(_,i)=>{
    const color=rainbow[i%7],parent=group((slope.s+slope.end)/2);
    const b=batch(),r=BALL_RADIUS;
    b.orb(color,0,0,0,r,r,r);
    b.cyl(white,0,0,0,r+.01,.37,r+.01,20);
    for(let i=0;i<3;i++)b.cyl(ink,Math.cos(i*TAU/3)*.34,r-.024,Math.sin(i*TAU/3)*.34,.153,.061,.153,8);
    return b.mesh(parent,{flatShading:true,roughness:.3,metalness:.18});
  }));
  for(const [start,end,side] of BARRIERS){
    const still=batch();
    for(let s=start;s<end;s+=2)for(const j of [-1,1]){
      const row=section(s+1),p=at(row,side*j,-.37);
      still.box(s%4?gold:ink,...p.toArray(),.54,1.46,1.92,0,-row.heading);
    }
    still.mesh(group(start),{roughness:.38,metalness:.32});
  }
  return {machines:{hazards,planks,balls},signals};
}

// Sculpted Zonai Sky-Island helper (terraced bedrock spires, golden ginkgo foliage, carved temple ruins,
// glowing runes, and layered cascading waterfalls with mist halos)
function skyIsland(land,falls,x,h,z,r,meadowColor,hasRuins,rnd){
  // Tapered multi-facet bedrock root + warm sandstone cliff shelf + lush turf crown
  land.cyl(0x6e544f,x,h-r*.92,z,.14*r,r*1.25,.58*r,7);
  land.cyl(0x9a6d5d,x,h-r*.42,z,.55*r,r*.75,r*.98,8);
  land.cyl(0xd2a376,x,h,z,r,.24*r,r*1.05,8);
  land.cyl(meadowColor,x,h+.15*r,z,1.08*r,.15*r,r,8);
  // Secondary side terrace rock for organic silhouette
  const sx=x+r*.72,sz=z-r*.42;
  land.cyl(0x886155,sx,h-r*.46,sz,.18*r,r*.82,.56*r,7);
  land.cyl(meadowColor,sx,h-.04*r,sz,.58*r,.12*r,.54*r,7);
  // Golden Hyrule ginkgo & emerald cypress trees
  const trees=hasRuins?4:6;
  for(let j=0;j<trees;j++){
    const a=j*TAU/trees+rnd(),dist=(.28+rnd()*.5)*r;
    const xx=x+Math.cos(a)*dist,zz=z+Math.sin(a)*dist;
    const ginkgo=j%2===0;
    land.cyl(0x6d4226,xx,h+r*.32,zz,.055*r,r*.36,.035*r,6);
    if(ginkgo){
      land.orb(0xffbe38,xx,h+r*.54,zz,.24*r,.16*r,.24*r);
      land.orb(0xffe16e,xx+.06*r,h+r*.62,zz-.04*r,.16*r,.11*r,.16*r);
    }else{
      land.cyl(0x168d68,xx,h+r*.52,zz,.16*r,.48*r,.02*r,7);
    }
  }
  if(hasRuins){
    // Ancient Zonai stone shrine arch & glowing turquoise monolith crystal
    const h0=h+r*.18;
    for(let j=-1;j<=1;j+=2){
      land.cyl(0xf8e9c6,x+j*.36*r,h0+r*.5,z,.09*r,r*1.02,.08*r,8);
      land.cyl(gold,x+j*.36*r,h0+r*.98,z,.12*r,.14*r,.12*r,8);
      land.cyl(teal,x+j*.36*r,h0+r*.12,z,.13*r,.2*r,.12*r,8);
    }
    land.box(ink,x,h0+1.16*r,z,1.1*r,.18*r,.3*r);
    land.box(gold,x,h0+1.28*r,z,1.18*r,.08*r,.34*r);
    // Floating glowing aqua Zonai crystal inside the arch
    falls.box(mint,x,h0+r*.58,z,.16*r,.28*r,.16*r,PI/4,PI/4,0);
    // Multi-stream cascading waterfall pouring off the island rim with misty splash clouds
    for(let w=-1;w<=1;w++){
      const c=w===0?0xe8fdff:0x7ee6ff;
      falls.box(c,x+w*.14*r,h-r*1.45,z+r*.96,.13*r,3.3*r,.1*r,-.035);
    }
    falls.orb(0xf4ffff,x,h-r*2.95,z+r*1.08,.48*r,.22*r,.42*r);
  }
}

const corridor=Array.from({length:LENGTH/20+1},(_,i)=>section(i*20).c);
function clouds(parent,start){
  let seed=137+start;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const low=batch(),land=batch(),haze=batch(),falls=batch();
  for(let i=0;i<70;i++){
    const s=start+rnd()*CHUNK,{c,heading}=section(s);
    const p=c.clone().addScaledVector(new V(Math.cos(heading),0,Math.sin(heading)),(rnd()-.5)*840);
    const {x,z}=p,y=Math.min(c.y-73,10)-rnd()*22;
    // Two-tone warm-lit cumulus cloud deck (sunlit cream crowns + cool cerulean shaded bellies)
    for(let j=0;j<4;j++){
      const rx=44+19*rnd(),ry=14+12*rnd(),rz=52+rnd()*21;
      const cx=x+31*j,cy=y+(j===2?9:0),cz=z+15*rnd();
      low.orb(0xc6e0fa,cx,cy-ry*.25,cz,rx*1.04,ry*.66,rz*1.04);
      low.orb(0xfff9ee,cx,cy+ry*.22,cz,rx*.96,ry*.78,rz*.96);
    }
    if(i%2)continue;
    const h=c.y-16+rnd()*98;
    if(corridor.some(q=>(x-q.x)**2+(z-q.z)**2<84**2))continue;
    if(i%6===0){
      const r=6.5+rnd()*15;
      const meadow=[0x7bc952,0x1ac4a8,0xf6b942,0x8ad14f,0xb978f8,0xf27d62][zone(s)];
      skyIsland(land,falls,x,h,z,r,meadow,i%12===0,rnd);
    }else if(i%4===0){
      const color=rainbow[i%7];
      land.orb(color,x,h,z,4.8,6.1,4.8);land.cyl(white,x,h,z,4.84,1.25,4.84,18);
      land.cyl(gold,x,h+.74,z,4.78,.24,4.78,18);land.cyl(gold,x,h-.74,z,4.78,.24,4.78,18);
      land.cyl(ink,x,h-5.1,z,1.65,1.42,2.8);land.cyl(gold,x,h-7.6,z,1.08,1.57,1.32,8);
      for(const j of [-1,1])land.cyl(ink,x+j,h-6.1,z,.09,2);
    }else{
      for(let j=0;j<5;j++){
        haze.orb(0xd4e8fc,x+j*9,h+3*rnd(),z,11,6+rnd()*6,13);
        haze.orb(0xfffaf0,x+j*9,h+5+3*rnd(),z,10,6+rnd()*6,12);
      }
    }
  }
  for(const m of [
    low.mesh(parent,{emissive:0x586b7c,roughness:1,metalness:0}),
    haze.mesh(parent,{emissive:0x768396,roughness:1,metalness:0}),
    land.mesh(parent,{roughness:.52,metalness:.14}),
    falls.mesh(parent,{emissive:0x4ac8e8,roughness:.2,metalness:.1})
  ]){
    m.receiveShadow=m.castShadow=false;
  }
}

export function skyway(parent){
  const extras=festival(parent,'parkour');
  const chunks=[];
  for(let s=0;s<LENGTH;s+=CHUNK){
    const group=new T.Group();parent.add(group);group.name='赛段 '+s+' m';
    const bounds=new T.Box3();
    for(let d=0;d<=CHUNK;d+=25)bounds.expandByPoint(section(s+d).c);
    chunks.push({group,bounds:bounds.expandByScalar(55),skyBounds:bounds.clone().expandByScalar(350)});
    ribbons(group,s||-20,s+CHUNK);
    chevrons(group,s);clouds(group,s);
  }
  const group=s=>chunks[Math.max(0,Math.floor(s/CHUNK))].group;
  const markers=gates.map((g,i)=>arch(group(g.s),i?g:section(-12),i));
  for(const [s,end,grade] of JUMPS){
    const b=batch(),len=end-s;
    for(const j of [-1,1])for(let i=0;i<6;i++){
      const t=(i+.5)/6,x=(widthAt(s)/2+.6)*j,y=1+grade*len*t*(1-t);
      b.cyl(ink,x,y-3,-t*len,.14,7);
      b.box(i%2?mint:gold,x,y,-t*len,.46,1.15,4,.23);
      b.box(white,x,y+1,-t*len,.4,1.02,4,-.23);
    }
    const beacon=b.mesh(group(s),{roughness:.36,metalness:.3});beacon.position.copy(section(s).c);beacon.rotation.y=-section(s).heading;
    const label=tag(len+' m',5.3);label.position.set(widthAt(s)/2,4,3);beacon.add(label);
  }
  for(const [i,l] of LOOPS.entries()){
    const label=tag('巨环 '+(i+1)+'　'+2*l.r+' m',14);
    label.position.copy(section(l.s+PI*l.r).c).add(new V(0,7,0));group(l.s).add(label);
  }
  const podium=batch(),center=section(LENGTH).c;
  podium.cyl(ink,0,-.07,0,3.92,.16,3.92,48);
  podium.cyl(gold,0,-.054,0,3.72,.15,3.72,48);
  podium.cyl(teal,0,-.046,0,3.34,.152,3.34,48);
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    podium.box(i%2?white:gold,Math.sin(a)*3,.033,Math.cos(a)*3,.28,.02,.28,0,a+PI/4);
  }
  for(const j of [-1,1]){
    for(let k=0;k<5;k++){
      const x=j*14.5,z=8-k*4;
      podium.cyl(ink,x,2.7,z,.09,5.5,.09,8);
      podium.box(rainbow[k],x,4.5,z,.08,1.82,1.5);
      podium.box(gold,x,3.68,z,.1,.19,1.58);
      podium.box(white,x,4.57,z,.11,.75,.75,PI/4);
    }
  }
  const stage=podium.mesh(group(LENGTH),{roughness:.36,metalness:.32});stage.position.copy(center);stage.rotation.y=-section(LENGTH).heading;
  const {machines,signals}=machinery(group);
  const coins=COINS.map(s=>{
    const m=new T.Mesh(new T.TorusGeometry(s===AIR_RING?3.35:1.77,.17,10,40),new T.MeshStandardMaterial({color:gold,emissive:0xff8400,emissiveIntensity:.65,metalness:.5,roughness:.2}));
    const row=section(s);m.position.copy(at(row,0,coinHeight(s)));m.userData.yaw=-row.heading;group(s).add(m);return m;
  });
  const frustum=new T.Frustum(),vp=new T.Matrix4();
  return (run,t,camera)=>{
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let count=0;
    for(const {group,bounds,skyBounds} of chunks){
      const d=bounds.distanceToPoint(camera.position);
      group.visible=d<1150&&(d<110||frustum.intersectsBox(skyBounds));
      if(group.visible)count++;
    }
    extras(run,camera);run.visibleChunks=count;
    for(const [i,{light,beam}] of markers.entries()){
      if(!group(gates[i].s).visible)continue;
      light.color.setHex(i<=run.checkpoint?0xffcf39:mint);
      beam.color.copy(light.color);beam.opacity=.19+.046*Math.sin(3*t+i);
    }
    for(const [key,meshes] of Object.entries(machines)){
      meshes.forEach((m,i)=>{
        if(!m.parent.visible)return;
        const {rb,h,active}=run.arena[key][i];
        if(!active&&h){
          const {pivot,q}=hazardPose(h,run.arena.time);
          m.position.copy(pivot);m.quaternion.copy(q);
        }else{
          m.position.copy(rb.translation());m.quaternion.copy(rb.rotation());
        }
      });
    }
    for(const {lamp,h} of signals){
      const open=opening(h,run.arena.time);
      lamp.material.color.setHex(open<.44?0xff2735:opening(h,run.arena.time+.28)<.66?gold:mint);
      lamp.scale.x=Math.max(.12,open);
    }
    coins.forEach((o,i)=>{if(!o.parent.visible)return;o.rotation.y=o.userData.yaw+.35*Math.sin(t*3+i);o.visible=!run.collected.has(i);});
  };
}

// Elevated Title / Garage Sky-Sanctuary Showcase Diorama
export function showroom(root){
  const turn=new T.Group();ribbons(turn,LOOP,LOOPS[0].end,true);root.add(turn);
  const center=section(LOOP+PI*RADIUS).c;center.y-=RADIUS;
  turn.scale.setScalar(.265);turn.rotation.y=1.06-PI/2+section(LOOP).heading;
  turn.position.copy(center).applyQuaternion(turn.quaternion).multiplyScalar(-.265).add(new V(51,2,2));

  let s=9182;
  const rnd=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
  const b=batch(),falls=batch();
  for(const [x,y,z,r,ruin] of [[14,-1,-31,6.4,true],[39,1,-60,7.5,true],[48,2,19,6.2,false],[24,-6,7,3.4,false],[-24,-4,-25,7.2,true],[0,-3,30,6.2,false]]){
    skyIsland(b,falls,x,y,z,r,ruin?0x94d452:0x7bc64a,ruin,rnd);
  }
  for(const [x,y,z,r,c] of [[12,5,-29,1.7,amber],[19,7.5,-31,2.2,teal],[18,2.6,9,1.15,0xff4341]]){
    b.orb(c,x,y,z,r,1.26*r,r);b.cyl(white,x,y,z,r+.01,r*.34,r+.01,20);
    b.cyl(gold,x,y+r*.22,z,r+.02,r*.07,r+.02,20);
    b.cyl(ink,x,y-1.32*r,z,r*.19,r*.83,.27*r,8);b.cyl(gold,x,y-1.68*r,z,.23*r,.31*r,.28*r,8);
  }
  b.mesh(root,{roughness:.48,metalness:.16});
  falls.mesh(root,{emissive:0x4ac8e8,roughness:.2,metalness:.1}).castShadow=false;

  // Sculpted warm-cream / cool-blue sunset cloud ring encircling the Sky-Dock
  const sky=batch();
  for(let i=0;i<56;i++){
    const a=i*TAU/56,r=42+13*Math.sin(9*a);
    const x1=Math.sin(a)*r,y1=-10.5+Math.cos(5*a)*1.2,z1=Math.cos(a)*r;
    sky.orb(0xc6def8,x1,y1-1.8,z1,9.6,4.2,8.6);
    sky.orb(0xfff8ec,x1,y1+1.2,z1,8.8,4.6,8.0);
    const x2=Math.sin(a)*r*2.4,y2=.5+Math.cos(4*a)*2.2,z2=Math.cos(a)*r*2.4;
    sky.orb(0xd6e6fa,x2,y2-1.2,z2,9.8,2.8,9.6);
    sky.orb(0xfffaf2,x2,y2+.8,z2,9.0,3.0,8.8);
  }
  sky.mesh(root,{emissive:0x667486,roughness:1,metalness:0}).castShadow=false;
}
