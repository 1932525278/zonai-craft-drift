import * as THREE from '../vendor/three.module.min.js';
export const SEA=-5.8;
const PI=Math.PI; export const min=-32,max=1036;
const turns=[[-32,0],[116,0],[222,21],[353,-14],[412,-26],[478,0],[624,0],[727,-49],[846,-49],[950,-12],[1038,-12]];
export const RAMPS=[
  [22,36,4.5,5.6],[238,252,3.2,5],[288,304,4,5.2],[492,514,9.8,6.7],[756,776,6,5.4],[882,896,3.7,5]
];
const clamp=THREE.MathUtils.clamp;
export const rows=[];
for(let s=min;s<=max+2;s+=2){
  const k=turns.findIndex(([v])=>v>=s);
  const [e,b]=turns[k], [u,a]=turns[Math.max(0,k-1)];
  const t=k?(s-u)/(e-u):0;
  const x=a+(b-a)*(.5-.5*Math.cos(PI*t));
  const h=s<100?0:1.6-1.6*Math.cos((s-100)*.029);
  const plaza=Math.sqrt(Math.max(0,43**2-(s-977)**2));
  const road=Math.max(8.5,plaza);
  const left=road+23+3*Math.cos(s*.077),right=road+5+1.8*Math.sin(s*.14)+1.1*Math.cos(s*.27);
  const fork=clamp(Math.min((s-320)/44,(526-s)/45),0,1);
  rows.push({x,h,left,right,road,sand:17*Math.sin(fork*PI/2)});
}
export function rowIndex(s){return clamp(Math.floor((s-min)*.5),0,rows.length-2);}
export function roadX(s){
  const i=rowIndex(s);
  return THREE.MathUtils.lerp(rows[i].x,rows[i+1].x,clamp((s-min)*.5-i,0,1));
}
export function roadYaw(s){return -Math.atan((roadX(s+2)-roadX(s-2))*.25);}
export function sampleWorldHeight(x,z,out={normal:new THREE.Vector3()}){
  const s=-z,i=rowIndex(s),a=rows[i],b=rows[i+1],t=clamp((s-min)*.5-i,0,1);
  const dx=x-(a.x+(b.x-a.x)*t);
  let h=a.h+(b.h-a.h)*t,slope=(b.h-a.h)*.5;
  const edge=a.road+(b.road-a.road)*t;
  let surface='grass';
  if(s<min||s>max||dx<-(a.left+(b.left-a.left)*t)||dx>a.right+(b.right-a.right)*t){
    h=SEA; slope=0; surface='water';
  }else if(Math.abs(dx)<=edge){
    surface=(dx*dx+(s-977)**2<196)?'grass':'road';
    for(let j=0;j<RAMPS.length;j++){
      const r=RAMPS[j];
      if(s>=r[0]&&s<=r[1]&&Math.abs(dx)<=r[3]){
        const m=r[2]/(r[1]-r[0]);h+=m*(s-r[0]);slope+=m;surface='ramp';break;
      }
    }
  }else if(s>=320&&s<=526&&Math.abs(dx+a.sand+(b.sand-a.sand)*t)<=4) surface='sand';
  out.height=h;out.normal.set(0,1,slope).normalize();out.surface=surface;
  return out;
}

import {finish} from './finish.js';
export function course(scene){
  const pos=[],colors=[],collision=[],indices=[];
  function solid(a,b,d,e){
    const k=collision.length/3;
    collision.push(...a,...b,...d,...e);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  function quad(c,a,b,d,e){
    if([0xe29b42,0xeaaa51,0x9d4c2b,0x904836,0xbc865f,0xc18b60].includes(c))solid(a,b,d,e);
    if(!scene)return;
    const col=new THREE.Color(c);
    for(const p of [a,b,d,a,d,e]){pos.push(...p);colors.push(col.r,col.g,col.b);}
  }
  for(let i=0;i<rows.length-2;i++){
    const s=min+i*2, a=rows[i],b=rows[i+1];
    solid([a.x-a.left,a.h,-s],[a.x+a.right,a.h,-s],[b.x+b.right,b.h,-s-2],[b.x-b.left,b.h,-s-2]);
    function ribbon(c,l,r,n=l,m=r,offset=0){
      quad(c,[a.x+l,a.h+offset,-s],[a.x+r,a.h+offset,-s],[b.x+m,b.h+offset,-s-2],[b.x+n,b.h+offset,-s-2]);
    }
    ribbon(i%3===0?0x9ddb50:0x99d94b,-a.left,-a.road,-b.left,-b.road);
    ribbon(i%4===0?0xabe254:0xa5de50,a.road,a.right,b.road,b.right);
    if(s>=320&&s<526) ribbon(0xffcd79,Math.min(-a.sand-4,-a.road),Math.min(-a.road,-a.sand+4),
      Math.min(-b.sand-4,-b.road),Math.min(-b.road,-b.sand+4),.007);
    ribbon(i%4===1?0xb4af9e:0xb2ad9f,-a.road,a.road,-b.road,b.road);
    if(s>=934&&s<1020){
      const cut=Math.sqrt(Math.max(0,14**2-(s-977)**2)),end=Math.sqrt(Math.max(0,14**2-(s+2-977)**2));
      ribbon(0x82c94c,-cut,cut,-end,end,.012);
    }
    for(const sign of [-1,1]){
      const xa=sign*a.road,xb=sign*b.road;
      ribbon(i%2?0xfff2cc:0x16a795,xa-.29,xa+.29,xb-.29,xb+.29,.006);
      ribbon(0xfff5d6,xa-sign*.76-.094,xa-sign*.76+.094,xb-sign*.76-.094,xb-sign*.76+.094,.006);
      const x=a.x+(sign>0?a.right:-a.left),u=b.x+(sign>0?b.right:-b.left);
      quad(i%3?0xbc865f:0xc18b60,[x,a.h,-s],[u,b.h,-s-2],[u+sign,SEA-1,-s-2],[x+sign,SEA-1,-s]);
      quad(0x81b742,[x,a.h,-s],[u,b.h,-s-2],[u+.15*sign,b.h-.56,-s-2],[x+.15*sign,a.h-.56,-s]);
    }
    if(i%4<2&&s<930) ribbon(0xfff6d8,-.105,.105,undefined,undefined,.007);
    if(s===8||s===920) for(let k=0;k<16;k++)
      ribbon(k%2?0xfffbe4:0x354b48,k-8,k-7,undefined,undefined,.01);
    for(const [start,end,h,w] of RAMPS){
      if(s<start||s>=end) continue;
      const low=a.h+(s-start)*h/(end-start),high=b.h+(s+2-start)*h/(end-start);
      const p=(x,t,o=0)=>[a.x+(b.x-a.x)*t+x,low+(high-low)*t+o,-s-2*t];
      quad(i%2?0xe29b42:0xeaaa51,p(-w,0),p(w,0),p(w,1),p(-w,1));
      for(const j of [-1,1]){
        const x=w*j;
        quad(0x9d4c2b,p(x,0),p(x,1),[b.x+x,b.h,-s-2],[a.x+x,a.h,-s]);
        quad(i%2?0xfff6bc:0xee592d,p(x,0,.01),p(x-.55*j,0,.01),p(x-.55*j,1,.01),p(x,1,.01));
        if(i%2===0) quad(0xfff6ae,p(0,.63,.015),p(2.6*j,0,.015),p(2.6*j,.33,.015),p(0,.96,.015));
      }
      if(s+2===end) quad(0x904836,p(-w,1),p(w,1),[b.x+w,b.h,-end],[b.x-w,b.h,-end]);
    }
  }
  if(!scene)return {vertices:new Float32Array(collision),indices:new Uint32Array(indices)};
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const uv=[];
  for(let k=0;k<pos.length;k+=3)uv.push(pos[k]/4,pos[k+2]/4);
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const road=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.73,...finish('asphalt')}));
  road.receiveShadow=true;scene.add(road);
}
export function cratePositions(){
  const homes=[];
  for(const [s,dx] of [[14,-5],[93,0],[137,-5],[186,3],[234,4],[352,0],[404,-16],[467,3],[598,-1],[704,2],[838,-4],[936,2],[981,-22]]){
    const x=roadX(s)+dx,y=sampleWorldHeight(x,-s).height;
    for(let i=0;i<6;i++){
      const level=i<3?0:i<5?1:2;
      homes.push(new THREE.Vector3(x+[-1.27,0,1.27,-.635,.635,0][i],y+.625+level*1.255,-s));
    }
  }
  return homes;
}
