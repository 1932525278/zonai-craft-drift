import {PARTS,Y} from './parts.js';
import * as THREE from '../vendor/three.module.min.js';

const schemes={
  contact:[0x4afff6,0xc2ffff,0xffffff],pin:[0x7f4aff,0x44ffda,0xff5273],brick:[0xff5052,0x1dd1ac,0xffc32c],
  flame:[0xff5520,0xffc248,0xff8425],frost:[0x6cdbff,0xc2ffff,0xeffaff],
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
    this.crystals=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
      new THREE.MeshBasicMaterial({transparent:true,opacity:.89,depthWrite:false,toneMapped:false}),this.pool.length);
    this.crystals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crystals.frustumCulled=false;this.crystals.count=0;
    this.vapor=new THREE.InstancedMesh(new THREE.CylinderGeometry(.94,1,1,6,1,true),
      new THREE.MeshBasicMaterial({color:0xfaffff,transparent:true,opacity:.48,depthWrite:false}),240);
    this.vapor.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.vapor.frustumCulled=false;this.vapor.count=0;
    this.lines=Array.from({length:240},()=>({life:0,center:new THREE.Vector3(),q:new THREE.Quaternion()}));
    this.tip=new THREE.Vector3();this.head=0;
    scene.add(this.mesh,this.vapor,this.crystals);
    // Shared batches keep the number of draws independent of the gun count.
    const batch=(geometry,color,opacity=1)=>{
      const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({
        color,transparent:opacity<1,opacity,depthWrite:opacity===1,toneMapped:false,
        blending:opacity<1?THREE.AdditiveBlending:THREE.NormalBlending
      }),96);
      mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);return mesh;
    };
    this.combatMeshes={
      beam:batch(new THREE.CylinderGeometry(.035,.035,1,6),0xc9fff1),
      aura:batch(new THREE.CylinderGeometry(.139,.139,1,8),0x13ffc7,.35),
      cannon:batch(new THREE.IcosahedronGeometry(.215,1),0xffce47),
      missile:batch(new THREE.ConeGeometry(.15,.69,7),0x65ffde),
      flash:batch(new THREE.IcosahedronGeometry(1,2),0xfffbe1,.98),
      fireball:batch(new THREE.IcosahedronGeometry(1,1),0xff6819,.68),
      wave:batch(new THREE.TorusGeometry(1,.029,6,56).rotateX(-Math.PI/2),0xffffff,.94)
    };
    const diamond=this.diamond=new THREE.Group();
    for(const [r,t,color,opacity] of [[1,.065,0x004d45,.83],[1,.032,0xa1ffdc,1]]){
      const ring=new THREE.Mesh(new THREE.TorusGeometry(r,t,4,4),new THREE.MeshBasicMaterial({
        color,transparent:true,opacity,depthWrite:false,depthTest:false,toneMapped:false}));
      ring.renderOrder=opacity===1?11:10;diamond.add(ring);
    }
    diamond.visible=false;scene.add(diamond);this.waves=[];this.flashes=[];this.waveColor=new THREE.Color();
  }
  clear(){
    this.pool.forEach(a=>a.life=0);this.lines.forEach(l=>l.life=0);
    this.mesh.count=this.vapor.count=this.crystals.count=0;
    this.diamond.visible=false;this.waves.length=this.flashes.length=0;
    for(const m of Object.values(this.combatMeshes))m.count=0;
  }
  ring(pos,axis,radius,color,life,drift=0){
    this.waves.push({pos:pos.clone(),axis:axis.clone().normalize(),radius,
      color:new THREE.Color(color),life,drift,age:0});
  }
  muzzle({kind,pos,dir}){
    const power=PARTS[kind].shockwave;
    this.ring(pos,dir,power,kind==='cannon'?0xffb632:0x70ffed,.17+.04*power,3);
    this.flashes.push({pos:pos.clone().addScaledVector(dir,.26),radius:power*.3,life:.105,age:0,dir});
    this.burst('ember',pos,17,dir);
  }
  shatter({pos,target,color}){
    const ball=target==='boulder',small=target==='box',radius=small?1.6:3.25;
    this.ring(pos,Y,radius,color??0xffd343,.29);
    if(ball)this.ring(pos,new THREE.Vector3(.5,.2,1),radius*.85,0xffffed,.23);
    this.burst('sparks',pos,small?12:24);
    const palette=ball?[color,color,0xfffbec,color,0x78ffeb,0xffca46]:schemes[target];
    const total=Math.round((ball?64:small?26:40)*this.density);
    for(let i=0;i<total;i++){
      const a=this.pool[this.index++%this.pool.length];
      a.kind=small?'box':'shard';a.c.setHex(palette[i%palette.length]);
      a.v.randomDirection();
      a.p.copy(pos).addScaledVector(a.v,radius*(.12+.33*Math.random()));
      a.v.multiplyScalar(5+Math.random()*10);a.v.y+=5;
      a.size=(small?.075:.17)*(.7+Math.random());
      a.life=a.max=.4+Math.random()*.54;
    }
  }
  explosion({pos,radius,kind}){
    const heavy=kind==='cannon',power=PARTS[kind].shockwave;
    this.flashes.push({pos:pos.clone(),radius:radius*.61,life:heavy?.33:.26,age:0});
    this.ring(pos,Y,radius,0xffbc30,.29+.09*power);
    this.ring(pos,new THREE.Vector3(1,.38,.45),radius*.91,heavy?0xffd867:0xff8b27,.34);
    if(heavy)this.ring(pos,new THREE.Vector3(-.28,.5,1),radius*.82,0xff8f24,.43);
    this.burst('ember',pos,Math.round(power*37));this.burst('sparks',pos,38);this.burst('soot',pos,22);
  }
  jet(ray,dt){
    const {kind,dir,p,end}=ray,s=PARTS[kind],r=Math.random;
    const length=end.distanceTo(p),spread=Math.tan(s.halfRad);
    const amount=Math.floor(dt*290*this.density+r());
    for(let i=0;i<amount;i++){
      const a=this.pool[this.index++%this.pool.length];
      a.kind=kind;a.c.setHex(schemes[kind][i%3]);a.p.copy(p);
      a.size=(kind==='flame'?.36:.17)*(.55+.9*r());
      a.v.randomDirection().projectOnPlane(dir).multiplyScalar(spread*r()).add(dir).multiplyScalar(44+12*r());
      a.life=a.max=length/a.v.dot(dir)*(.55+.45*r());
    }
  }
  combat(run,camera,dt){
    const meshes=this.combatMeshes,o=this.dummy;
    for(const m of Object.values(meshes))m.count=0;
    const draw=(m,p,dir,x,y=x)=>{
      if(m.count>=m.instanceMatrix.count)return;
      o.position.copy(p);o.scale.set(x,y,x);
      o.quaternion.setFromUnitVectors(Y,dir);
      o.updateMatrix();m.setMatrixAt(m.count++,o.matrix);
    };
    const {arena,car}=run;
    for(const c of arena.drivers??[]){
      if(!c.rb?.isEnabled()||c.pos.distanceToSquared(camera.position)>150**2)continue;
      if(c.frostTime>0){
        const n=c.nodes[Math.floor(Math.random()*c.nodes.length)];
        this.burst('frost',n.world,2);
      }
      for(const n of c.guns){
        const ray=n.stream;
        if(!ray?.end)continue;
        if(arena.time>=(n.nextRipple??0)&&(ray.kind!=='beam'||ray.hit)){
          const scale=PARTS[ray.kind].shockwave;
          if(ray.kind==='beam')this.ring(ray.end,ray.dir,scale,0x72ffdc,.16);
          else this.ring(ray.p,ray.dir,scale*1.6,ray.kind==='flame'?0xff7622:0x70cfff,.27,7);
          n.nextRipple=arena.time+.18;
        }
        if(ray.kind==='beam'){
          const mid=this.tip.lerpVectors(ray.p,ray.end,.5),length=ray.p.distanceTo(ray.end);
          draw(meshes.beam,mid,ray.dir,1,length);draw(meshes.aura,mid,ray.dir,1,length);
          if(ray.hit)this.burst('contact',ray.end,6);
        }else this.jet(ray,dt);
      }
    }
    for(const shot of arena.projectiles??[]){
      const dir=this.dir.copy(shot.v).normalize();
      draw(meshes[shot.kind],shot.p,dir,1);
      this.burst(shot.kind==='missile'?'fire':'ember',shot.p,3,dir.negate());
    }
    for(const f of this.flashes){
      f.age+=dt;
      const t=f.age/f.life;
      if(t>=1)continue;
      const axis=f.dir??Y,r=f.radius,stretch=f.dir?1.85:1;
      const core=r*Math.max(0,1-2.2*t),shell=r*Math.sin(Math.PI*Math.sqrt(t));
      if(core>0)draw(meshes.flash,f.pos,axis,core,core*stretch);
      draw(meshes.fireball,f.pos,axis,shell,shell*stretch);
    }
    this.flashes=this.flashes.filter(f=>f.age<f.life);
    for(const w of this.waves){
      w.age+=dt;
      const t=w.age/w.life,m=meshes.wave;
      if(t>=1||m.count>=m.instanceMatrix.count)continue;
      w.pos.addScaledVector(w.axis,w.drift*dt);
      m.setColorAt(m.count,this.waveColor.copy(w.color).multiplyScalar(1-t*t));
      draw(m,w.pos,w.axis,w.radius*(1-.92*(1-t)**2));
    }
    if(meshes.wave.count)meshes.wave.instanceColor.needsUpdate=true;
    this.waves=this.waves.filter(w=>w.age<w.life);
    for(const m of Object.values(meshes))if(m.count)m.instanceMatrix.needsUpdate=true;
    const lock=car.lock;
    this.diamond.visible=!!lock&&!run.rescue;
    if(lock){
      this.diamond.position.copy(lock.point);this.diamond.quaternion.copy(camera.quaternion);
      this.diamond.scale.setScalar(Math.max(.72,lock.distance*.033));
    }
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
      if(kind==='contact'){
        a.size=.026+r()*.036;a.life=a.max=.075+r()*.16;
        a.v.randomDirection().multiplyScalar(5+r()*9);
      }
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
    let i=0,ice=0;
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
      const plume=a.kind==='flame'||a.kind==='frost';
      const s=a.size*(plume?.65+1.54*Math.sin(Math.PI*a.life/a.max):smoke?1.65-a.life/a.max:a.life/a.max);
      if(!smoke&&!bolt)a.v.y-=dt*(plume?-2:a.kind==='star'?5:a.kind==='dust'?.9:a.kind==='spray'?20:13);
      if(!bolt)a.p.addScaledVector(a.v,dt);
      o.position.copy(a.p);
      o.rotation.set(a.life*8,i,a.life*4);
      const streak=a.kind==='star'||a.kind==='ember'||a.kind==='arc'||a.kind==='spray'||a.kind==='contact';
      if(streak||bolt)o.quaternion.setFromUnitVectors(Y,this.dir.copy(a.v).normalize());
      o.scale.set(s,bolt?a.v.length()*.61:s*(a.kind==='spray'?2.65:streak?4:a.kind==='ring'||a.kind==='box'||a.kind==='frost'?2.44:1),s);
      o.updateMatrix();
      if(a.kind==='shard'){o.scale.set(s*1.2,s*1.58,s*.37);o.updateMatrix();}
      if(a.kind==='frost'||a.kind==='shard'){
        this.crystals.setMatrixAt(ice,o.matrix);this.crystals.setColorAt(ice++,a.c);
      }else{
        this.mesh.setMatrixAt(i,o.matrix);this.mesh.setColorAt(i++,a.c);
      }
    }
    this.mesh.count=i;this.mesh.instanceMatrix.needsUpdate=true;
    if(i) this.mesh.instanceColor.needsUpdate=true;
    this.crystals.count=ice;
    if(ice)this.crystals.instanceMatrix.needsUpdate=this.crystals.instanceColor.needsUpdate=true;
  }
}
