import * as THREE from '../vendor/three.module.min.js';
import {batch,makeCar,disposeTree,PARTS} from './parts.js';

import {tower,islands} from './tower.js';
import {skyway,showroom} from './skyway.js';
import {course,SEA,rows,rowIndex,roadX,roadYaw,sampleWorldHeight,cratePositions,max} from './coast.js';
export {RAMPS,roadX,roadYaw,sampleWorldHeight,SEA} from './coast.js';
const PI=Math.PI,TAU=PI*2;
function texture(w,h,draw){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  return map;
}
function platform(scene){
  const map=texture(2048,2048,c=>{
    c.translate(768,768);
    const circle=(r,w,color)=>{c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();};
    c.fillStyle='#ffe2a8';c.fillRect(-768,-768,2048,2048);
    for(let i=0;i<48;i++){
      c.rotate(TAU/48);c.fillStyle=['#f2ce90','#f5d79c','#ffe4ac','#f9d596'][i%4];
      c.beginPath();c.moveTo(0,0);c.arc(0,0,769,0,TAU/48);c.fill();
      c.fillStyle='#dbae75';c.fillRect(370,-1.3,405,2.6);
    }
    circle(752,36,'#946340');circle(743,18,'#ffc859');
    circle(704,58,'#167e79');circle(701,3,'#ffe4a0');circle(666,9,'#ae7141');
    circle(598,4,'#ce9859');circle(455,3,'#daa664');circle(360,22,'#e6b374');
    circle(354,10,'#fff1c4');circle(343,6,'#c89350');
    c.fillStyle='#f7d499';c.beginPath();c.arc(0,0,340,0,TAU);c.fill();
    for(let i=0;i<24;i++){
      c.rotate(TAU/24);
      c.save(); c.translate(705,0);c.rotate(PI/4);
      c.fillStyle='#ffe38d';c.fillRect(-18,-18,36,36);c.fillStyle='#1ca28c';c.fillRect(-9,-9,18,18);
      c.restore();
      c.fillStyle=i%3?'#fff5c9':'#ba7e42';c.fillRect(603,-4,38,8);
      if(!(i%3)){c.save();c.translate(418,0);c.rotate(PI/4);c.fillStyle='#c88b4d';c.fillRect(-20,-20,40,40);c.restore();}
    }
  });
  const disk=new THREE.Mesh(new THREE.CircleGeometry(6.25,96),new THREE.MeshLambertMaterial({map}));
  disk.rotation.x=-PI/2;disk.position.y=.012;disk.receiveShadow=true;scene.add(disk);
  return disk;
}
function skySea(scene){
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1500,32,20),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir;
    void main(){
      vec3 d=normalize(dir);
      vec3 col=mix(vec3(.93,1.,.98),vec3(.24,.79,1.),smoothstep(-.07,.2,d.y));
      col=mix(col,vec3(.075,.46,.93),smoothstep(.14,.62,d.y));
      float sun=max(0.,dot(d,normalize(vec3(.7,.28,-.6))));
      gl_FragColor=vec4(col+vec3(1.,.88,.46)*(pow(sun,18.)*.16+pow(sun,170.)*.8+smoothstep(.998,.999,sun)*2.),1.);
    }`
  }));
  sky.renderOrder=-10;scene.add(sky);
  const time={value:0};
  // Procedural wind ripples perturb the real PMREM reflections. Keep the
  // stylised bands and flecks of light of the original coastal playground.
  const water=new THREE.MeshStandardMaterial({color:0x13cacc,roughness:.27,metalness:.26});
  water.onBeforeCompile=shader=>{
    shader.uniforms.waterClock=time;
    shader.vertexShader='varying vec3 seaPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nseaPos=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 seaPos; uniform float waterClock;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec2 w=seaPos.xz;
        float rangeM=distance(cameraPosition,seaPos);
        w.x+=.35*sin(waterClock*1.5+w.y);
        vec2 phase=vec2(w.x*.43+w.y*.8+waterClock,w.y*1.52-waterClock*.95+w.x*.29);
        float wave=sin(phase.x)+sin(phase.y);
        float coast=smoothstep(22.,155.,rangeM);
        diffuseColor.rgb=mix(vec3(.008,.54,.45),vec3(.003,.18,.42),coast)*(1.+.053*floor(wave*1.6));
        vec2 cell=w*vec2(.31,1.68);
        float seed=fract(sin(dot(floor(cell),vec2(43.23,78.48)))*23942.28);
        float speck=smoothstep(.72,1.,sin(waterClock*2.+seed*55.+wave))*(1.-smoothstep(.03,.13,length(fract(cell)-.5)));
        totalEmissiveRadiance+=vec3(.6,1.,1.)*speck*step(.55,seed);
      `)
      .replace('#include <normal_fragment_maps>',`
        vec2 slope=.11*cos(phase)*(1.-.79*coast);
        normal=normalize(mat3(viewMatrix)*vec3(slope.x,1.,slope.y));
      `);
  };
  const sea=new THREE.Mesh(new THREE.PlaneGeometry(3300,3300),water);
  sea.position.set(0,SEA,-500); sea.rotation.x=-PI/2;scene.add(sea);
  return (camera,t)=>{
    time.value=t;sky.position.copy(camera.position);
    sea.position.set(camera.position.x,SEA,camera.position.z);
  };
}
function scenery(scene){
  let seed=34898;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const types={},chunksInScene=[];
  function define(name,draw){
    const b=batch();draw(b);types[name]={base:b.mesh(),chunks:new Map()};
  }
  const temp=new THREE.Object3D();
  function place(name,x,y,z,size,rot=0,h=size,w=size){
    temp.position.set(x,y,z);temp.rotation.set(0,rot,0);temp.scale.set(w,h,size);temp.updateMatrix();
    const groups=types[name].chunks, key=Math.floor(-z/94);
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(temp.matrix.clone());
  }
  define('pine',b=>{
    b.cyl(0x884931,0,.86,0,.21,1.72,.118,7);
    for(let i=0;i<3;i++) b.cyl([0x108467,0x20a75f,0x65c942][i],0,1.6+i*.78,0,1.21-.23*i,1.98,.02,7);
  });
  define('palm',b=>{
    b.cyl(0xaf622f,0,1.76,0,.195,3.75,.125,8,0,0,.13);
    for(let i=0;i<9;i++){
      const t=i*TAU/9,c=i%2?0x6ec52c:0x15aa5f;
      for(let j=0;j<2;j++){
        const l=j?1.41 : 0.53;
        b.ball(c,-.23+Math.sin(t)*l,3.72+i%2*.35-j*.145,Math.cos(t)*l,.42,.116,.72,j ? 0.56:-.27,t);
      }
    }
    for(let i=0;i<3;i++) b.ball(0xe98520,-.35+i*.13,3.44,.17*i,.192,.222,.195);
  });
  define('rock',b=>b.ball(0x97755e,0,.22,0,.87,1.1,1,.17,.21,.09));
  define('mountain',b=>{
    b.cyl(0x967b70,0,.33,0,1.3,.95,.83,9);
    b.cyl(0xc49472,0,.73,0,.91,.28,.84,9);
    b.cyl(0x80be42,0,.88,0,.87,.18,.74,9);
    b.cyl(0xa0d74e,0,.984,0,.75,.048,.7,9);
  });
  define('post',b=>{
    b.box(0x845331,0,.42,0,.226,.88,.226);
    b.box(0xfffae1,0,.67,0,.24,.31,.24);
    b.box(0xf37629,0,.69,0,.25,.125,.25);
    b.box(0x2c7463,0,.92,0,.276,.09,.276);
  });
  define('bush',b=>{
    b.ball(0x43a735,0,.32,0,.89,.57,.56);
    b.ball(0x87cf26,.48,.49,.08,.63,.61,.49);
    b.ball(0xb3dd40,-.43,.22,.25,.62,.4,.51);
    for(let j=0;j<6;j++) b.ball(j%2?0xfff9ca:0xffb91f,rnd()*1.55-.67,.36+rnd()*.46,.385,.082,.099,.088);
  });
  define('boat',b=>{
    b.cyl(0x974621,0,.21,0,.77,.56,1.16,7);
    b.cyl(0xfffaf1,0,.54,0,1.17,.15,1.19,7);
    b.cyl(0x865130,0,2.4,0,.049,4.8,.049,7);
    b.cyl(0xfff4d5,.04,2.65,0,.963,3.6,0,3);
    b.box(0xff5d31,.31,4.7,0,.67,.35,.062);
  });
  for(let s=-24;s<max;s+=4){
    const x=roadX(s),{h,left,right,road}=rows[rowIndex(s)];
    if(s%8===0){
      for(const j of [-1,1]) place('post',x+j*(road+.61),h,-s,1);
      place('mountain',x-left-4,h-10,-s,7+rnd()*6,rnd(),12+rnd()*14,9+rnd()*5);
      place('rock',x+right+1,SEA,-s,1+rnd()*3,rnd(),2+rnd()*2);
    }
    const side=rnd()>.51?1:-1;
    if(s<312||s>536) place('pine',x-road-3-rnd()*11,h,-s,rnd()*.98+1,rnd());
    if(s%20===0&&s!==20) place('palm',x+road+2.88,h,-s+(s===0?4:0),1+rnd()*.57,rnd());
    for(let j=0;j<3;j++) place('bush',x+side*(road+1.23+rnd()*2.2),h,-s-rnd()*4,.39+rnd()*.72,rnd()*TAU);
    if(s%72===0&&s>0){
      place('mountain',x+90+rnd()*66,SEA,-s,9+rnd()*20,rnd(),9+rnd()*12);
      place('boat',x+36+rnd()*40,SEA,-s-19,1.14+rnd(),rnd());
    }
  }
  for(const [x,s,h,r] of [[32,48,8.4,10],[40,53,10.4,7],[45,56,7.3,8],[109,8,10,11],[88,79,12,19]]){
    place('mountain',x,SEA,-s,r,0,h);
    for(let i=0;i<5;i++) place('pine',x+rnd()*8-4,SEA+h-.15,-s+rnd()*8-4,.62+rnd()*.92,rnd());
  }
  place('boat',47,SEA,-5,1.54);
  place('boat',68,SEA,-46,1.76);
  const tower=batch(),white=0xfff8de,scarlet=0xf44326,navy=0x244657;
  for(let i=0;i<5;i++) tower.cyl(i%2?scarlet:white,0,i*2.18,0,2.18-i*.163,2.18,2.017-i*.163);
  tower.cyl(navy,0,9.93,0,2,.4,2);
  tower.cyl(0xffce4c,0,11,0,1.06,1.8,1.06);
  for(let i=0;i<8;i++) tower.cyl(navy,Math.cos(i*PI/4)*1.1,11,Math.sin(i*PI/4)*1.1,.089,2);
  tower.cyl(scarlet,0,12.5,0,1.85,1.44,.1);
  tower.cyl(navy,0,13.51,0,.066,1);
  tower.box(scarlet,.68,13.77,0,1.36,.54,.09);
  const beacon=tower.mesh(scene);beacon.position.set(33,3.43,-49);
  for(const name in types){
    const {base,chunks}=types[name];
    for(const list of chunks.values()){
      const inst=new THREE.InstancedMesh(base.geometry,base.material,list.length);
      inst.castShadow=inst.receiveShadow=true;
      list.forEach((m,i)=>inst.setMatrixAt(i,m));inst.computeBoundingSphere();chunksInScene.push(inst);scene.add(inst);
    }
  }
  const clouds=new THREE.Group();scene.add(clouds);
  const sky=batch();
  for(let i=0;i<32;i++){
    const angle=TAU*i/32,d=132+rnd()*85,y=14+rnd()*52;
    for(let j=-3;j<=3;j++){
      const u=angle+j*.042,big=1.35-Math.abs(j)*.23;
      sky.ball(0xfffefa,Math.sin(u)*d,y+big*4,Math.cos(u)*d,9+rnd()*6,(6+rnd()*6)*big,10);
    }
  }
  const cloud=sky.mesh(clouds,{emissive:0x727d83}); cloud.castShadow=cloud.receiveShadow=false;
  const gulls=[];
  for(let i=0;i<9;i++){
    const wing=batch();
    for(const j of [-1,1]){
      wing.box(0xfff9e4,j*.42,0,0,.97,.084,.273,0,0,.36*j);
      wing.box(0x315970,j*1,.12,0,.36,.091,.199,0,0,-.28*j);
    }
    const bird=wing.mesh(scene);bird.castShadow=false;gulls.push(bird);
  }
  const decor=new THREE.Group();scene.add(decor);
  const poles=batch();
  for(const j of [-1,1]){
    const X=6.98*j;
    poles.cyl(0x693b22,X,2.68,-2,.111,5.36,.085,8);
    for(const y of [.3,.65,4.87,5.28]) poles.cyl(0xf6ae32,X,y,-2,.156,.164);
    poles.ball(0xffcf64,X,5.53,-2,.182,.225,.182);
    for(let i=0;i<11;i++){
      const t=i/11,x=X+j*9*t,y=5.01-3*t+4*t*t;
      poles.box(0x684427,x+j*.407,y,-2-t*5,.99,.045,.043,0,.51*j,j*(-3+8*t)/10);
      poles.cyl([0xf4532c,0xffc324,0x00ad85,0xfffee6][i%4],x,y-.47,-2-t*5,.001,.96,.467,3,0,.42*j);
    }
    poles.box(0x026e67,X,3.504,-2,.901,2.40,.049);
    poles.box(0xf9bd3a,X,2.44,-2,.936,.12,.08);
    poles.box(0xf9bd3a,X,4.51,-2,.936,.082,.08);
    poles.box(0xffdb71,X,3.65,-1.951,.551,.551,.056,0,0,PI/4);
    poles.box(0x009078,X,3.65,-1.91,.29,.29,.05,0,0,PI/4);
  }
  poles.mesh(decor);decor.rotation.y=-1.06;decor.position.y=-.47;
  return {decor,update(camera,t){
    for(const chunk of chunksInScene){
      const bounds=chunk.boundingSphere;
      chunk.visible=bounds.center.distanceToSquared(camera.position)<(234+bounds.radius)**2;
    }
    clouds.position.set(camera.position.x+Math.sin(t*.03)*4,0,camera.position.z);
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
      b.box(0x165654,j*8.7,.38,0,.64,15.6,.73);
      b.box(0x11be8a,j*8.7,4.9,.39,.3,5.64,.086);
      b.box(0xfdc04b,j*8.7,7.44,0,1.11,.4,1);
      b.box(0x166a58,j*7.55,7,0,.63,3.45,.64,0,0,-j*.81);
    }
    b.box(0x005659,0,8.4,0,18.4,.95,.72);
    b.box(0xffbc36,0,8.92,0,18.9,.17,.82);b.mesh(g);
    const map=texture(512,160,c=>{
      c.fillStyle='#056c64';c.fillRect(0,0,512,160);c.strokeStyle='#ffdb7c';c.lineWidth=10;c.strokeRect(6,6,500,148);
      c.fillStyle='#fff6cb';c.font='bold 98px Microsoft YaHei, sans-serif';c.textAlign='center';c.fillText(s+' 米',256,114);
    });
    const label=new THREE.Mesh(new THREE.PlaneGeometry(6.44,2),new THREE.MeshBasicMaterial({map}));
    label.position.set(0,8.49,.45);g.add(label);
  }
}

function props(scene){
  const rings=[],crates=[];
  const rim=new THREE.Mesh(new THREE.TorusGeometry(1.96,.178,8,36),new THREE.MeshStandardMaterial({
    color:0xffbb15,emissive:0xff8100,emissiveIntensity : 0.56,metalness : 0.16,roughness : 0.27
  }));
  const line=new THREE.Mesh(new THREE.TorusGeometry(1.96,.052,6,36),new THREE.MeshBasicMaterial({color:0xfffec4}));
  line.position.z=.161;rim.add(line);
  const shine=new THREE.Mesh(new THREE.TorusGeometry(1.96,.316,7,32),
    new THREE.MeshBasicMaterial({color:0xffc636,transparent:true,opacity : 0.24,depthWrite:false}));
  rim.add(shine);
  for(const [s,x=0,y=2.16] of [[17],[44,0,7.26],[57,0,8.55],[84],[118,-2],[153,3],[203],[226],
    [265,0,6],[319,0,7],[354,-2],[395,-17],[448,-17],[473,2],[488],[523,0,14],[540,2,19],
    [565],[612,-3],[660],[710,2],[738],[790,0,10],[821],[866,2],[912,0,7],[946],[977,25],[1008]]){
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
  const box=b.mesh();
  for(const home of cratePositions()){
    const m=box.clone();m.position.copy(home);scene.add(m);crates.push(m);
  }
  return {rings,crates};
}
export function makeWorld(scene){
  const mist=new THREE.Fog(0xc1eeff,55,232),horizon=new THREE.Fog(0xc8f4ff,260,1210);
  const mountain=new THREE.Group();scene.add(mountain);
  let ascent;
  const coast=new THREE.Group(),park=new THREE.Group(),display=new THREE.Group();
  scene.add(coast,park,display);
  scene.add(new THREE.HemisphereLight(0xc6e9ff,0xffd39c,1.48));
  const rim=new THREE.DirectionalLight(0xffbf81,1.6);
  rim.position.set(-7,4,-10);scene.add(rim);
  const sun=new THREE.DirectionalLight(0xffedcd,2.42);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-18,right:18,bottom:-18,top:18,near : 0.5,far:90});
  sun.shadow.normalBias=.022;sun.shadow.bias=-.00028;sun.shadow.radius=2;
  scene.add(sun,sun.target);
  const atmosphere=skySea(scene),view=scenery(coast),pad=platform(scene);
  course(coast);gates(coast);showroom(display);
  const objects=props(coast),sync=skyway(park);
  // The festival flags frame either showroom.
  scene.add(view.decor);
  islands(display,new THREE.Vector3(0,6,0),125);
  return {sun,quality(high){
      const n=high?2048:1024;
      if(sun.shadow.mapSize.x!==n){
        sun.shadow.map?.dispose();sun.shadow.map=null;sun.shadow.mapSize.set(n,n);
      }
      scene.environmentIntensity=high?.72:.39;
    },reset(){objects.rings.forEach(r=>r.visible=true);},
    update(camera,t,map,run,title){
      const sky=map!=='coast',driving=!!run;
      mountain.visible=driving&&map==='trials';
      scene.fog=sky?horizon:mist;
      coast.visible=!sky;park.visible=map==='parkour'&&driving;display.visible=sky&&!driving;
      view.decor.visible=title;pad.visible=!driving;
      atmosphere(camera,t);
      if(run)sun.target.position.copy(run.car.pos);else sun.target.position.set(0,0,0);
      sun.position.copy(sun.target.position).add(new THREE.Vector3(17,29,14));
      if(mountain.visible){
        ascent??=tower(mountain);ascent(run,camera);return;
      }
      if(sky){if(driving)sync(run,t,camera);return;}
      view.update(camera,t);
      for(const r of objects.rings)r.rotation.y=t*1.34+r.position.z*.012;
      if(!run)return;
      objects.crates.forEach((o,i)=>{
        const rb=run.arena.crates[i].rb;
        o.position.copy(rb.translation());o.quaternion.copy(rb.rotation());
        o.visible=o.position.y>SEA-1;
      });
    },
    collect(run,onHit){
      if(run.park||run.trials)return;
      for(const r of objects.rings)if(r.visible&&run.car.pos.distanceToSquared(r.position)<6.76){
        r.visible=false;run.score+=200;onHit('ring',r.position);
      }
    }
  };
}

// The near model shares the driver's rig. At racing distances a single
// vertex-colour mesh preserves the silhouette of this particular blueprint.
function silhouette(plan){
  const b=batch(),colors={frame:0xd8903b,moto_wheel:0x142c38,wheel:0x1c343a,wing:0xfff2d0,fin:0xe67030,
    seat:0x27d9b1,thruster:0x10645b,balloon:0xff8045,bumper:0x158d88,spring:0xe18d27,stabilizer:0x17c788};
  for(const p of plan){
    const size=PARTS[p.type].size;
    if(p.type==='balloon')b.ball(colors.balloon,p.x,p.y+.64,p.z,.55,1,.55);
    else b.box(colors[p.type],p.x,p.y,p.z,...size);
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
        if(bot.time==null&&dt)fx.trail(car);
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
      if(x<Math.min(310,innerWidth*.35)&&y<(innerHeight<560?166:256))continue;
      if(placed.some(p=>Math.abs(p.x-x)<91&&Math.abs(p.y-y)<26))continue;
      placed.push({x,y});
      label.hidden=false;
      label.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-100%)';
      label.style.opacity=Math.min(1,(100-d)/44);
      if(item.rank!==bot.rank){
        item.rank=bot.rank;label.textContent='①②③④⑤⑥'[bot.rank-1]+' '+bot.name;
      }
    }
  }
}
