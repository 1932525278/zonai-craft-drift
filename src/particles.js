import * as THREE from '../vendor/three.module.min.js';

const schemes={
  break:[0x0cffa7,0xafff55,0x38fffb],celebrate:[0xff5555,0xffce19,0x55ffef],
  fire:[0x62ffdd,0xfff8a3,0x1df5ce],smoke:[0xfffbe8,0xf6f5e2,0xd2ebe7],
  box:[0x854621,0xd38432,0xffc46d],ring:[0xffc000,0xffea65,0xffffc9],water:[0x44d4ff,0xbfecff,0xfaffff]
};
export class Particles{
  constructor(scene){
    this.pool=Array.from({length:650},()=>({life:0,p:new THREE.Vector3(),v:new THREE.Vector3(),c:new THREE.Color()}));
    this.index=0;this.dummy=new THREE.Object3D();this.dir=new THREE.Vector3();
    this.mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
      new THREE.MeshBasicMaterial({vertexColors:false,transparent:true,opacity : 0.81,depthWrite:false}),this.pool.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count=0;this.mesh.frustumCulled=false;
    scene.add(this.mesh);
  }
  clear(){this.pool.forEach(a=>a.life=0);this.mesh.count=0;}
  burst(kind,p,count,dir){
    const r=Math.random;
    for(let i=0;i<count;i++){
      const a=this.pool[this.index++%this.pool.length];
      const smoke=kind==='smoke',fire=kind==='fire';
      const speed=kind==='celebrate'?22:smoke?1.1:fire?2:kind==='water'?11:7;
      a.kind=kind;a.life=a.max=(kind==='celebrate'?1.66:fire ? 0.29:smoke ? 0.85:1.09)*(.43+r()*.57);
      a.size=kind==='celebrate' ? 0.235:smoke ? 0.27:fire ? 0.072 : 0.07+r()*.112;
      a.p.copy(p);a.v.set((r()-.5)*speed,(r()+.14)*speed,(r()-.5)*speed);
      if(dir){a.p.addScaledVector(dir,.7);a.v.addScaledVector(dir,9+r()*11);}
      a.c.setHex(schemes[kind][i%3]);
    }
  }
  trail(body){
    for(const n of body.nodes){
      if(n.nozzle&&body.boost) this.burst('fire',n.world,3,this.dir.copy(n.nozzle).applyQuaternion(body.q));
      if(n.contact&&body.drifting&&!n.front)
        this.burst('smoke',this.dir.copy(n.world).addScaledVector(body.up,-.48),2);
    }
  }
  update(dt){
    let i=0;
    const o=this.dummy;
    for(const a of this.pool){
      if((a.life-=dt)<=0) continue;
      const smoke=a.kind==='smoke',s=a.size*(smoke?1.65-a.life/a.max:a.life/a.max);
      if(!smoke) a.v.y-=dt*13;
      a.p.addScaledVector(a.v,dt);o.position.copy(a.p);
      o.rotation.set(a.life*8,i,a.life*4);
      o.scale.set(s,s*(a.kind==='ring'||a.kind==='box'?2.44:1),s);
      o.updateMatrix();this.mesh.setMatrixAt(i,o.matrix);this.mesh.setColorAt(i++,a.c);
    }
    this.mesh.count=i;this.mesh.instanceMatrix.needsUpdate=true;
    if(i) this.mesh.instanceColor.needsUpdate=true;
  }
}
