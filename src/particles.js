import {PARTS,Y} from './parts.js';
import * as THREE from '../vendor/three.module.min.js';

const schemes={
  mud:[0x301b0f,0xa76835,0x170e09],dust:[0xf1c48c,0xbd915e,0xe4b87b],spray:[0x9be9ff,0xd6fff9,0xffffff],
  sparks:[0x25fff2,0xffca32,0xff3b38],break:[0x0cffa7,0xafff55,0x38fffb],celebrate:[0xff5555,0xffce19,0x55ffef],
  fire:[0x62ffdd,0xfff8a3,0x1df5ce],smoke:[0xfffbe8,0xf6f5e2,0xd2ebe7],
  soot:[0x252b31,0x454348,0x161f26],ember:[0xff781f,0xffbf4a,0xff4513],arc:[0x5afffe,0xffcd56,0xc7fffa],
  box:[0x854621,0xd38432,0xffc46d],ring:[0xffc000,0xffea65,0xffffc9],water:[0x44d4ff,0xbfecff,0xfaffff]
};
export class Particles{
  constructor(scene){
    this.pool=Array.from({length:650},()=>({life:0,p:new THREE.Vector3(),v:new THREE.Vector3(),c:new THREE.Color()}));
    this.density=1;this.index=0;this.dummy=new THREE.Object3D();this.dir=new THREE.Vector3();
    this.mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
      new THREE.MeshBasicMaterial({vertexColors:false,transparent:true,opacity : 0.81,depthWrite:false}),this.pool.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count=0;this.mesh.frustumCulled=false;
    this.vapor=new THREE.InstancedMesh(new THREE.CylinderGeometry(.94,1,1,6,1,true),
      new THREE.MeshBasicMaterial({color:0xfaffff,transparent:true,opacity:.48,depthWrite:false}),240);
    this.vapor.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.vapor.frustumCulled=false;this.vapor.count=0;
    this.lines=Array.from({length:240},()=>({life:0,center:new THREE.Vector3(),q:new THREE.Quaternion()}));
    this.tip=new THREE.Vector3();this.head=0;
    scene.add(this.mesh,this.vapor);
  }
  clear(){
    this.pool.forEach(a=>a.life=0);this.lines.forEach(l=>l.life=0);
    this.mesh.count=this.vapor.count=0;
  }
  condensation(body,n){
    const hot=body.air>.06&&(body.speed>28||body.speed>16&&Math.abs(body.aoa)>12);
    const a=n.aero;
    if(!hot){a.tips=null;return;}
    const fresh=!a.tips;
    a.tips??=[new THREE.Vector3(),new THREE.Vector3()];
    for(let i=0;i<2;i++){
      const prev=a.tips[i],tip=this.tip.copy(a.span).multiplyScalar((i-.5)*PARTS.wing.span)
        .addScaledVector(a.chord,-.17).applyQuaternion(body.q).add(n.world);
      const length=tip.distanceTo(prev);
      if(!fresh&&length>.015&&length<9){
        const l=this.lines[this.head++%this.lines.length];
        l.life=.47;l.length=length+.023;
        l.center.lerpVectors(prev,tip,.5);
        l.q.setFromUnitVectors(Y,this.dir.subVectors(tip,prev).normalize());
        l.radius=.022+Math.min(.036,Math.abs(body.aoa)*.0018);
      }
      prev.copy(tip);
    }
  }
  burst(kind,p,count,dir){
    const r=Math.random;
    for(let i=0;i<Math.round(count*this.density);i++){
      const a=this.pool[this.index++%this.pool.length];
      const smoke=kind==='smoke'||kind==='soot',fire=kind==='fire';
      const speed=kind==='celebrate'?22:smoke?1.1:fire?2:kind==='water'?11:7;
      a.kind=kind;a.life=a.max=(kind==='celebrate'?1.66:fire ? 0.29:smoke ? 0.85:1.09)*(.43+r()*.57);
      a.size=kind==='sparks'?.064:kind==='celebrate' ? 0.235:smoke ? 0.27:fire ? 0.072 : 0.07+r()*.112;
      a.p.copy(p);a.v.set((r()-.5)*speed,(r()+.14)*speed,(r()-.5)*speed);
      if(kind==='soot'){a.p.y+=.32;a.v.y+=1.6;a.size=.15+r()*.14;}
      if(kind==='ember'){a.size=.037;a.life=a.max=.18+r()*.32;}
      if(dir){a.p.addScaledVector(dir,.7);a.v.addScaledVector(dir,9+r()*11);}
      a.c.setHex(schemes[kind][i%3]);
    }
  }
  batteryBreak(p){
    this.burst('arc',p,46);
    // Connected flashes share the particle pool and the same instanced draw.
    const from=new THREE.Vector3(),to=new THREE.Vector3(),axis=new THREE.Vector3();
    for(let j=0;j<Math.ceil(10*this.density);j++){
      axis.randomDirection().multiplyScalar(.44);from.copy(p);
      for(let k=1;k<=5;k++){
        const a=this.pool[this.index++%this.pool.length];
        to.randomDirection().multiplyScalar(.23).add(p).addScaledVector(axis,k);
        a.p.lerpVectors(from,to,.5);a.v.subVectors(to,from);
        a.kind='bolt';a.size=.051;a.c.setHex(schemes.arc[j%3]);
        a.life=a.max=.17+.08*Math.random();
        from.copy(to);
      }
    }
  }
  firework(p){
    const n=Math.round(88*this.density),color=schemes.celebrate[Math.floor(3*Math.random())];
    for(let i=0;i<n;i++){
      const a=this.pool[this.index++%this.pool.length],y=(i+.5)*2/n-1,r=Math.sqrt(1-y*y),angle=i*2.4;
      a.p.copy(p);a.kind='star';a.size=.075;a.life=a.max=1.24+Math.random()*.26;
      a.v.set(r*Math.cos(angle),y,r*Math.sin(angle)).multiplyScalar(5+Math.random()*1.1);
      a.v.y+=2.1;a.c.setHex(i%3?color:0xfff195);
    }
  }
  scatter(body,n,dt){
    const speed=Math.abs(n.roadSpeed),water=n.waterIntensity,mud=n.mudIntensity;
    const kind=water&&speed>2?'spray':mud&&(n.motor||speed>4||Math.abs(n.rel.dot(n.side))>.75)?'mud':
      (n.surface==='gravel'||n.surface==='dirt')&&!n.front&&speed>10?'dust':null;
    if(!kind)return;
    const k=Math.min(1,speed/24),r=Math.random;
    const amount=water?(72+178*k)*(.55+.45*water):mud?(43+125*k)*(.4+.6*mud):36*k;
    n.scatter=(n.scatter||0)+this.density*amount*dt;
    while(n.scatter>=1){
      n.scatter--;
      const a=this.pool[this.index++%this.pool.length],side=Math.sign(n.lateral)||(r()<.5?1:-1);
      a.kind=kind;a.c.setHex(schemes[kind][Math.floor(3*r())]);
      a.p.copy(n.point).addScaledVector(n.side,side*(n.wheelSpec.width*.42+.18*r()));
      a.p.y+=n.waterDepth+.06;
      a.life=a.max=(water?.74:mud?.8:.52)*(.68+.32*r());
      a.size=water?.03+.098*r():mud?.049+.15*r():.11+.21*r();
      a.v.copy(body.vel).multiplyScalar(.29+.46*r()).addScaledVector(n.side,side*(.24+r())*(1+6*k));
      a.v.y=(water?3.8+8*k:mud?3+6*k:1.8)*(.33+.78*r());
    }
  }
  trail(body,dt=1/60){
    if(body.powers?.turbo>body.arena.time||body.padTime>.27){
      for(let j=0;j<3*this.density;j++){
        const a=this.lines[this.head++%this.lines.length],t=Math.random()*Math.PI*2;
        a.center.copy(body.pos).addScaledVector(body.right,3*Math.cos(t)).addScaledVector(body.up,2.4*Math.sin(t));
        a.q.setFromUnitVectors(Y,body.forward);a.length=3+Math.random()*2;a.life=.19;a.radius=.043;
      }
    }
    for(const n of body.nodes){
      if(n.damage>.55&&body.arena.time>=(n.nextSmoke??0)){
        n.nextSmoke=body.arena.time+.07;
        this.burst('soot',n.world,2);
        if(Math.random()<.28)this.burst('ember',n.world,3);
      }
      if(n.p.type==='wing')this.condensation(body,n);
      if(n.nozzle&&body.boost) this.burst('fire',n.world,3,this.dir.copy(n.nozzle).applyQuaternion(body.q));
      if(n.contact&&body.arena.map==='highland')this.scatter(body,n,dt);
      if(n.contact&&body.drifting&&!n.front&&!n.mudIntensity&&!n.waterIntensity)
        this.burst('smoke',n.point,2);
    }
  }
  update(dt){
    let i=0;
    const o=this.dummy;
    for(const line of this.lines){
      if((line.life-=dt)<=0)continue;
      const r=line.radius*Math.sqrt(line.life/.47);
      o.position.copy(line.center);o.quaternion.copy(line.q);o.scale.set(r,line.length,r);
      o.updateMatrix();this.vapor.setMatrixAt(i++,o.matrix);
    }
    this.vapor.count=i;if(i)this.vapor.instanceMatrix.needsUpdate=true;
    i=0;
    for(const a of this.pool){
      if((a.life-=dt)<=0) continue;
      const smoke=a.kind==='smoke'||a.kind==='soot',bolt=a.kind==='bolt';
      const s=a.size*(smoke?1.65-a.life/a.max:a.life/a.max);
      if(!smoke&&!bolt)a.v.y-=dt*(a.kind==='star'?5:a.kind==='dust'?.9:a.kind==='spray'?20:13);
      if(!bolt)a.p.addScaledVector(a.v,dt);
      o.position.copy(a.p);
      o.rotation.set(a.life*8,i,a.life*4);
      const streak=a.kind==='star'||a.kind==='ember'||a.kind==='arc'||a.kind==='spray';
      if(streak||bolt)o.quaternion.setFromUnitVectors(Y,this.dir.copy(a.v).normalize());
      o.scale.set(s,bolt?a.v.length()*.61:s*(a.kind==='spray'?2.65:streak?4:a.kind==='ring'||a.kind==='box'?2.44:1),s);
      o.updateMatrix();this.mesh.setMatrixAt(i,o.matrix);this.mesh.setColorAt(i++,a.c);
    }
    this.mesh.count=i;this.mesh.instanceMatrix.needsUpdate=true;
    if(i) this.mesh.instanceColor.needsUpdate=true;
  }
}
