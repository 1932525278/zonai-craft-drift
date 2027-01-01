import * as T from '../vendor/three.module.min.js';

// Four reusable tiles. Bump samples stay linear and albedo is sRGB.
// This cache belongs to the application, never to a disposable car.
const cache=new Map();
export function finish(kind){
  if(typeof document==='undefined')return {};
  if(cache.has(kind))return cache.get(kind);
  let seed=13514;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'),wood=kind==='wood',steel=kind==='steel',brick=kind==='brick';
  const grey=(v,a=1)=>'rgba('+[v,v,v,a].join(',')+')';
  ctx.fillStyle='#f4f4f4';ctx.fillRect(0,0,256,256);
  for(let i=0;i<(brick?850:9800);i++){
    ctx.fillStyle=grey(i%3?85:255,random()*(brick?.09:wood?.13:.27));
    ctx.fillRect(random()*256,random()*256,1+random(),wood?random()*11:1.4);
  }
  if(wood){
    for(let i=0;i<105;i++){
      const x=random()*256;
      ctx.strokeStyle=grey(i%3?50:255,.09+random()*.26);ctx.lineWidth=.4+random()*1.2;
      ctx.beginPath();ctx.moveTo(x,0);ctx.bezierCurveTo(x+18,116,x-17,130,x,256);ctx.stroke();
    }
    for(let j=1;j<=7;j++){
      ctx.beginPath();ctx.ellipse(174,98,2*j,6*j,.1,0,Math.PI*2);
      ctx.strokeStyle=grey(90,.32);ctx.stroke();
    }
  }else if(steel){
    for(let x=8;x<256;x+=16)for(let y=8;y<256;y+=16){
      ctx.save();ctx.translate(x,y);ctx.rotate((x+y)%32?.76:-.76);
      ctx.fillStyle=grey(80,.48);ctx.fillRect(-6,-1,13,4);
      ctx.fillStyle='#ffffff';ctx.fillRect(-6,-2,12,2);ctx.restore();
    }
  }else if(brick){
    for(let i=1;i<4;i++){
      ctx.strokeStyle=grey(90,.1);ctx.lineWidth=1.6;ctx.strokeRect(i,i,256-i*2,256-i*2);
    }
  }else if(kind==='track'){
    ctx.fillStyle=grey(36,.17);
    for(let j=0;j<256;j+=32)ctx.fillRect(j,0,1,256);
  }
  const map=new T.CanvasTexture(canvas),bumpMap=new T.CanvasTexture(canvas);
  for(const texture of [map,bumpMap]){
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=8;texture.userData.shared=true;
  }
  map.colorSpace=T.SRGBColorSpace;
  const opts={map,bumpMap,bumpScale:steel?.32:wood?.19:brick?.08:.21};
  cache.set(kind,opts);return opts;
}

export function environment(renderer,scene){
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.1;renderer.outputColorSpace=T.SRGBColorSpace;
  const dome=new T.Scene();
  const sky=new T.Mesh(new T.SphereGeometry(35,32,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 direction;
    void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 direction;
    void main(){
      vec3 d=normalize(direction);
      vec3 sky=mix(vec3(1.62,1.88,2.),vec3(.21,.56,1.26),smoothstep(.0,.75,d.y));
      vec3 sea=mix(vec3(.025,.45,.52),vec3(.92,.54,.24),smoothstep(.15,.84,-d.y));
      vec3 c=mix(sea,sky,smoothstep(-.04,.045,d.y));
      float beam=max(0.,dot(d,normalize(vec3(.53,.82,.38))));
      c+=vec3(16.,12.,7.)*pow(beam,165.)+vec3(1.4,.87,.35)*pow(beam,12.);
      gl_FragColor=vec4(c,1.);
    }`
  }));
  dome.add(sky);
  const generator=new T.PMREMGenerator(renderer);
  const target=generator.fromScene(dome,0,.1,70);
  scene.environment=target.texture;
  generator.dispose();sky.geometry.dispose();sky.material.dispose();
  return target;
}

// Pack the finish into a vertex attribute. Matte rubber, painted skin,
// brass and luminous inlays can share a single draw call and shadow pass.
export function paint(geo,colors,options){
  const data=new Uint8Array(colors.length);
  const color=new T.Color(),metal=new Set([0xec992b,0xffcd56,0xe8f6e3,0xb9d2d9,0xffb52c,0xd5ebfc]);
  let last=-1,finish;
  for(let i=0;i<colors.length;i+=3){
    const hex=color.fromArray(colors,i).getHex();
    if(hex!==last){
      last=hex;
      finish=metal.has(hex)?[64,199,0]:
        hex===0x79ffde?[61,38,197]:hex===0x104450?[35,182,0]:
        [0x182632,0x304353,0x293947].includes(hex)?[217,13,0]:
        [0x19323b,0x415666].includes(hex)?[142,114,0]:[83,32,0];
    }
    data.set(finish,i);
  }
  geo.setAttribute('finishRGB',new T.BufferAttribute(data,3,true));
  const m=new T.MeshStandardMaterial({vertexColors:true,...options});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 finishRGB; varying vec3 coating;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncoating = finishRGB;');
    shader.fragmentShader='varying vec3 coating;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=coating.r;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=coating.g;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=coating.b*diffuseColor.rgb;');
  };
  return m;
}
