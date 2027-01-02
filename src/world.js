import * as THREE from '../vendor/three.module.min.js';
import {batch,makeCar,disposeTree,PARTS} from './parts.js';
import {finish} from './finish.js';
import {festival} from './festival.js';
import {valley} from './valley.js';
import {tower,islands} from './tower.js';
import {skyway,showroom} from './skyway.js';
import {course,SEA,rows,rowIndex,roadX,roadYaw,sampleWorldHeight,cratePositions,max} from './coast.js';
export {RAMPS,roadX,roadYaw,sampleWorldHeight,SEA} from './coast.js';

const PI=Math.PI,TAU=PI*2,V3=THREE.Vector3,COL=THREE.Color;
function texture(w,h,draw){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  return map;
}

// Designer Zonai Sky-Dock Atelier turntable: sculpted stepped stone plinth,
// PBR inlaid astrolabe mosaic, recessed glowing emerald rune ring, and drifting golden dust motes.
function platform(scene){
  const group=new THREE.Group();scene.add(group);
  const map=texture(2048,2048,c=>{
    const cx=1024,cy=1024;
    c.translate(cx,cy);
    const circle=(r,w,color)=>{c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();};
    // Warm sunlit travertine base gradient
    const bg=c.createRadialGradient(0,0,60,0,0,1024);
    bg.addColorStop(0,'#fff5db');bg.addColorStop(.52,'#f6dfad');bg.addColorStop(.86,'#e7c384');bg.addColorStop(1,'#cfa062');
    c.fillStyle=bg;c.fillRect(-cx,-cy,2048,2048);
    // Radial masonry wedge blocks with subtle stone tone variation
    for(let i=0;i<48;i++){
      c.rotate(TAU/48);
      c.fillStyle=['#f5da9f','#fae4b2','#efcf90','#f7dfab'][i%4];
      c.beginPath();c.moveTo(0,0);c.arc(0,0,985,0,TAU/48);c.fill();
      c.fillStyle='rgba(126,86,48,0.28)';c.fillRect(420,-1.8,565,3.6);
      c.fillStyle='rgba(255,250,232,0.32)';c.fillRect(420,1.8,565,1.6);
    }
    // Outer deep-jade & brushed-gold Zonai astrolabe bezel
    circle(980,54,'#183948');
    circle(952,22,'#ffcb57');
    circle(896,76,'#0c7672');
    circle(896,6,'#79ffde');
    circle(848,14,'#d99738');
    circle(762,5,'#b98146');
    circle(590,4,'#c99356');
    // Inner ceremonial sun-compass ring
    circle(464,30,'#dfab65');
    circle(458,12,'#fff5cd');
    circle(442,8,'#9e6c38');
    const center=c.createRadialGradient(0,0,20,0,0,438);
    center.addColorStop(0,'#fff8e4');center.addColorStop(.72,'#f7dca4');center.addColorStop(1,'#e6be7c');
    c.fillStyle=center;c.beginPath();c.arc(0,0,438,0,TAU);c.fill();
    // Subtle engraved compass crosshairs & diamond inlays
    for(let i=0;i<24;i++){
      c.rotate(TAU/24);
      c.save();c.translate(896,0);c.rotate(PI/4);
      c.fillStyle='#ffe694';c.fillRect(-24,-24,48,48);
      c.fillStyle='#109e8d';c.fillRect(-13,-13,26,26);
      c.fillStyle='#8dffe6';c.fillRect(-5,-5,10,10);
      c.restore();
      c.fillStyle=i%3?'#fff6ce':'#a86d36';c.fillRect(768,-5,54,10);
      if(!(i%3)){
        c.save();c.translate(534,0);c.rotate(PI/4);
        c.fillStyle='#bf8242';c.fillRect(-26,-26,52,52);
        c.fillStyle='#ffebaa';c.fillRect(-14,-14,28,28);
        c.restore();
        c.fillStyle='rgba(176,120,58,0.34)';c.fillRect(140,-2.5,290,5);
      }
    }
    // Delicate central Zonai Crest medallion
    circle(138,8,'#c88e42');circle(118,4,'#148e82');
    c.save();c.rotate(PI/4);
    c.fillStyle='#f0b649';c.fillRect(-52,-52,104,104);
    c.fillStyle='#0f867b';c.fillRect(-34,-34,68,68);
    c.fillStyle='#fff6d2';c.fillRect(-14,-14,28,28);
    c.restore();
  });
  const disk=new THREE.Mesh(
    new THREE.CircleGeometry(6.45,96),
    new THREE.MeshStandardMaterial({map,roughness:.42,metalness:.22,bumpMap:finish('stone').bumpMap,bumpScale:.08})
  );
  disk.rotation.x=-PI/2;disk.position.y=.014;disk.receiveShadow=true;group.add(disk);

  // Sculpted 3D stepped Zonai stone & bronze plinth under the showroom disk
  const base=batch();
  base.cyl(0x163847,0,-.24,0,6.65,.46,6.52,48);
  base.cyl(0xe6a83a,0,-.04,0,6.58,.08,6.58,48);
  base.cyl(0x8b6b58,0,-.78,0,6.1,.68,5.15,24);
  base.cyl(0x6d5246,0,-1.56,0,5.0,1.0,2.2,16);
  // 8 perimeter carved bronze pedestal lamps around the turntable
  for(let i=0;i<8;i++){
    const a=i*TAU/8+PI/8,r=6.32,x=Math.sin(a)*r,z=Math.cos(a)*r;
    base.cyl(0x183948,x,.12,z,.28,.36,.24,8);
    base.cyl(0xffc34d,x,.31,z,.22,.08,.22,8);
    base.ball(0x6effdf,x,.44,z,.12,.16,.12);
  }
  const plinth=base.mesh(group,{roughness:.36,metalness:.34});
  plinth.receiveShadow=true;

  // Recessed glowing turquoise energy perimeter ring
  const energyRing=new THREE.Mesh(
    new THREE.TorusGeometry(6.42,.048,8,96),
    new THREE.MeshStandardMaterial({color:0x7effe6,emissive:0x1fe6c5,emissiveIntensity:1.55,roughness:.18,metalness:.2})
  );
  energyRing.rotation.x=PI/2;energyRing.position.y=.035;group.add(energyRing);

  // Floating sunlit golden energy dust motes drifting softly in the workshop
  const moteCount=44;
  const motes=new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(.055,0),
    new THREE.MeshBasicMaterial({color:0xfff0a8,transparent:true,opacity:.72,depthWrite:false}),
    moteCount
  );
  const moteData=Array.from({length:moteCount},(_,i)=>({
    a:i*2.39996,r:2.6+(i%9)*.48,y:.45+(i%7)*.62,sp:.18+(i%5)*.06,bob:.6+(i%4)*.25,sc:.55+(i%5)*.22
  }));
  const dummy=new THREE.Object3D();
  group.add(motes);
  group.userData.tick=t=>{
    energyRing.material.emissiveIntensity=1.35+.35*Math.sin(t*2.4);
    for(let i=0;i<moteCount;i++){
      const d=moteData[i],ang=d.a+t*d.sp;
      dummy.position.set(Math.cos(ang)*d.r,d.y+Math.sin(t*d.bob+d.a)*.28,Math.sin(ang)*d.r);
      dummy.rotation.set(t*.7+i,t*1.1,0);
      const pulse=d.sc*(.75+.35*Math.sin(t*2.1+i));
      dummy.scale.setScalar(pulse);
      dummy.updateMatrix();motes.setMatrixAt(i,dummy.matrix);
    }
    motes.instanceMatrix.needsUpdate=true;
  };
  return group;
}

// Multi-map dynamic atmospheric sky dome (with procedural sunlit cirrus wisps & solar Mie halo)
// + shimmering stylized ocean with Fresnel reflection, sun path glints, and animated surf ripples.
function skySea(scene){
  const u={
    uTime:{value:0},
    uZenith:{value:new COL(0x104eb8)},
    uMid:{value:new COL(0x3baef7)},
    uHorizon:{value:new COL(0xffdfb8)},
    uGlow:{value:new COL(0xffcb78)},
    uSunDir:{value:new V3(.64,.30,-.70).normalize()},
    uCloudTint:{value:new COL(0xfff7e6)}
  };
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1550,40,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms:u,
    vertexShader:`varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir;
    uniform float uTime;
    uniform vec3 uZenith,uMid,uHorizon,uGlow,uSunDir,uCloudTint;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
    }
    void main(){
      vec3 d=normalize(dir);
      float h=clamp(d.y,-.18,1.);
      vec3 col=mix(uHorizon,uMid,smoothstep(-.04,.24,h));
      col=mix(col,uZenith,smoothstep(.20,.76,h));
      // Warm atmospheric horizon haze band
      float band=exp(-abs(d.y-.02)*9.5);
      col=mix(col,uHorizon*1.08,band*.34);
      // Soft high-altitude sunlit cirrus cloud ribbons painted in the upper sky dome
      if(d.y>.03){
        vec2 uv=d.xz/(d.y+.24)*1.65+vec2(uTime*.008,-uTime*.005);
        float c1=noise(uv*2.2),c2=noise(uv*4.7+vec2(3.1,-1.7));
        float wisp=smoothstep(.54,.84,c1*.68+c2*.32)*smoothstep(.03,.22,d.y)*(1.-smoothstep(.58,.92,d.y));
        col=mix(col,uCloudTint,wisp*.38);
      }
      // Solar Mie scatter + warm backlit aureole + crisp sun disc
      float sun=max(0.,dot(d,uSunDir));
      vec3 solar=uGlow*(pow(sun,5.)*.22+pow(sun,24.)*.34+pow(sun,180.)*.95)
        +vec3(1.,.97,.86)*smoothstep(.9972,.9991,sun)*2.3;
      gl_FragColor=vec4(col+solar,1.);
    }`
  }));
  sky.renderOrder=-10;scene.add(sky);

  const seaUniforms={waterClock:{value:0},uSunDir:u.uSunDir,uHorizon:u.uHorizon};
  const water=new THREE.MeshStandardMaterial({color:0x10b8c0,roughness:.22,metalness:.32});
  water.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,seaUniforms);
    shader.vertexShader='varying vec3 seaPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nseaPos=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 seaPos; uniform float waterClock; uniform vec3 uSunDir,uHorizon;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec2 w=seaPos.xz;
        vec3 toCam=cameraPosition-seaPos;
        float rangeM=length(toCam);
        vec3 viewD=toCam/max(rangeM,.001);
        w.x+=.38*sin(waterClock*1.35+w.y*.65);
        vec2 phase=vec2(w.x*.42+w.y*.78+waterClock*1.05,w.y*1.46-waterClock*.92+w.x*.28);
        float wave=sin(phase.x)+sin(phase.y)+.45*sin(w.x*.95-w.y*.6+waterClock*1.6);
        float coast=smoothstep(18.,180.,rangeM);
        vec3 shallow=vec3(.02,.62,.58);
        vec3 deep=vec3(.01,.22,.48);
        vec3 baseWater=mix(shallow,deep,coast)*(1.+.058*floor(wave*1.55));
        // Horizon Fresnel reflection blending into the sky
        float fres=pow(1.-clamp(viewD.y,0.,1.),3.6);
        diffuseColor.rgb=mix(baseWater,uHorizon*.72,fres*.48);
        // Sparkling sunlit water flecks & golden solar glitter trail
        vec2 cell=w*vec2(.32,1.62);
        float seed=fract(sin(dot(floor(cell),vec2(43.23,78.48)))*23942.28);
        float speck=smoothstep(.70,1.,sin(waterClock*2.1+seed*55.+wave))*(1.-smoothstep(.03,.13,length(fract(cell)-.5)));
        vec3 nWave=normalize(vec3(.13*cos(phase.x),1.,.13*cos(phase.y)));
        vec3 refl=reflect(-viewD,nWave);
        float sunGlint=pow(max(0.,dot(refl,uSunDir)),78.)*(1.-coast*.35);
        totalEmissiveRadiance+=vec3(.72,1.,.98)*speck*step(.54,seed)*.85+vec3(1.,.90,.62)*sunGlint*1.65;
      `)
      .replace('#include <normal_fragment_maps>',`
        vec2 slope=.12*cos(phase)*(1.-.76*coast);
        normal=normalize(mat3(viewMatrix)*vec3(slope.x,1.,slope.y));
      `);
  };
  const sea=new THREE.Mesh(new THREE.PlaneGeometry(3400,3400),water);
  sea.position.set(0,SEA,-500);sea.rotation.x=-PI/2;scene.add(sea);

  // Mood presets: Coast (Mediterranean bright), Parkour (Golden Sky Garden),
  // Trials low valley (Emerald Cloud Canyon) -> Trials high summit (Celestial Golden Temple)
  const moods={
    highland:{zenith:new COL(0x186bd4),mid:new COL(0x56caf8),horizon:new COL(0xe6fcf2),glow:new COL(0xffe49c),cloud:new COL(0xfafffc),sun:new V3(.56,.44,-.70).normalize()},
    coast:{zenith:new COL(0x0f5cc8),mid:new COL(0x36c2ff),horizon:new COL(0xe2fff7),glow:new COL(0xffe192),cloud:new COL(0xffffff),sun:new V3(.68,.38,-.62).normalize()},
    parkour:{zenith:new COL(0x1348ae),mid:new COL(0x3ea4f2),horizon:new COL(0xffdfba),glow:new COL(0xffc36c),cloud:new COL(0xfff5e2),sun:new V3(.64,.26,-.72).normalize()},
    trialsLow:{zenith:new COL(0x0e5e9e),mid:new COL(0x35c0d8),horizon:new COL(0xd9fff2),glow:new COL(0xffe296),cloud:new COL(0xf4fffd),sun:new V3(.58,.36,-.72).normalize()},
    trialsMid:{zenith:new COL(0x194aa8),mid:new COL(0x4b9ee8),horizon:new COL(0xffd7a4),glow:new COL(0xffba5c),cloud:new COL(0xfff1dc),sun:new V3(.66,.24,-.71).normalize()},
    trialsHigh:{zenith:new COL(0x142c7e),mid:new COL(0x3c6fd6),horizon:new COL(0xffcf88),glow:new COL(0xffb44c),cloud:new COL(0xffe8c2),sun:new V3(.68,.19,-.70).normalize()}
  };
  return (camera,t,map,altitude=0)=>{
    u.uTime.value=seaUniforms.waterClock.value=t;
    sky.position.copy(camera.position);
    sea.visible=map!=='highland';
    sea.position.set(camera.position.x,SEA,camera.position.z);
    if(map==='trials'){
      const p=THREE.MathUtils.clamp((altitude-24)/315,0,1);
      const from=p<.5?moods.trialsLow:moods.trialsMid;
      const to=p<.5?moods.trialsMid:moods.trialsHigh;
      const f=p<.5?p*2:(p-.5)*2;
      u.uZenith.value.lerpColors(from.zenith,to.zenith,f);
      u.uMid.value.lerpColors(from.mid,to.mid,f);
      u.uHorizon.value.lerpColors(from.horizon,to.horizon,f);
      u.uGlow.value.lerpColors(from.glow,to.glow,f);
      u.uCloudTint.value.lerpColors(from.cloud,to.cloud,f);
      u.uSunDir.value.lerpVectors(from.sun,to.sun,f).normalize();
    }else{
      const m=map==='highland'?moods.highland:map==='coast'?moods.coast:moods.parkour;
      u.uZenith.value.copy(m.zenith);u.uMid.value.copy(m.mid);u.uHorizon.value.copy(m.horizon);
      u.uGlow.value.copy(m.glow);u.uCloudTint.value.copy(m.cloud);u.uSunDir.value.copy(m.sun);
    }
  };
}

function scenery(scene){
  let seed=34898;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const types={},chunksInScene=[];
  function define(name,draw,opts={}){
    const b=batch();draw(b);types[name]={base:b.mesh(null,opts),chunks:new Map()};
  }
  const temp=new THREE.Object3D();
  function place(name,x,y,z,size,rot=0,h=size,w=size){
    temp.position.set(x,y,z);temp.rotation.set(0,rot,0);temp.scale.set(w,h,size);temp.updateMatrix();
    const groups=types[name].chunks, key=Math.floor(-z/94);
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(temp.matrix.clone());
  }
  define('pine',b=>{
    b.cyl(0x743e29,0,.92,0,.22,1.84,.11,7);
    for(let i=0;i<4;i++) b.cyl([0x0d745d,0x18965d,0x42b64b,0x82d248][i],0,1.5+i*.68,0,1.26-.22*i,1.85,.02,7);
  });
  define('palm',b=>{
    b.cyl(0xa45c2c,0,1.82,0,.2,3.88,.12,8,0,0,.14);
    for(let r=0;r<5;r++) b.cyl(0x884822,.08*r,.45+r*.68,0,.21-.015*r,.12,.2-.015*r,8,0,0,.14);
    for(let i=0;i<9;i++){
      const t=i*TAU/9,c=i%2?0x68c432:0x13a45d;
      for(let j=0;j<2;j++){
        const l=j?1.44 : 0.54;
        b.ball(c,-.25+Math.sin(t)*l,3.82+i%2*.34-j*.15,Math.cos(t)*l,.44,.115,.74,j ? 0.58:-.27,t);
      }
    }
    for(let i=0;i<3;i++) b.ball(0xe47e1c,-.36+i*.14,3.5,.18*i,.19,.22,.19);
  });
  define('rock',b=>{
    b.ball(0x8f6b56,0,.26,0,.92,1.15,1.02,.17,.21,.09);
    b.ball(0xb68a6b,.38,.58,.24,.58,.68,.62,.1,.4,.15);
  });
  define('mountain',b=>{
    b.cyl(0x7d5d54,0,.28,0,1.34,.92,.9,9);
    b.cyl(0xb8815d,0,.64,0,.98,.34,.86,9);
    b.cyl(0xd4a477,0,.80,0,.88,.14,.83,9);
    b.cyl(0x69b344,0,.90,0,.86,.16,.75,9);
    b.cyl(0x95d44e,0,.995,0,.76,.05,.71,9);
  });
  define('post',b=>{
    b.box(0x6d4226,0,.44,0,.22,.92,.22);
    b.box(0xfff7dc,0,.68,0,.24,.31,.24);
    b.box(0x0fa492,0,.70,0,.255,.12,.255);
    b.box(0xffc046,0,.95,0,.28,.09,.28);
  });
  define('bush',b=>{
    b.ball(0x3a9a34,0,.32,0,.91,.58,.58);
    b.ball(0x78c72e,.48,.49,.08,.65,.62,.51);
    b.ball(0xaad944,-.43,.24,.25,.64,.42,.53);
    for(let j=0;j<6;j++) b.ball(j%2?0xfff6c4:0xffae26,rnd()*1.55-.67,.36+rnd()*.46,.385,.085,.1,.09);
  });
  define('boat',b=>{
    b.cyl(0x883d1e,0,.22,0,.78,.58,1.18,8);
    b.cyl(0xfff8ea,0,.56,0,1.2,.16,1.22,8);
    b.cyl(0xffbf3e,0,.65,0,1.22,.05,1.22,8);
    b.cyl(0x754428,0,2.45,0,.05,4.9,.05,7);
    b.cyl(0xfff4d6,.04,2.68,0,.98,3.65,0,3);
    b.box(0x00a894,.32,4.74,0,.7,.36,.065);
  });
  // Sculpted Zonai stone coastal arch ruin for distant sea vistas
  define('arch',b=>{
    for(const j of [-1,1]){
      b.cyl(0x9a755e,j*3.8,3.4,0,1.3,7.2,1.0,8);
      b.box(0x165e62,j*3.8,6.7,0,2.3,.7,2.2);
      b.box(0xf4b946,j*3.8,7.1,0,2.45,.22,2.35);
    }
    b.box(0xd9b88a,0,7.7,0,9.8,1.15,2.1);
    b.box(0x0f8a7f,0,8.35,0,10.2,.35,2.25);
    b.box(0x70b848,0,8.68,0,8.8,.32,1.75);
  });

  for(let s=-24;s<max;s+=4){
    const x=roadX(s),{h,left,right,road}=rows[rowIndex(s)];
    if(s%8===0){
      for(const j of [-1,1]) place('post',x+j*(road+.64),h,-s,1);
      place('mountain',x-left-4,h-10,-s,7+rnd()*6,rnd(),12+rnd()*14,9+rnd()*5);
      place('rock',x+right+1.2,SEA,-s,1.1+rnd()*3,rnd(),2.2+rnd()*2);
    }
    const side=rnd()>.51?1:-1;
    if(s<312||s>536) place('pine',x-road-3-rnd()*11,h,-s,rnd()*.98+1,rnd());
    if(s%20===0&&s!==20) place('palm',x+road+2.88,h,-s+(s===0?4:0),1+rnd()*.57,rnd());
    for(let j=0;j<3;j++) place('bush',x+side*(road+1.23+rnd()*2.2),h,-s-rnd()*4,.39+rnd()*.72,rnd()*TAU);
    if(s%72===0&&s>0){
      place('mountain',x+90+rnd()*66,SEA,-s,9+rnd()*20,rnd(),9+rnd()*12);
      place('boat',x+36+rnd()*40,SEA,-s-19,1.14+rnd(),rnd());
    }
    if(s%180===96){
      place('arch',x+right+22+rnd()*18,SEA-.6,-s,1.65+rnd()*.45,rnd()*.8-.4);
    }
  }
  for(const [x,s,h,r] of [[32,48,8.4,10],[40,53,10.4,7],[45,56,7.3,8],[109,8,10,11],[88,79,12,19]]){
    place('mountain',x,SEA,-s,r,0,h);
    for(let i=0;i<5;i++) place('pine',x+rnd()*8-4,SEA+h-.15,-s+rnd()*8-4,.62+rnd()*.92,rnd());
  }
  place('boat',47,SEA,-5,1.54);
  place('boat',68,SEA,-46,1.76);

  // Designer coastal lighthouse with glowing beacon lamp & rotating sunlit volumetric beam
  const tower=batch(),white=0xfff8e2,scarlet=0xe8482c,navy=0x1b3d4e,gold=0xffc542;
  tower.cyl(0x886a56,0,-.8,0,2.75,1.8,2.45,12);
  for(let i=0;i<5;i++) tower.cyl(i%2?scarlet:white,0,i*2.18,0,2.18-i*.163,2.18,2.017-i*.163,16);
  tower.cyl(navy,0,9.93,0,2.08,.44,2.08,16);
  tower.cyl(gold,0,10.22,0,2.14,.14,2.14,16);
  tower.cyl(0xffdf6e,0,11.05,0,1.06,1.85,1.06,16);
  for(let i=0;i<8;i++) tower.cyl(navy,Math.cos(i*PI/4)*1.14,11.05,Math.sin(i*PI/4)*1.14,.09,2.05);
  tower.cyl(scarlet,0,12.55,0,1.92,1.5,.1,16);
  tower.cyl(gold,0,13.56,0,.08,1.1);
  tower.box(scarlet,.7,13.84,0,1.4,.54,.09);
  const beacon=tower.mesh(scene,{roughness:.38,metalness:.22});beacon.position.set(33,3.43,-49);
  const lampBeam=new THREE.Mesh(
    new THREE.ConeGeometry(4.2,28,16,1,true),
    new THREE.MeshBasicMaterial({color:0xffe99c,transparent:true,opacity:.15,side:THREE.DoubleSide,depthWrite:false})
  );
  lampBeam.rotation.z=PI/2;lampBeam.position.set(14,11.1,0);
  const beamPivot=new THREE.Group();beamPivot.position.set(33,3.43,-49);beamPivot.add(lampBeam);scene.add(beamPivot);

  for(const name in types){
    const {base,chunks}=types[name];
    for(const list of chunks.values()){
      const inst=new THREE.InstancedMesh(base.geometry,base.material,list.length);
      inst.castShadow=inst.receiveShadow=true;
      list.forEach((m,i)=>inst.setMatrixAt(i,m));inst.computeBoundingSphere();chunksInScene.push(inst);scene.add(inst);
    }
  }

  // Sculpted Ghibli cumulus clouds with warm cream tops & soft cool sky-blue undersides
  const clouds=new THREE.Group();scene.add(clouds);
  const sky=batch();
  for(let i=0;i<36;i++){
    const angle=TAU*i/36,d=136+rnd()*92,y=18+rnd()*56;
    for(let j=-3;j<=3;j++){
      const u=angle+j*.042,big=1.38-Math.abs(j)*.22;
      const sx=9+rnd()*6,sy=(6+rnd()*5.5)*big,sz=10+rnd()*3;
      const cx=Math.sin(u)*d,cy=y+big*4,cz=Math.cos(u)*d;
      sky.orb(0xd6ebff,cx,cy-sy*.26,cz,sx*1.04,sy*.68,sz*1.04);
      sky.orb(0xfffaf0,cx,cy+sy*.24,cz,sx*.96,sy*.78,sz*.96);
    }
  }
  const cloud=sky.mesh(clouds,{emissive:0x607082,roughness:1,metalness:0}); cloud.castShadow=cloud.receiveShadow=false;

  const gulls=[];
  for(let i=0;i<10;i++){
    const wing=batch();
    for(const j of [-1,1]){
      wing.box(0xfff9e6,j*.42,0,0,.97,.084,.273,0,0,.36*j);
      wing.box(0x285168,j*1,.12,0,.36,.091,.199,0,0,-.28*j);
    }
    const bird=wing.mesh(scene);bird.castShadow=false;gulls.push(bird);
  }

  // Upgraded Ceremonial Zonai Showroom framing obelisks & sunlit festival pennants
  const decor=new THREE.Group();scene.add(decor);
  const poles=batch();
  for(const j of [-1,1]){
    const X=7.15*j;
    // Carved stone & bronze Zonai showroom obelisk pillar
    poles.box(0x183948,X,.32,-2.2,1.15,.64,1.15);
    poles.box(0xf4ba43,X,.68,-2.2,1.02,.12,1.02);
    poles.cyl(0x693b22,X,2.9,-2.2,.12,5.6,.09,8);
    for(const y of [.95,4.92,5.42]) poles.cyl(0xf8b93a,X,y,-2.2,.18,.18,.18,8);
    poles.box(0xffd668,X,5.88,-2.2,.36,.36,.36,PI/4,PI/4,0);
    poles.box(0x5effde,X,5.88,-2.2,.22,.22,.22,PI/4,PI/4,0);
    for(let i=0;i<11;i++){
      const t=i/11,x=X+j*9*t,y=5.12-3*t+4*t*t;
      poles.box(0x684427,x+j*.407,y,-2.2-t*5,.99,.045,.043,0,.51*j,j*(-3+8*t)/10);
      poles.cyl([0xf2522e,0xffc736,0x00b08b,0xfffbe4][i%4],x,y-.47,-2.2-t*5,.001,.96,.467,3,0,.42*j);
    }
    poles.box(0x096d6b,X,3.55,-2.2,.96,2.52,.06);
    poles.box(0xfac03f,X,2.35,-2.2,1.0,.14,.09);
    poles.box(0xfac03f,X,4.72,-2.2,1.0,.14,.09);
    poles.box(0xffe07d,X,3.62,-2.14,.58,.58,.06,0,0,PI/4);
    poles.box(0x16a892,X,3.62,-2.09,.32,.32,.05,0,0,PI/4);
    poles.box(0x7effe6,X,3.62,-2.05,.15,.15,.04,0,0,PI/4);
  }
  poles.mesh(decor,{roughness:.38,metalness:.26});decor.rotation.y=-1.06;decor.position.y=-.47;

  return {decor,update(camera,t){
    beamPivot.rotation.y=t*.72;
    for(const chunk of chunksInScene){
      const bounds=chunk.boundingSphere;
      chunk.visible=bounds.center.distanceToSquared(camera.position)<(248+bounds.radius)**2;
    }
    clouds.position.set(camera.position.x+Math.sin(t*.028)*5,0,camera.position.z);
    gulls.forEach((o,i)=>{
      const a=t*.21+i*2.41;
      o.position.set(23+i*2+Math.sin(a)*15,8+i*1.16+Math.sin(a*4),camera.position.z-44+Math.cos(a)*14);
      o.rotation.set(0,PI/2+a,.28*Math.cos(a));o.scale.y=.65+Math.sin(t*3+i)*.54;
    });
  }};
}

export const GATES=[100,200,300,500,800,950];
function gates(scene){
  for(const s of GATES){
    const g=new THREE.Group(),b=batch();
    const x=roadX(s),h=sampleWorldHeight(x,-s).height;
    g.position.set(x,h,-s);g.rotation.y=roadYaw(s);scene.add(g);
    for(const j of [-1,1]){
      b.box(0x164950,j*8.75,.42,0,.72,15.8,.8);
      b.box(0x12c896,j*8.75,4.9,.43,.28,5.7,.09);
      b.box(0xffc64e,j*8.75,7.48,0,1.18,.42,1.08);
      b.box(0x146d5f,j*7.55,7,0,.64,3.5,.66,0,0,-j*.81);
      b.box(0xffdf7a,j*8.75,8.55,0,.9,.9,.9,0,0,PI/4);
    }
    b.box(0x0c4f58,0,8.42,0,18.6,1.02,.76);
    b.box(0xffc43d,0,8.98,0,19.1,.2,.88);b.mesh(g,{roughness:.36,metalness:.32});
    const map=texture(512,160,c=>{
      c.fillStyle='#06585c';c.fillRect(0,0,512,160);c.strokeStyle='#ffdf82';c.lineWidth=10;c.strokeRect(6,6,500,148);
      c.fillStyle='#fff9d4';c.font='bold 98px Microsoft YaHei, sans-serif';c.textAlign='center';c.fillText(s+' 米',256,114);
    });
    const label=new THREE.Mesh(new THREE.PlaneGeometry(6.44,2),new THREE.MeshBasicMaterial({map}));
    label.position.set(0,8.49,.48);g.add(label);
  }
}

export const coastRings=[[17],[44,0,7.26],[57,0,8.55],[84],[118,-2],[153,3],[203],[226],
    [265,0,6],[319,0,7],[354,-2],[395,-17],[448,-17],[473,2],[488],[523,0,14],[540,2,19],
    [565],[612,-3],[660],[710,2],[738],[790,0,10],[821],[866,2],[912,0,7],[946],[977,25],[1008]];
function props(scene){
  const rings=[],crates=[];
  const rim=new THREE.Mesh(new THREE.TorusGeometry(1.96,.182,10,40),new THREE.MeshStandardMaterial({
    color:0xffc322,emissive:0xff8400,emissiveIntensity:.64,metalness:.46,roughness:.22
  }));
  const line=new THREE.Mesh(new THREE.TorusGeometry(1.96,.056,6,40),new THREE.MeshBasicMaterial({color:0xfffed0}));
  line.position.z=.165;rim.add(line);
  const shine=new THREE.Mesh(new THREE.TorusGeometry(1.96,.33,7,32),
    new THREE.MeshBasicMaterial({color:0xffcc42,transparent:true,opacity:.26,depthWrite:false}));
  rim.add(shine);
  for(const [s,x=0,y=2.16] of coastRings){
    const r=rim.clone();r.position.set(roadX(s)+x,sampleWorldHeight(roadX(s)+x,-s).height+y,-s);scene.add(r);
    rings.push(r);
  }
  const b=batch();
  b.box(0xa45623,0,0,0,1.19,1.19,1.19);
  for(const j of [-1,1]){
    for(const k of [-1,1]){
      b.box(0xf8af4d,j*.523,k*.523,0,.182,.18,1.25);
      b.box(0xe38b37,0,j*.523,k*.523,1.25,.189,.182);
      b.box(0xffb553,j*.523,0,k*.523,.182,1.25,.18);
    }
    b.box(0xfaaa46,0,0,.605*j,1.253,.148,.057,0,0,.785);
    b.box(0xf6a44b,.605*j,0,0,.057,.148,1.253,.785);
    b.box(0xffcf6f,0,0,.607*j,1.253,.148,.063,0,0,-.785);
  }
  const box=b.mesh(null,finish('wood'));
  for(const home of cratePositions()){
    const m=box.clone();m.position.copy(home);scene.add(m);crates.push(m);
  }
  return {rings,crates};
}

// Skyway owns the original art and updates ball transforms. Bind a mesh by
// its physics pose on the first break, then reuse it across race resets.
function slopeVisibility(park){
  const meshes={boulder:[],pin:[]};
  return arena=>{
    for(const group of [arena.balls,arena.pins])group.forEach((o,i)=>{
      const slots=meshes[o.kind];
      if(!slots[i]&&o.until){
        const p=(o.rb??o.col).translation();
        park.traverseVisible(m=>{
          if(m.isMesh&&m.position.distanceToSquared(p)<1e-6)slots[i]=m;
        });
      }
      if(slots[i])slots[i].visible=!o.until;
    });
  };
}

function supplyView(scene){
  const b=batch(),pose=new THREE.Object3D();
  b.box(0x925023,0,0,0,1.18,1.18,1.18);
  for(const j of [-1,1]){
    for(const k of [-1,1]){
      b.box(0xf5ac4e,j*.53,k*.53,0,.17,.17,1.24);
      b.box(0xe48a3b,0,j*.53,k*.53,1.24,.17,.17);
      b.box(0xffc466,j*.53,0,k*.53,.17,1.24,.17);
    }
    b.box(0x086358,j*.24,0,0,.12,1.21,1.21);
    b.box(0x22e8b8,j*.24,0,0,.047,1.23,1.23);
    b.box(0x174746,0,0,j*.62,.61,.61,.046,0,0,PI/4);
    b.box(0xffdf69,0,0,j*.65,.49,.12,.045);
    b.box(0xffdf69,0,0,j*.65,.12,.49,.045);
  }
  const base=b.mesh(null,finish('wood'));
  let boxes;
  return (run,camera)=>{
    if(boxes)boxes.count=0;
    if(!run)return;
    const {crates}=run.arena;
    if(!boxes||boxes.instanceMatrix.count<crates.length){
      if(boxes){boxes.removeFromParent();boxes.dispose();}
      boxes=new THREE.InstancedMesh(base.geometry,base.material,crates.length);
      boxes.count=0;boxes.frustumCulled=false;boxes.castShadow=boxes.receiveShadow=true;
      scene.add(boxes);
    }
    for(const o of crates)if(o.energy&&!o.hit){
      pose.position.copy(o.rb.translation());
      if(camera.position.distanceToSquared(pose.position)>220**2)continue;
      pose.quaternion.copy(o.rb.rotation());pose.updateMatrix();
      boxes.setMatrixAt(boxes.count++,pose.matrix);
    }
    if(boxes.count)boxes.instanceMatrix.needsUpdate=true;
  };
}

export function makeWorld(scene){
  const mist=new THREE.Fog(0xc6f0ff,62,258);
  const horizon=new THREE.Fog(0xdbefff,285,1280);
  const fogCoast=new COL(0xc6f0ff),fogParkour=new COL(0xe2eefc);
  const fogLow=new COL(0xc8f4f2),fogMid=new COL(0xeadcc8),fogHigh=new COL(0xc9d5f4);

  const mountain=new THREE.Group();scene.add(mountain);
  const valleyRoot=new THREE.Group(),valleyFog=new THREE.Fog(0xd8f4ec,115,740);
  scene.add(valleyRoot);
  let syncValley;
  let ascent;
  const coast=new THREE.Group(),park=new THREE.Group(),display=new THREE.Group();
  scene.add(coast,park,display);

  // Adaptive three-point cinematic outdoor lighting rig
  const hemi=new THREE.HemisphereLight(0xcbeaff,0xffcf94,1.52);
  scene.add(hemi);
  const rim=new THREE.DirectionalLight(0xffbe7d,1.72);
  rim.position.set(-9,6,-12);scene.add(rim);
  const sun=new THREE.DirectionalLight(0xffe9c4,2.52);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-18,right:18,bottom:-18,top:18,near:.5,far:92});
  sun.shadow.normalBias=.022;sun.shadow.bias=-.00028;sun.shadow.radius=2.2;
  scene.add(sun,sun.target);

  const sunWarm=new COL(0xffe5b5),sunNoon=new COL(0xfff1d6),sunSummit=new COL(0xffd592);
  const hemiSkyNoon=new COL(0xcbeaff),hemiSkyGold=new COL(0xb9dcff),hemiSkyHigh=new COL(0x9fc2ff);
  const hemiGroundNoon=new COL(0xffd39c),hemiGroundGold=new COL(0xffbd80);

  const atmosphere=skySea(scene),view=scenery(coast),pad=platform(scene);
  course(coast);gates(coast);showroom(display);
  const objects=props(coast),sync=skyway(park);
  const syncSlope=slopeVisibility(park),syncSupplies=supplyView(scene);
  const cells=new THREE.Group();coast.add(cells);
  const syncCells=festival(cells,'coast');
  scene.add(view.decor);
  islands(display,new THREE.Vector3(0,6,0),125);

  return {sun,quality(high){
      const n=high?2048:1024;
      if(sun.shadow.mapSize.x!==n){
        sun.shadow.map?.dispose();sun.shadow.map=null;sun.shadow.mapSize.set(n,n);
      }
      scene.environmentIntensity=high?.82:.44;
    },reset(){objects.rings.forEach(r=>r.visible=true);},
    update(camera,t,map,run,title){
      syncSupplies(run,camera);
      const sky=map!=='coast',driving=!!run;
      const alt=run?run.car.pos.y:24;
      mountain.visible=driving&&map==='trials';
      valleyRoot.visible=driving&&map==='highland';
      scene.fog=valleyRoot.visible?valleyFog:sky?horizon:mist;
      coast.visible=!sky;park.visible=map==='parkour'&&driving;display.visible=sky&&!driving;
      view.decor.visible=title;pad.visible=!driving;
      if(pad.visible&&pad.userData.tick)pad.userData.tick(t);

      // Adapt sky atmosphere, fog tint, and sunlight warmth to map & climbing altitude
      atmosphere(camera,t,map==='highland'&&!driving?'parkour':map,alt);
      rim.color.setHex(valleyRoot.visible?0xffd99c:0xffbe7d);
      if(valleyRoot.visible){
        sun.color.setHex(0xfff4d6);hemi.color.setHex(0xcdf0ff);hemi.groundColor.setHex(0x8cc27a);
      }else if(map==='trials'&&driving){
        const p=THREE.MathUtils.clamp((alt-24)/315,0,1);
        horizon.color.lerpColors(p<.5?fogLow:fogMid,p<.5?fogMid:fogHigh,p<.5?p*2:(p-.5)*2);
        sun.color.lerpColors(sunNoon,sunSummit,p);
        hemi.color.lerpColors(hemiSkyNoon,hemiSkyHigh,p);
        hemi.groundColor.lerpColors(hemiGroundNoon,hemiGroundGold,p);
      }else if(sky){
        horizon.color.copy(fogParkour);
        sun.color.copy(sunWarm);
        hemi.color.copy(hemiSkyGold);hemi.groundColor.copy(hemiGroundGold);
      }else{
        mist.color.copy(fogCoast);
        sun.color.copy(sunNoon);
        hemi.color.copy(hemiSkyNoon);hemi.groundColor.copy(hemiGroundNoon);
      }

      if(run)sun.target.position.copy(run.car.pos);else sun.target.position.set(0,0,0);
      sun.position.copy(sun.target.position).add(new THREE.Vector3(17,29,14));
      if(valleyRoot.visible){
        sun.position.copy(sun.target.position).add(new V3(.56,.44,-.70).multiplyScalar(38));
        syncValley??=valley(valleyRoot);syncValley(run,camera,t,sun.shadow.mapSize.x>=2048);return;
      }
      if(mountain.visible){
        ascent??=tower(mountain);ascent(run,camera,t);return;
      }
      if(sky){
        if(driving){sync(run,t,camera);syncSlope(run.arena);}
        return;
      }
      view.update(camera,t);
      objects.rings.forEach((r,i)=>{
        if(run?.online)r.visible=!run.rings.has(i);
        r.rotation.y=t*1.34+r.position.z*.012;
      });
      cells.visible=!!run;
      if(!run)return;
      syncCells(run,camera);
      objects.crates.forEach((o,i)=>{
        const rb=run.arena.crates[i].rb;
        o.position.copy(rb.translation());o.quaternion.copy(rb.rotation());
        o.visible=rb.isEnabled()&&o.position.y>SEA-1;
      });
    },
    collect(run,onHit){
      if(run.park||run.trials||run.highland)return;
      for(const r of objects.rings)if(r.visible&&run.car.pos.distanceToSquared(r.position)<6.76){
        r.visible=false;run.score+=200;onHit('ring',r.position);
      }
    }
  };
}

// The near model shares the driver's rig. At racing distances a single
// vertex-colour mesh preserves the silhouette of this particular blueprint (including battery!).
function silhouette(plan){
  const b=batch(),colors={frame:0xd8903b,moto_wheel:0x142c38,wheel:0x1c343a,wing:0xfff2d0,fin:0xe67030,
    small_wheel:0x243540,monster_wheel:0x14222d,
    seat:0x27d9b1,thruster:0x10645b,balloon:0xff8045,bumper:0x158d88,spring:0xe18d27,stabilizer:0x17c788,battery:0x00ddb8};
  for(const p of plan){
    const size=PARTS[p.type].size;
    if(p.type==='balloon')b.ball(colors.balloon,p.x,p.y+.64,p.z,.55,1,.55);
    else if(p.type==='small_wheel'||p.type==='monster_wheel'){
      const {radius,width,restOff}=PARTS[p.type];
      b.cyl(colors[p.type],p.x,p.y+radius-.88-restOff,p.z,radius,width,radius,12,0,-p.rot*PI/2,PI/2);
    }
    else b.box(colors[p.type]??0x88bbaa,p.x,p.y,p.z,...size);
  }
  const mesh=b.mesh();mesh.castShadow=mesh.receiveShadow=false;
  return mesh;
}
export class RivalsView{
  constructor(scene){this.scene=scene;this.items=[];}
  clear(){
    this.items.forEach(({rig,low,label})=>{disposeTree(rig);disposeTree(low);label.remove();});
    this.items=[];
  }
  update(run,camera,fx,dt){
    if(this.items.length!==run.bots.length||this.items[0]?.bot!==run.bots[0]){
      this.clear();
      this.items=run.bots.map(bot=>{
        const plan=bot.car.plan,rig=makeCar(plan),low=silhouette(plan);
        this.scene.add(rig,low);
        const label=document.createElement('span');
        label.className='rival';document.getElementById('rivals').append(label);
        const height=1.16+Math.max(...plan.map(p=>p.y+(p.type==='balloon'?1.6:.6)));
        return {bot,rig,low,label,height};
      });
    }
    camera.updateMatrixWorld();
    // Reserve the actual HUD and thumb controls before placing name tags.
    // Batch layout reads before any per-label text or visibility changes.
    if(!this.items.length)return;
    this.hud??=Array.from(document.querySelectorAll(
      '#dials,#actions,#drive .orient,#power,.valve,.touch-left,.touch-right,#flight,#combat,#fuel,.keytip,#utility'));
    const hud=this.hud.map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
    const placed=[];
    for(const item of this.items){
      const {bot,rig,low,label,height}=item,{car,pos}=bot;
      const d=pos.distanceTo(camera.position);
      const visible=d<950&&!bot.delay;
      rig.visible=visible&&!bot.far&&d<64;
      low.visible=visible&&!rig.visible;
      label.hidden=true;
      if(!visible)continue;
      if(rig.visible){
        car.sync(rig,dt);
        if(bot.time==null&&dt)fx.trail(car,dt);
        if(bot.pickup&&bot.pickup!==item.pickup&&run.time-bot.pickup.time<.15){
          item.pickup=bot.pickup;fx.burst(item.pickup.kind,car.pos,22);
        }
      }else{
        low.position.copy(pos);low.quaternion.copy(bot.q);
      }
      if(d>100||bot.far)continue;
      const pin=pos.clone().addScaledVector(car.up,height).project(camera);
      if(Math.abs(pin.z)>1||Math.abs(pin.x)>.92||pin.y>.93||pin.y<-.68)continue;
      const x=(pin.x+1)*.5*innerWidth,y=(1-pin.y)*.5*innerHeight;
      const half=22+6*bot.name.length;
      if(x<half||x>innerWidth-half||y<28)continue;
      if(hud.some(r=>x+half>r.left&&x-half<r.right&&y>r.top-3&&y-28<r.bottom))continue;
      if(placed.some(p=>Math.abs(p.x-x)<p.half+half&&Math.abs(p.y-y)<28))continue;
      placed.push({x,y,half});
      label.hidden=false;
      label.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-100%)';
      label.style.opacity=Math.min(1,(100-d)/44);
      if(item.rank!==bot.rank){
        item.rank=bot.rank;label.textContent=(bot.human?'◆ ':'')+('①②③④⑤⑥⑦⑧'[bot.rank-1]||bot.rank||'–')+' '+bot.name;
      }
    }
  }
}
