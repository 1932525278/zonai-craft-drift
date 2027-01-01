import * as T from '../vendor/three.module.min.js';
import * as H from './highland.js';
import {batch} from './parts.js';
import {finish} from './finish.js';
import {festival,lettering} from './festival.js';

const V=T.Vector3,C=T.Color,{sin,cos,abs,PI}=Math,{lerp,smoothstep:smooth,clamp}=T.MathUtils;
const gold=0xffbd39,jade=0x007966,ink=0x103f46,red=0xc83826,cream=0xffedac;
const sun=new V(.56,.44,-.70).normalize();
const palettes={
  dirt:[0xba8b55,0xa67746],gravel:[0x90948e,0xa3a196],grass:[0x3b8e49,0x72c64b],
  mud:[0x4c3423,0x372316],water:[0x657c78,0xb59c77],rock:[0x6d7d7c,0x878d82],bridge:[0x724024,0x915734]
};
for(const pair of Object.values(palettes))for(let i=0;i<2;i++)pair[i]=new C(pair[i]);
const attr=(g,key,data,n=3)=>g.setAttribute(key,new T.BufferAttribute(data,n));
function mesh(parent,geo,mat){
  const o=new T.Mesh(geo,mat);parent.add(o);o.receiveShadow=true;return o;
}
function model(draw,opts={}){
  const b=batch();draw(b);
  return b.mesh(null,{roughness:.88,metalness:0,envMapIntensity:.42,...opts});
}
function instances(parent,base,list,shadow=true){
  if(!list.length)return;
  const m=new T.InstancedMesh(base.geometry,base.material,list.length);
  const o=new T.Object3D(),tint=new C();
  list.forEach(([p,w,h,d,a,c],i)=>{
    o.position.copy(p);o.scale.set(w,h,d);o.rotation.y=a;o.updateMatrix();
    m.setMatrixAt(i,o.matrix);m.setColorAt(i,tint.set(c));
  });
  m.castShadow=shadow;m.receiveShadow=true;m.computeBoundingSphere();parent.add(m);
  return m;
}
const mottling=`
  float hashSoil(vec2 p){
    vec3 q=fract(p.xyx*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float patchNoise(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hashSoil(i),hashSoil(i+vec2(1.,0.)),f.x),
               mix(hashSoil(i+vec2(0.,1.)),hashSoil(i+1.),f.x),f.y);
  }
`;
function surfaceMaterial(clock,liquid){
  const mat=new T.MeshStandardMaterial(liquid?
    {transparent:true,opacity:.72,roughness:.12,metalness:.28,depthWrite:false,envMapIntensity:.21}:
    {transparent:true,opacity:.72,roughness:.18,metalness:.12,depthWrite:false,color:0x412817,envMapIntensity:.18,
      ...finish('asphalt'),bumpScale:.057,polygonOffset:true,polygonOffsetUnits:-1,polygonOffsetFactor:-1});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uClock=clock;
    shader.uniforms.shallow={value:new C(0x22d6c4)};
    shader.uniforms.deep={value:new C(0x0d8ea8)};
    shader.uniforms.streamSun={value:sun};
    const varying='varying vec3 streamPos; varying float depthM;\n';
    shader.vertexShader=varying+'attribute float wet;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nstreamPos=(modelMatrix*vec4(position,1.)).xyz; depthM=wet;');
    shader.fragmentShader=varying+mottling+'uniform float uClock; uniform vec3 deep,shallow,streamSun;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 p=streamPos.xz;
        vec3 viewDirW=normalize(cameraPosition-streamPos);
        float flow=uClock*${liquid?'1.8':'.06'};
        vec2 dir=vec2(.36,-.29)*flow;
        float bend=patchNoise(p*.47+dir);
        vec2 cells=vec2(p.x*1.86,p.y*4.55)+dir+2.*bend;
        float wave=patchNoise(cells),chop=patchNoise(cells.yx*1.91-dir);
        vec2 slope=vec2(wave-.5,chop-.5)*.34;
        vec3 ripples=normalize(vec3(slope.x,1.,slope.y));
        float stripe=.28*bend+.45*wave+.27*chop;
        float glint=pow(max(0.,dot(reflect(-viewDirW,ripples),streamSun)),126.);
        diffuseColor.a*=smoothstep(.002,.07,depthM);
        ${liquid?`
          float edge=1.-smoothstep(.08,.26,depthM);
          float froth=edge*smoothstep(.37,.75,stripe+.18*chop);
          float fresnel=pow(1.-abs(dot(ripples,viewDirW)),3.);
          diffuseColor.rgb=mix(shallow,deep,smoothstep(.27,.85,depthM))*(.36+.48*stripe);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.77,.74),fresnel*.31);
          diffuseColor.a*=.72+.27*fresnel;
          float glitter=smoothstep(.81,.96,chop)*smoothstep(.53,.77,wave);
          totalEmissiveRadiance+=vec3(.68,1.,.95)*froth+vec3(1.,.71,.26)*(glint*1.4+glitter*1.65);
        `:`
          diffuseColor.rgb*=.26+1.13*stripe;
          totalEmissiveRadiance+=vec3(.55,.33,.16)*glint*.42;
        `}
      `).replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        reflectedLight.indirectSpecular*=.25+.54*stripe;
        reflectedLight.directSpecular*=.43;
      `).replace('#include <normal_fragment_maps>',liquid?
        'normal=normalize(mat3(viewMatrix)*ripples);':
        '#include <normal_fragment_maps>\nnormal=normalize(normal+mat3(viewMatrix)*vec3(slope.x*.42,0.,slope.y*.42));');
  };
  mat.customProgramCacheKey=()=>liquid?'jade-stream':'wet-clay';
  return mat;
}

// Split the shared collision strip into independently culled slabs. Calculate
// normals on the uncut grid to avoid a lighting seam at a slab boundary.
function ground(root,clock,limit){
  const {rows,vertices,indices,depths,surfaces}=H.terrain(),N=H.columns.length;
  const grid=new T.BufferGeometry();
  attr(grid,'position',vertices);grid.setIndex(new T.BufferAttribute(indices,1));grid.computeVertexNormals();
  const normals=grid.attributes.normal.array;
  const rng=H.random(658),col=new C(),normal=new V(),highlight=new C(0x8ad654),forest=new C(0x4ea34b);
  const groove=new C(0x8d6138),clay=new C(0x4d412f),moss=new C(0x5d9948);
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.94,metalness:0,envMapIntensity:.34,...finish('asphalt'),bumpScale:.105});
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=mottling+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 earth=vMapUv*vec2(4.,5.);
      float cloud=patchNoise(earth*.74);
      float grit=patchNoise(earth*10.47+cloud);
      float grain=patchNoise(earth*23.);
      float pebble=smoothstep(.79,.94,grit+.12*grain);
      float green=smoothstep(.025,.11,diffuseColor.g-diffuseColor.r);
      diffuseColor.rgb*=.72+.22*cloud+.14*grit+.18*grain+.13*pebble;
      diffuseColor.rgb+=vec3(.015,.009,.006)*pebble*(1.-green);
      diffuseColor.rgb*=1.-green*.16*patchNoise(earth*.17);
    `);
  };
  const water=surfaceMaterial(clock,true),mud=surfaceMaterial(clock,false);
  const step=160;
  for(let first=0;first<rows.length-1;first+=step){
    const last=Math.min(first+step,rows.length-1),start=first*N,end=(last+1)*N;
    const count=end-start,geo=new T.BufferGeometry();
    const pos=vertices.subarray(3*start,3*end),n=normals.subarray(3*start,3*end);
    const colors=new Float32Array(3*count),uv=new Float32Array(2*count);
    const ix=new Uint16Array((last-first)*(N-1)*6),liquids={water:[],mud:[]};
    for(let i=0;i<count;i++){
      const k=start+i,type=surfaces[k],x=H.columns[i%N],{s,y}=rows[Math.floor(k/N)];
      const broad=sin(x*.57+sin(s*.2)*2.4)+cos(s*.46+.18*x)+.66*sin(1.2*x+.13*s);
      const fine=rng(),variation=.47+.12*broad+.24*(fine-.5);
      col.lerpColors(...palettes[type],variation);
      normal.fromArray(n,i*3);
      if(type==='grass'){
        const exposed=smooth(normal.dot(sun)+broad*.065,-.22,.79);
        col.lerpColors(forest,highlight,exposed).lerp(palettes.grass[exposed>.5?1:0],.36);
        col.multiplyScalar(.43+.23*exposed+.039*broad+.046*fine);
        if(normal.y<.83)col.lerp(palettes.rock[0],smooth(.83-normal.y,0,.58));
      }else if(type==='dirt'){
        col.lerp(groove,.78*H.rut(s,x)).multiplyScalar(.53+.16*variation+.16*fine);
        col.lerp(moss,smooth(abs(x)+broad*.38,H.widthAt(s)/2-1.6,H.widthAt(s)/2+.3)*.63);
      }else if(type==='gravel'){
        const hole=smooth(y-pos[3*i+1],.084,.29);
        col.lerp(clay,.94*hole).multiplyScalar((.43+fine*.37)*(1-.44*hole));
      }else if(type==='rock')col.lerp(moss,.29*smooth(broad,.76,2)).multiplyScalar(.69+.19*fine);
      else col.multiplyScalar(.55+.43*fine);
      col.toArray(colors,i*3);
      uv[2*i]=x/4;uv[2*i+1]=s/5;
    }
    for(let j=0;j<ix.length;j+=3){
      const a=first*(N-1)*6+j;
      for(let p=0;p<3;p++)ix[j+p]=indices[a+p]-start;
      for(const type of ['mud','water']){
        if(surfaces[indices[a]]===type||surfaces[indices[a+1]]===type||surfaces[indices[a+2]]===type)
          liquids[type].push(ix[j],ix[j+1],ix[j+2]);
      }
    }
    attr(geo,'position',pos);attr(geo,'normal',n);attr(geo,'uv',uv,2);attr(geo,'color',colors);
    geo.setIndex(new T.BufferAttribute(ix,1));
    const land=mesh(root,geo,mat);
    const station=(rows[first].s+rows[last].s)/2;
    limit(land,station,645);
    for(const type of ['mud','water']){
      if(!liquids[type].length)continue;
      const g=new T.BufferGeometry(),p=pos.slice();
      for(let i=0;i<count;i++){
        p[i*3+1]+=type==='water'?depths[start+i]+.014:.012;
      }
      attr(g,'position',p);attr(g,'wet',depths.subarray(start,end),1);attr(g,'uv',uv,2);
      g.setIndex(liquids[type]);g.computeVertexNormals();
      const overlay=mesh(root,g,type==='water'?water:mud);
      overlay.renderOrder=-1;limit(overlay,station,350);
    }
  }
  grid.dispose();
  return water;
}

// Eroded ridges, with long buttresses, secondary brows and a broken grassy
// crown. Every ring inherits the same radial faults, so the strata line up.
export function mountains(parent,limit){
  const rng=H.random(2849),foot=new C(0x29754d),cliff=new C(0x587d7d),ridge=new C(0x6eba54),haze=new C(0x6daab6);
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true,roughness:1,metalness:0,envMapIntensity:.11});
  // Keep whole mountain silhouettes outside the road, including the
  // footprints of neighbouring bends and the eye of the chase camera.
  const corridor=new Map();
  for(const {x,z} of H.terrain().rows){
    for(let k=Math.floor(z)-42;k<=Math.ceil(z)+42;k++){
      const span=corridor.get(k);
      if(!span)corridor.set(k,[x-40,x+40]);
      else {span[0]=Math.min(span[0],x-40);span[1]=Math.max(span[1],x+40);}
    }
  }
  function peak(x,y,z,w,h,layer){
    const geo=new T.BufferGeometry(),pos=[],colors=[],indices=[],n=42;
    const faults=Array.from({length:n},()=>rng()*.32-.16),spin=rng()*6.28;
    const levels=[0,.19,.28,.34,.39,.5,.57,.63,.69,.75,.81,.88,.89,.95,1],
      radii=[1.16,.98,.82,.81,.72,.66,.52,.49,.46,.37,.33,.22,.16,.13,.002];
    const tilt=rng()*.5-.25;
    // Open the last vista below the pavilion. Near hills sit under the
    // lookout, leaving a second line of mist-blue summits on the horizon.
    if(z< -2050&&z> -2570)h*=.46+.16*layer;
    for(let j=0;j<levels.length;j++)for(let i=0;i<n;i++){
      const k=j*n+i,a=i*2*PI/n,t=levels[j],f=faults[i];
      const radial=radii[j]*(1+f+.12*sin(5*a+spin)+.14*cos(a*3.0)+.065*rng());
      const band=sin(3*a+spin+t*2)*.056+f*.23+.015*rng();
      const u=t+band*(1-t**4);
      pos.push(w*(radial*cos(a)+tilt*t*t),u*h,w*(radial*sin(a)*.81+.15*sin(t*3+spin)));
      const c=foot.clone().lerp(cliff,smooth(t,.25,.82));
      const turf=clamp((f+.035)*2.2+(j===4||j===6?.36:j>=12?.66:.03)+.17*sin(5*a+spin),0,1);
      c.lerp(ridge,turf).lerp(haze,.13+layer*.24).multiplyScalar(.36+layer*.065+.10*rng()+f*.33);
      colors.push(c.r,c.g,c.b);
      if(j){
        const next=j*n+(i+1)%n;
        indices.push(k-n,k,next,next,next-n,k-n);
      }
    }
    attr(geo,'position',new Float32Array(pos));attr(geo,'color',new Float32Array(colors));
    geo.setIndex(indices);geo.computeVertexNormals();
    const m=mesh(parent,geo,mat);m.name='Jade ridge';m.receiveShadow=false;
    const dir=x<35?-1:1;
    let shift=0;
    for(let i=0;i<pos.length;i+=3){
      const wx=x+pos[i]*cos(spin)+pos[i+2]*sin(spin),wz=z-pos[i]*sin(spin)+pos[i+2]*cos(spin);
      const span=corridor.get(Math.round(wz));
      if(span)shift=Math.max(shift,dir*(span[dir<0?0:1]-wx));
    }
    m.position.set(x+shift*dir,y,z);m.rotation.y=spin;
    limit(m,H.progress(m.position),930);
  }
  for(let layer=0;layer<3;layer++){
    for(const side of [-1,1])for(let s=-520;s<2980;s+=76+layer*52+rng()*65){
      const near=H.section(clamp(s,0,2400)),z=near.c.z+clamp(s,0,2400)-s;
      const x=near.c.x+side*(190+layer*131+60*rng());
      const y=near.c.y-84;
      peak(x,y,z,103+layer*53+32*rng(),115+layer*46+rng()*80,layer);
    }
    for(const s of [0,H.LENGTH]){
      const p=H.point(s);
      for(let i=-3;i<=3;i++)peak(p.x+i*141+rng()*60,p.y-124,
        p.z+(s?-1:1)*(260+layer*149+rng()*113),148+layer*39,161+layer*60+95*rng(),layer);
    }
  }
  // Offset a near and a distant crest from the starting road.
  peak(-121,-55,-328,76,144,1);
  peak(160,-78,-478,83,222,2);
  peak(-128,-83,-601,88,251,2);
  const {rows,vertices}=H.terrain(),N=H.columns.length;
  const ground=batch();
  for(const sign of [-1,1]){
    let last;
    for(let i=0;i<rows.length;i++){
      const {s,x,y,z}=rows[i],v=3*(i*N+(sign<0?0:N-1));
      const p=[vertices[v],vertices[v+1],vertices[v+2]];
      const band=[p,[x+sign*108,y-18+16*sin(.05*s+sign),z],[x+sign*165,-13,z]];
      if(last)for(let j=0;j<2;j++)ground.quad(j?0x265e46:0x489348,last[j],last[j+1],band[j+1],band[j]);
      last=band;
    }
  }
  for(const s of [H.MIN,H.MAX]){
    const points=H.columns.map(x=>H.point(s,x));
    for(let i=1;i<N;i++){
      const a=points[i-1].toArray(),b=points[i].toArray(),dz=s<0?80:-80;
      ground.quad(0x436e4a,a,b,[b[0],-15,b[2]+dz],[a[0],-15,a[2]+dz]);
    }
  }
  const rim=ground.mesh(parent,{side:T.DoubleSide,roughness:1,metalness:0});
  rim.castShadow=false;
  const lake=mesh(parent,new T.PlaneGeometry(2000,4200),new T.MeshLambertMaterial({color:0x2d9b9c}));
  lake.rotation.x=-PI/2;lake.position.set(0,-9,-1100);
}

function flora(root,limit){
  const rng=H.random(18925),pick=list=>list[Math.floor(rng()*list.length)];
  const pine=model(b=>{
    b.cyl(0x654025,0,1.9,0,.32,4.6,.16,8);
    const levels=[0x0c513f,0x127051,0x208757,0x4eaa52];
    for(let j=0;j<4;j++){
      const r=2.22-j*.395,y=1.86+1.34*j;
      for(let i=0;i<11;i++){
        const rim=(k,t)=>{
          const a=k*2*PI/11+j*.58;
          const reach=r*t*(1+.12*sin(k*2.82+j));
          return [cos(a)*reach,y+(1-t)*3.34+.27*t*sin(3*a+j),sin(a)*reach];
        };
        const a=rim(i,1),c=rim(i+1,1),tip=rim(i,0);
        b.quad(levels[j],c,a,tip,c);
        b.quad(0x154b3a,a,c,[0,y+.25,0],a);
      }
    }
  },{side:T.DoubleSide});
  const crown=model(b=>{
    b.cyl(0x765039,0,2.25,0,.38,5,.19,8);
    for(let j=0;j<5;j++){
      const a=j*PI*.4;
      b.cyl(0x67412a,cos(a)*.73,3.52,sin(a)*.73,.16,2.5,.08,6,0,-a,-.76);
      b.ball(j%2?0x9fb681:0xcbd294,cos(a)*1.56,4.64+.45*sin(a*3),sin(a)*1.56,1.72,1.56,1.88);
    }
    b.ball(0xfff5bb,0,6.1,0,2.22,2.04,2.12);
  });
  const bush=model(b=>{
    for(let i=0;i<4;i++)b.ball(i===0?0xa9d861:0x459f44,sin(i*1.61)*.46,.34+i*.075,cos(i*1.61)*.51,.69,.64,.71);
  });
  const blossom=model(b=>{
    for(let i=0;i<9;i++){
      const a=i*2.42;
      b.ball(i%2?0xff6091:0xffadba,.82*cos(a),.82+.44*rng(),.72*sin(a),.23,.215,.245);
    }
  });
  const reeds=model(b=>{
    for(let i=0;i<8;i++){
      const x=.36*cos(i*2.4),z=.39*sin(i*2.4),h=.64+rng()*.96;
      b.cyl(i%2?0x7b9f31:0xa2af47,x,h*.44,z,.045,h,.014,4,.16*sin(i),0,-.36*x);
      if(i%2)b.cyl(0x6b3d22,x*1.19,h,z,.063,.28,.055,5);
    }
  });
  const tuft=model(b=>{
    for(let j=0;j<9;j++){
      const x=.52*sin(2.4*j),z=.38*cos(2.4*j),a=[x,-.08,z],d=[x+.15,0,z+.06];
      b.quad(j%3?0x90c648:0xc0de62,a,d,[x*1.32,.18+rng()*.48,z*1.53],a);
    }
  },{side:T.DoubleSide});
  const lamp=model(b=>{
    b.box(0x486567,0,.09,0,1.05,.25,1.05);
    b.cyl(ink,0,.62,0,.36,1.04,.265,8);
    b.cyl(gold,0,1.02,0,.42,.11,.42,8);
    b.cyl(0x76ffdb,0,1.34,0,.315,.58,.315,8);
    for(const j of [-1,1])for(const k of [-1,1])b.box(jade,.24*j,1.34,.24*k,.052,.64,.052);
    b.cyl(ink,0,1.76,0,.66,.33,.28,8);
    b.cyl(gold,0,1.96,0,.16,.24,.025,8);
  },{metalness:.27,roughness:.35,emissive:0x073223});
  const post=model(b=>{
    b.cyl(0x735334,0,.52,0,.14,1.26,.12,7);
    b.cyl(cream,0,.94,0,.148,.28,.148,7);
    b.cyl(0xe66222,0,1.12,0,.148,.11,.148,7);
  });
  const facet=new T.Mesh(H.rocks().geometry,new T.MeshStandardMaterial({roughness:.85,flatShading:true}));
  const tint=[0x787769,0x9c9786,0x526464,0x625951,0x82766a,0xb3aa8e];
  for(const [chunk,list] of H.rocks().groups){
    for(const large of [true,false]){
      const rocks=list.filter(o=>(o.w>.45)===large).map(({p,w,h,d,angle,kind})=>
        [p,w,h,d,angle,kind==='boulder'?pick([0x596b60,0x587450,0x75806f]):kind==='berm'?0x49311f:pick(tint)]);
      const m=instances(root,facet,rocks,large);
      if(m)limit(m,chunk*120+60,large?315:152);
    }
  }
  // Cluster by 120 m of road and prototype. Scale and tint vary per instance.
  for(let first=-24;first<2440;first+=120){
    const sets=new Map();
    function put(base,s,x,k,c=0xffffff,dy=0,h=k,d=k,rot=rng()*6.28){
      if(!sets.has(base))sets.set(base,[]);
      sets.get(base).push([H.point(s,x,dy),k,h,d,rot,c]);
    }
    const end=Math.min(2456,first+120);
    for(let s=first;s<end;s+=.58){
      const sign=rng()>.5?1:-1;
      const x=sign*(15+rng()**.86*48);
      if(s>2363||s>510&&s<650&&x>0||s>1006&&s<1080&&x<0||s>1490&&s<1580)continue;
      const scale=.57+1.06*rng(),golden=rng()<.073;
      if(golden||rng()<.32)put(crown,s,x,scale,golden?pick([0xffbf29,0xffda37,0xff9128]):pick([0x63af3b,0x30944b,0x71c642]),-.35);
      else put(pine,s,x,scale,pick([0xb6d3cc,0xe4ffb0,0xa6d891,0xffffff]),-.38,scale*(.83+rng()*.54));
    }
    for(let s=first;s<end;s+=.23){
      const sign=rng()>.5?1:-1;
      const x=sign*(H.widthAt(s)*.5-.25+6*rng()**2);
      if(s>1509&&s<1570||s>2404||H.surfaceAt(s,x).surface==='water')continue;
      put(tuft,s,x,.58+rng()*.92,pick([0xccf5ad,0xf7fcba,0x98c855]));
      if(rng()<.24||s>2170&&rng()<.24){
        const size=.36+rng()*.9;
        put(bush,s,x+sign*.7,size,0xffffff,-.12);
        if(s>2170||rng()<.31)put(blossom,s,x+sign*.7,size,pick([0xffe7ff,0xffffff,0xffcb9c]),-.09);
      }
    }
    for(let s=first;s<end;s+=12)for(const sign of [-1,1]){
      if(s>1499&&s<1579||s>2385||s>1005&&s<1078&&sign<0)continue;
      put(s%48===0?lamp:post,s,sign*(H.widthAt(s)/2+.35),1);
    }
    for(const [a,b,l,r] of H.wetland){
      if(a>end||b<first)continue;
      for(let s=Math.max(a+1,first);s<Math.min(end,b-1);s+=.66){
        for(const edge of [l,r]){
          const x=edge+Math.sign(edge)*(.22+.33*sin(.32*s));
          if(rng()<.44)put(reeds,s,x,.52+rng()*.56);
        }
      }
    }
    for(const [base,list] of sets){
      const tree=base===pine||base===crown;
      const m=instances(root,base,list,tree||base===post||base===lamp||base===bush);
      limit(m,first+60,tree?409:base===tuft?116:base===lamp?240:167);
    }
  }
}

function local(parent,s,x=0,y=0){
  const g=new T.Group();parent.add(g);g.position.copy(H.point(s,x,y));g.rotation.y=-H.section(s).heading;return g;
}
function lantern(b,x,y,z){
  b.cyl(gold,x,y+.66,z,.036,.8,.036,6);
  b.cyl(ink,x,y+.36,z,.32,.15,.23,8);
  b.ball(0xff631f,x,y,z,.37,.43,.37);
  b.cyl(cream,x,y,z,.37,.09,.37,10);
  b.cyl(gold,x,y-.47,z,.19,.15,.19,8);
  b.cyl(red,x,y-.83,z,.075,.61,.04,6);
}
function stations(root,limit){
  for(let i=1;i<=10;i++){
    const s=H.CHECKS[i],g=local(root,s),r=H.widthAt(s)*.5+.04;
    const frame=batch(),b=batch();
    for(const sign of [-1,1]){
      const x=r*sign;
      frame.box(ink,x,.19,0,1.52,1.15,1.52);
      frame.box(0x7a8674,x,.89,0,1.27,.45,1.27);
      frame.cyl(red,x,4.34,0,.5,6.68,.4,12);
      for(const y of [1.2,2.7,6.4,7.15])frame.cyl(gold,x,y,0,.58,.18,.58,12);
      frame.cyl(jade,x,1.93,0,.57,1.32,.57,12);
      frame.box(ink,x-sign*1.28,6.27,0,.49,4.2,.6,0,0,-sign*.77);
      frame.box(gold,x-sign*1.28,6.27,.33,.11,4.2,.09,0,0,-sign*.77);
      frame.box(red,x,7.44,0,2.22,.42,1.75);
      frame.box(ink,x,7.66,0,2.7,.18,2.2);
      frame.box(gold,x,7.8,0,3.14,.11,2.39);
      frame.box(jade,x,8.73,0,4,.36,2.42,0,0,.14*sign);
      frame.box(gold,x,8.53,0,4,.12,2.48,0,0,.14*sign);
      lantern(b,x-sign*3.25,6.56,.4);
      frame.box(jade,x+sign*1.32,5.21,0,1.25,4,.16);
      frame.box(gold,x+sign*1.32,4.62,.12,.62,.62,.1,0,0,PI/4);
      frame.box(ink,x+sign*1.32,4.62,.18,.37,.37,.1,0,0,PI/4);
    }
    frame.box(red,0,7.69,0,r*2+.56,.74,1.2);
    frame.box(gold,0,7.26,0,r*2+.87,.15,1.27);
    frame.box(ink,0,8.12,0,r*2+.82,.18,1.74);
    frame.box(jade,0,8.37,0,2*r,.35,1.97);
    for(let j=-8;j<=8;j++)b.box(j%2?gold:cream,j*.85,7.64,.63,.3,.3,.09,0,0,PI/4);
    frame.mesh(g,{roughness:.56,metalness:.24,...finish('wood')});
    b.mesh(g,{roughness:.34,metalness:.26,emissive:0x813011});
    const name=lettering(i===10?'翡翠云顶  134 m':'CP '+String(i).padStart(2,'0')+'  '+H.STAGES[i],8.1,1.91);
    name.position.set(0,7.88,1.05);g.add(name);
    g.userData.gate=true;limit(g,s,440);
  }
  for(const [s,x,text] of [[22,1,'青溪出发谷'],[245,-1,'交错深坑'],[762,1,'右侧绕泥'],[994,1,'清潭渡口'],[1230,-1,'乱石陡坡'],[1492,1,'云雾木桥'],[1776,-1,'浅滩慢行'],[2320,-1,'翡翠云顶']]){
    const g=local(root,s,x*(H.widthAt(s)*.5+1));
    g.rotation.y-=x*.39;
    const wood=batch();
    for(const sign of [-1,1])wood.box(0x754020,1.59*sign,1.28,0,.24,3.2,.32);
    wood.box(0x9e5829,0,2.44,0,4.91,1.5,.3);
    wood.box(ink,0,3.26,0,5.3,.2,.61);
    wood.box(gold,0,3.4,0,5.03,.085,.53);
    wood.mesh(g,{...finish('wood')});
    const face=lettering(text,4.56,1.22);face.position.set(0,2.42,.17);g.add(face);
    limit(g,s,220);
  }
}
function bridge(root,limit){
  const g=local(root,1539),cedar=batch(),rig=batch();
  for(let i=0;i<72;i++)cedar.box([0xb67639,0xbb8146,0xd19955,0xc08243][i%4],
    0,-.185,26.625-i*.75,20,.38,.715);
  for(const sign of [-1,1]){
    const x=sign*9.91;
    for(const dz of [-27,27]){
      rig.box(ink,x,.39,dz,1.19,1.1,1.19);
      rig.box(gold,x,.93,dz,1.25,.14,1.25);
      rig.box(jade,x,1.32,dz,.88,.77,.88);
      rig.box(0x76ffe2,x,2,dz,.74,.71,.74);
      rig.cyl(ink,x,2.63,dz,1.07,.55,.25,4,0,PI*.25);
      rig.cyl(gold,x,3,dz,.23,.38,.01,8);
    }
    cedar.box(0x5a3222,x,-.33,0,.53,.83,54);
    for(let j=-24;j<=24;j+=3){
      cedar.cyl(0x8b512b,x,.49,j,.22,1.95,.22,9);
      rig.cyl(gold,x,1.38,j,.237,.14,.237,9);
      rig.cyl(cream,x,1.17,j,.236,.13,.236,9);
    }
    for(let j=-27;j<27;j+=3)for(const dy of [.67,1.21])for(let k=0;k<6;k++){
      const z=j+.25+.5*k,y=dy-.22*sin((k+.5)*PI/6);
      rig.cyl(0xd6a258,x,y,z,.058,.54,.058,6,PI/2+.23*cos((k+.5)*PI/6));
    }
  }
  cedar.mesh(g,{...finish('wood'),roughness:.76,metalness:.02});
  rig.mesh(g,{roughness:.5,metalness:.18});limit(g,1539,395);
}
function pavilion(root,limit){
  const g=local(root,2412),stone=batch(),roof=batch(),wood=batch();
  stone.cyl(0xb1b39d,0,-1.08,0,10,2.23,9.2,16);
  for(let j=0;j<3;j++)stone.cyl(j%2?0x627d72:0xcccaad,0,.07+j*.17,0,7.8-j*.47,.18,7.8-j*.47,12);
  for(let i=0;i<8;i++){
    const a=PI/8+i*PI/4,x=5.6*sin(a),z=5.6*cos(a);
    stone.cyl(ink,x,.8,z,.71,.58,.62,8);
    stone.cyl(0xc4cbbb,x,3.33,z,.42,4.84,.35,10);
    for(const y of [1.11,5.46])roof.cyl(gold,x,y,z,.52,.22,.52,8);
    wood.box(red,x,5.86,z,1.6,.48,1.6,0,a);
    lantern(roof,x*1.24,5.22,z*1.24);
    for(const scale of [1,.65]){
      const y=scale===1?6.1:8.83;
      const pt=(j,d,h)=>[d*scale*sin(a+j*PI/4),y+h,d*scale*cos(a+j*PI/4)];
      for(const [r,h,r2,h2,c] of [[8.3,.14,8.4,.42,gold],[8.4,.42,6.98,.52,ink],[6.98,.52,3.6,2.29,jade],[3.6,2.29,3.53,2.5,gold]]){
        roof.quad(c,pt(0,r,h),pt(1,r,h),pt(1,r2,h2),pt(0,r2,h2));
      }
      roof.box(gold,...pt(0,6.04,1.24),.14,.16,5.5*scale,.39,a);
      roof.cyl(gold,...pt(0,8.28,.79),.18,.85,.012,6);
    }
  }
  roof.cyl(ink,0,8.76,0,3.62,.74,3.62,8,0,PI/8);
  roof.cyl(jade,0,12.25,0,2.42,2.4,.24,8,0,PI/8);
  roof.ball(gold,0,13.76,0,.46,.76,.46);
  roof.cyl(gold,0,14.66,0,.1,1.38,.005,8);
  stone.mesh(g,{...finish('stone'),metalness:.04});
  wood.mesh(g,{...finish('wood')});
  roof.mesh(g,{roughness:.36,metalness:.36,side:T.DoubleSide});
  limit(g,2412,600);
}

// A curtain runs over two lips. UV.y is travelled distance along the
// parabolic sheet, so individual streaks accelerate past the rim.
function cascades(root,clock,water,limit){
  const rng=H.random(4652);
  const veil=new T.ShaderMaterial({
    uniforms:T.UniformsUtils.merge([T.UniformsLib.fog,{time:{value:0}}]),fog:true,
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      #include <fog_pars_vertex>
      varying vec2 st;
      void main(){
        st=uv;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec2 st; uniform float time;
      void main(){
        float x=st.x*78.+.51*sin(st.y*14.-time*2.3);
        float y=sqrt(st.y+.01)*25.-time*13.;
        float streak=.48+.24*sin(x+y*.31)+.14*cos(x*2.13-y*.66)+.13*sin(x*.26+y);
        float mist=smoothstep(.71,1.,st.y);
        vec3 c=mix(vec3(.07,.57,.63),vec3(.87,1.,1.),.25+.65*streak+mist*.45);
        float a=smoothstep(0.,.057,min(st.x,1.-st.x));
        gl_FragColor=vec4(c,a*(.69+.29*streak));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  veil.uniforms.time=clock;
  const mistCanvas=document.createElement('canvas');mistCanvas.width=mistCanvas.height=96;
  const ctx=mistCanvas.getContext('2d'),mist=ctx.createRadialGradient(48,48,0,48,48,47);
  mist.addColorStop(0,'#f5ffffe6');mist.addColorStop(.5,'#ddffff72');mist.addColorStop(1,'#eeffff00');
  ctx.fillStyle=mist;ctx.fillRect(0,0,96,96);
  const spray=new T.SpriteMaterial({map:new T.CanvasTexture(mistCanvas),transparent:true,opacity:.57,depthWrite:false});
  const clouds=[];
  for(const [s,x,y,h] of [[598,52,28,41],[1058,-26,24,23],[1557,29,51,32]]){
    const g=local(root,s,x);g.position.y=y;g.rotation.y-=Math.sign(x)*.97;
    const rock=batch(),moss=batch();
    for(let j=-6;j<=6;j++){
      const offset=j*3.08;
      const height=h*(1.04-.038*abs(j)+rng()*.15);
      const z=-8.5-abs(j)*.33+2*rng();
      rock.cyl(j%2?0x4b6863:0x587073,offset,height*.5-3,z,6.9,height+6,4.32,7,.035,2*rng(),(rng()-.5)*.12);
      moss.ball(j%2?0x4c9d3d:0x7caf42,offset,height,z,4.74,1.27,4.97);
      for(let i=0;i<3;i++)moss.ball(i%2?0x1c643d:0x438a38,offset+rng()*2,height-.24-rng()*2.35,z+4,1.78,2.64,1.62);
      if(abs(j)>1){
        const t=h*(.29+.28*rng());
        rock.cyl(j%2?0x475b5d:0x64726c,offset,t*.5-1,-1,5.54,t+3,4.1,7,.08,j,.06);
        moss.ball(0x549139,offset,t,-1,4.55,1.42,4.62);
        moss.cyl(0x185c3f,offset,height+2.42,z,2.07,6.6,.01,8);
      }
    }
    rock.cyl(0x445c5b,0,h*.21,-1.5,9.2,h*.52,7.68,10);
    for(const side of [-1,1])for(let i=0;i<36;i++){
      const x=side*(6+rng()*12),w=1+rng()*3.3,z=2+rng()*2.25;
      const y=(i/36)**1.61*(h*.73);
      rock.ball(i%2?0x556c6a:0x394e4e,x,y,z,w,1.47+rng()*2,2.46,.12,rng(),.21);
      if(i%3===0)moss.ball(i%2?0x449341:0x618649,x,y+1.65,z+.46,w*.98,.82,2.38);
    }
    rock.mesh(g,{metalness:0,roughness:1,flatShading:true,envMapIntensity:.32});
    moss.mesh(g,{metalness:0,roughness:1,envMapIntensity:.5});
    for(const [height,drop,z0,width] of [[h+1.6,h*.53+1.6,-3.3,8],[h*.47+.23,h*.47+.37,4.5,10.75]]){
      const geo=new T.PlaneGeometry(1,1,24,20),p=geo.attributes.position,uv=geo.attributes.uv;
      for(let i=0;i<p.count;i++){
        const u=uv.getX(i),v=1-uv.getY(i);
        p.setXYZ(i,(u-.5)*width*(1+.29*v),height-drop*v,
          z0+4.42*Math.sqrt(v)+.24*sin(43*u+v)+.14*cos(83*u+v*6));
        uv.setY(i,v);
      }
      const sheet=mesh(g,geo,veil);sheet.renderOrder=2;
      for(let i=0;i<12;i++){
        const sprite=new T.Sprite(spray);g.add(sprite);sprite.renderOrder=3;
        clouds.push({sprite,g,x:(rng()-.5)*width,y:height-drop,z:z0+4.6,seed:rng(),size:3+4*rng()});
      }
    }
    const pool=new T.CircleGeometry(x===-26?10:17,42);pool.rotateX(-PI/2);
    attr(pool,'wet',new Float32Array(pool.attributes.position.count).fill(.71),1);
    const tarn=mesh(g,pool,water);tarn.position.set(0,-.07,7);tarn.renderOrder=-2;
    limit(g,s,485);
  }
  // Foamy wakes grow around exposed stones in the shallows.
  const foam=batch();
  for(const {p,w,kind} of H.rocks().list)if(kind==='stream'){
    for(let j=0;j<7;j++){
      const a=.5+j*.44;
      foam.ball(0xd9ffff,p.x+cos(a)*w,p.y+.044,p.z+sin(a)*w*.89,w*.25,.035,w*.086,0,a);
    }
  }
  const froth=foam.mesh(root,{transparent:true,opacity:.73,depthWrite:false,emissive:0xadeeee});
  froth.renderOrder=2;froth.castShadow=false;limit(froth,1041,185);
  return t=>{
    for(const o of clouds)if(o.g.visible){
      const f=(o.seed+t*.49)%1;
      o.sprite.position.set(o.x+1.57*f,o.y+2.31*f,o.z+2*f);
      o.sprite.scale.setScalar(o.size*(.59+sin(f*PI)*.57));
    }
  };
}
// Contact darkening stays on the sprung wheel's tangent plane. Pull it
// away with the wheel on take-off and draw below the clear water layer.
function tireShadows(root){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'#160e0bf2');gradient.addColorStop(.38,'#160e0b9a');gradient.addColorStop(1,'#160e0b00');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const material=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false});
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-PI/2),material,360);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.renderOrder=-3;root.add(mesh);
  const patch=new T.Object3D(),up=new V(0,1,0);
  return run=>{
    mesh.count=0;
    function place(car){
      for(const n of car.tires)if(n.contact&&n.normalLoad>0){
        patch.position.copy(n.point).addScaledVector(n.normal,.025);
        patch.quaternion.setFromUnitVectors(up,n.normal);
        patch.scale.setScalar(.71+1.8*n.wheelSpec.width);
        patch.updateMatrix();mesh.setMatrixAt(mesh.count++,patch.matrix);
      }
    }
    if(!run.rescue)place(run.car);
    for(const bot of run.bots)if(!bot.delay&&abs(bot.s-run.car.s)<85)place(bot.car);
    mesh.instanceMatrix.needsUpdate=true;
  };
}
export function valley(root){
  const clock={value:0},chunks=[];
  const limit=(mesh,s,range)=>chunks.push({mesh,s,range});
  const water=ground(root,clock,limit);
  mountains(root,limit);flora(root,limit);stations(root,limit);bridge(root,limit);pavilion(root,limit);
  const mist=cascades(root,clock,water,limit),sync=festival(root,'highland'),patches=tireShadows(root);
  return (run,camera,t,high)=>{
    clock.value=t;
    for(const {mesh,s,range} of chunks){
      const reach=high||range>600?range:Math.max(95,range*.72);
      mesh.visible=abs(s-run.car.s)<reach;
      if(mesh.userData.gate&&mesh.visible&&run.car.s>s&&run.car.s<s+20){
        const gate=H.section(s);
        if(camera.position.clone().sub(gate.c).dot(gate.f)<1.5)mesh.visible=false;
      }
    }
    patches(run);mist(t);sync(run,camera);
  };
}
