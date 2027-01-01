import * as T from '../vendor/three.module.min.js';

// High-craft procedural PBR tile cache (512x512). Bump maps stay linear, albedo is sRGB.
// Owned by the application lifetime so disposable vehicle meshes never free shared textures.
const cache=new Map();
export function finish(kind){
  if(typeof document==='undefined')return {};
  if(cache.has(kind))return cache.get(kind);
  let seed=13514+kind.charCodeAt(0)*97;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const size=512;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  const wood=kind==='wood',steel=kind==='steel',brick=kind==='brick',stone=kind==='stone',asphalt=kind==='asphalt';
  const grey=(v,a=1)=>`rgba(${v},${v},${v},${a})`;

  ctx.fillStyle=stone?'#f3efe6':wood?'#f5f0e6':asphalt?'#ecebe8':'#f4f5f6';
  ctx.fillRect(0,0,size,size);

  // Fine mineral / timber micro-grain base
  const grainCount=brick?1400:wood?11000:asphalt?18000:13000;
  for(let i=0;i<grainCount;i++){
    const v=i%3?72:255;
    const a=random()*(brick?.06:wood?.11:asphalt?.22:stone?.19:.17);
    ctx.fillStyle=grey(v,a);
    const w=wood?1+random()*1.4:1+random()*1.8;
    const h=wood?8+random()*26:1+random()*1.8;
    ctx.fillRect(random()*size,random()*size,w,h);
  }

  if(wood){
    // Honey-cedar plank seams, organic grain fibers, and subtle joinery pegs
    for(let x=0;x<size;x+=128){
      ctx.fillStyle=grey(44,.34);ctx.fillRect(x,0,3,size);
      ctx.fillStyle=grey(255,.22);ctx.fillRect(x+3,0,2,size);
      for(let y=32;y<size;y+=128){
        ctx.fillStyle=grey(55,.28);ctx.beginPath();ctx.arc(x+14,y,3.2,0,Math.PI*2);ctx.fill();
        ctx.beginPath();ctx.arc(x+114,y,3.2,0,Math.PI*2);ctx.fill();
      }
    }
    for(let i=0;i<190;i++){
      const x=random()*size,bend=(random()-.5)*28;
      ctx.strokeStyle=grey(i%3?58:255,.07+random()*.19);
      ctx.lineWidth=.6+random()*1.5;
      ctx.beginPath();ctx.moveTo(x,0);
      ctx.bezierCurveTo(x+bend,size*.35,x-bend,size*.7,x,size);
      ctx.stroke();
    }
    for(const [kx,ky] of [[190,145],[430,360]]){
      for(let j=1;j<=8;j++){
        ctx.beginPath();ctx.ellipse(kx,ky,3.2*j,9.5*j,.08,0,Math.PI*2);
        ctx.strokeStyle=grey(78,.24-j*.02);ctx.lineWidth=1.1;ctx.stroke();
      }
    }
  }else if(steel){
    // Brushed Zonai dark-slate alloy panels with engraved geometric framing & micro diamond tread
    for(let y=0;y<size;y+=4){
      ctx.fillStyle=grey(y%8?255:90,.06);ctx.fillRect(0,y,size,1.5);
    }
    for(let px=0;px<size;px+=128)for(let py=0;py<size;py+=128){
      ctx.strokeStyle=grey(50,.38);ctx.lineWidth=3;ctx.strokeRect(px+2,py+2,124,124);
      ctx.strokeStyle=grey(255,.32);ctx.lineWidth=1.5;ctx.strokeRect(px+5,py+5,118,118);
      for(const cx of [14,114])for(const cy of [14,114]){
        ctx.fillStyle=grey(62,.45);ctx.beginPath();ctx.arc(px+cx,py+cy,3.5,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=grey(255,.35);ctx.beginPath();ctx.arc(px+cx-1,py+cy-1,1.6,0,Math.PI*2);ctx.fill();
      }
    }
    for(let x=16;x<size;x+=32)for(let y=16;y<size;y+=32){
      ctx.save();ctx.translate(x,y);ctx.rotate((x+y)%64?.78:-.78);
      ctx.fillStyle=grey(75,.35);ctx.fillRect(-8,-1.5,16,3.5);
      ctx.fillStyle='#ffffff';ctx.fillRect(-8,-2.5,15,1.8);
      ctx.restore();
    }
  }else if(stone){
    // Chiseled Hyrule / Zonai travertine masonry blocks with subtle carved ornament lines
    const rows=4,rowH=size/rows;
    for(let r=0;r<rows;r++){
      const y=r*rowH,offset=(r%2)*128;
      ctx.fillStyle=grey(52,.36);ctx.fillRect(0,y,size,4);
      ctx.fillStyle=grey(255,.26);ctx.fillRect(0,y+4,size,2);
      for(let c=0;c<2;c++){
        const x=(c*256+offset)%size;
        ctx.fillStyle=grey(52,.36);ctx.fillRect(x,y,4,rowH);
        ctx.fillStyle=grey(255,.24);ctx.fillRect(x+4,y+4,2,rowH-6);
        // Subtle recessed stone relief frame inside each block
        ctx.strokeStyle=grey(88,.16);ctx.lineWidth=2;
        ctx.strokeRect(x+14,y+14,228,rowH-28);
      }
    }
    // Natural limestone speckles & weathered pits
    for(let i=0;i<600;i++){
      ctx.fillStyle=grey(i%4?64:245,.09+random()*.12);
      ctx.beginPath();ctx.arc(random()*size,random()*size,1+random()*3.2,0,Math.PI*2);ctx.fill();
    }
  }else if(brick){
    // Glossy molded toy-brick bevel border & smooth sheen
    for(let i=2;i<=8;i+=2){
      ctx.strokeStyle=grey(85,.09);ctx.lineWidth=2;ctx.strokeRect(i,i,size-i*2,size-i*2);
    }
    ctx.strokeStyle=grey(255,.32);ctx.lineWidth=3;ctx.strokeRect(10,10,size-20,size-20);
  }else if(kind==='track'){
    // Precision racing deck with milled expansion channels & fine brushed grip bands
    for(let j=0;j<size;j+=64){
      ctx.fillStyle=grey(40,.22);ctx.fillRect(j,0,2.5,size);
      ctx.fillStyle=grey(255,.16);ctx.fillRect(j+2.5,0,1.5,size);
    }
    for(let y=0;y<size;y+=128){
      ctx.fillStyle=grey(45,.15);ctx.fillRect(0,y,size,2);
    }
  }else if(asphalt){
    // Sunlit warm mineral aggregate with subtle longitudinal tire-polish sheen
    for(let i=0;i<42;i++){
      const x=random()*size;
      ctx.fillStyle=grey(i%2?255:60,.045);
      ctx.fillRect(x,0,6+random()*18,size);
    }
    for(let i=0;i<2600;i++){
      ctx.fillStyle=grey(i%5?240:42,.08+random()*.15);
      ctx.fillRect(random()*size,random()*size,2.2,2.2);
    }
  }

  const map=new T.CanvasTexture(canvas),bumpMap=new T.CanvasTexture(canvas);
  for(const texture of [map,bumpMap]){
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=8;texture.userData.shared=true;
  }
  map.colorSpace=T.SRGBColorSpace;
  const opts={map,bumpMap,bumpScale:steel?.28:stone?.24:wood?.18:brick?.07:asphalt?.16:.19};
  cache.set(kind,opts);return opts;
}

export function environment(renderer,scene){
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  renderer.outputColorSpace=T.SRGBColorSpace;
  const dome=new T.Scene();
  // Golden-cerulean studio-sky PMREM dome: deep cobalt zenith, luminous turquoise mid,
  // warm apricot-gold horizon scatter, crisp solar highlight, and jade-sand ground bounce.
  const sky=new T.Mesh(new T.SphereGeometry(40,40,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 direction;
    void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 direction;
    void main(){
      vec3 d=normalize(direction);
      vec3 horizon=vec3(1.85,1.62,1.32);
      vec3 midSky=vec3(.34,.92,1.52);
      vec3 zenith=vec3(.14,.42,1.18);
      vec3 sky=mix(horizon,midSky,smoothstep(.0,.26,d.y));
      sky=mix(sky,zenith,smoothstep(.22,.82,d.y));
      vec3 sea=mix(vec3(.08,.56,.58),vec3(.78,.56,.34),smoothstep(.12,.85,-d.y));
      vec3 c=mix(sea,sky,smoothstep(-.05,.04,d.y));
      vec3 sunDir=normalize(vec3(.56,.62,.48));
      float beam=max(0.,dot(d,sunDir));
      c+=vec3(18.,13.5,8.2)*pow(beam,175.)+vec3(2.2,1.35,.55)*pow(beam,14.)+vec3(.65,.42,.24)*pow(beam,3.5);
      // Cool cyan opposing rim bounce for crisp metallic separation
      float opp=max(0.,dot(d,normalize(vec3(-.6,.35,-.5))));
      c+=vec3(.38,.78,.95)*pow(opp,5.)*.45;
      gl_FragColor=vec4(c,1.);
    }`
  }));
  dome.add(sky);
  const generator=new T.PMREMGenerator(renderer);
  const target=generator.fromScene(dome,0,.1,80);
  scene.environment=target.texture;
  generator.dispose();sky.geometry.dispose();sky.material.dispose();
  return target;
}

// Pack PBR coating (roughness, metalness, emissive) into a vertex attribute so matte rubber,
// painted enamel, brushed brass, jade stone, and luminous energy inlays share one draw call.
// Adds a subtle sunlit Fresnel rim lift so vehicles read crisply against bright skies and clouds.
export function paint(geo,colors,options){
  const data=new Uint8Array(colors.length);
  const color=new T.Color();
  const metal=new Set([0xec992b,0xffcd56,0xe8f6e3,0xb9d2d9,0xffb52c,0xd5ebfc,0xd88b26,0xf4c24d]);
  const luminous=new Set([0x79ffde,0x44ffe2,0x00ffcf,0x52ffd8]);
  let last=-1,finishVal;
  for(let i=0;i<colors.length;i+=3){
    const hex=color.fromArray(colors,i).getHex();
    if(hex!==last){
      last=hex;
      finishVal=metal.has(hex)?[54,212,0]:
        luminous.has(hex)?[48,40,210]:
        hex===0x104450?[30,192,0]:
        [0x182632,0x304353,0x293947].includes(hex)?[222,12,0]:
        [0x19323b,0x415666].includes(hex)?[130,124,0]:
        [0x008674,0x00bb8b].includes(hex)?[72,58,0]:[86,28,0];
    }
    data.set(finishVal,i);
  }
  geo.setAttribute('finishRGB',new T.BufferAttribute(data,3,true));
  const m=new T.MeshStandardMaterial({vertexColors:true,...options});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 finishRGB; varying vec3 coating;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncoating = finishRGB;');
    shader.fragmentShader='varying vec3 coating;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=coating.r;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=coating.g;')
      .replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' +
        'totalEmissiveRadiance+=coating.b*diffuseColor.rgb;\n' +
        'float fresnelRim=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.4);\n' +
        'totalEmissiveRadiance+=vec3(.11,.15,.16)*fresnelRim*(1.-coating.r*.65);');
  };
  return m;
}
