import * as THREE from '../vendor/three.module.min.js';
import RAPIER from '../vendor/rapier.mjs';
import { PARTS,exhaust,yaw,Y,thrustOf } from './parts.js';
import { Arena,GRAVITY,STEP } from './arena.js';
import { pads } from './track.js';
import { sampleWorldHeight } from './coast.js';
export {GRAVITY,STEP};
const V=THREE.Vector3, Q=THREE.Quaternion, R=RAPIER, clamp=THREE.MathUtils.clamp;
const socket=p=>new V(p.x,p.y+(p.type==='balloon' ? 0.475:0),p.z);
const location=p=>new V(p.x,p.y,p.z);
const REST=.82, SPRING_K=720, DAMP=39;
const empty=()=>{};

// Blueprint preview uses exactly the centres and masses supplied to Rapier.
export function measure(plan){
  let mass=0,wheels=0,lift=0,thrust=0,bumpers=0,gyros=0,springs=0;
  const center=new V(),net=new V(),moment=new V(),axle=new V();
  const tires=[];
  for(const p of plan){
    const spec=PARTS[p.type];
    mass+=spec.mass;center.addScaledVector(socket(p),spec.mass);
    if(p.type==='wheel'){wheels++;axle.add(location(p));tires.push(p.x);}
    if(p.type==='bumper')bumpers++;
    if(p.type==='stabilizer')gyros++;
    if(p.type==='spring')springs++;
    if(p.type==='balloon')lift+=spec.lift;
    if(p.type==='thruster'){thrust+=thrustOf(p);net.addScaledVector(exhaust(p),-thrustOf(p));}
  }
  center.divideScalar(mass||1);
  for(const p of plan)if(p.type==='thruster')
    moment.addScaledVector(location(p).sub(center).cross(exhaust(p)),-thrustOf(p));
  axle.divideScalar(wheels||1);
  const offset=center.clone().sub(axle),high=offset.y>.53||Math.max(...tires)-Math.min(...tires)<1;
  const balance=!wheels?'无轮 · 靠喷射移动':!gyros&&high?'易侧翻 · 建议装不倒翁':
    Math.abs(offset.x)>.35?'重心偏'+(offset.x>0?'右':'左'):Math.abs(offset.z)>.56?'重心偏'+(offset.z>0?'后':'前'):
    gyros?'陀螺平衡已启用':'重心平衡';
  return {mass,center,wheels,lift,thrust,bumpers,gyros,springs,balance,net,moment};
}
function cuboid(p){
  const {size,mass}=PARTS[p.type];
  return R.ColliderDesc.cuboid(...size.map(x=>x/2)).setMass(mass)
    .setFriction(p.type==='wheel' ? 0.09:.55).setRestitution(p.type==='bumper' ? 0.28:.035);
}
function node(p,index,vehicle){
  const base=location(p),col=vehicle.world.createCollider(cuboid(p)
    .setTranslation(...socket(p).toArray()).setRotation(new Q().setFromAxisAngle(Y,yaw(p)))
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(5),vehicle.rb);
  return {p,index,col,base,wheel:p.type==='wheel',nozzle:p.type==='thruster'?exhaust(p):null,
    world:new V(),normal:new V(),point:new V(),contact:false,spin:0,travel:0,steer:0};
}
export class Vehicle{
  constructor(plan,arena=new Arena(),cp=0){
    this.arena=arena;this.world=arena.world;this.plan=plan;
    this.pos=new V();this.origin=new V();this.vel=new V();this.omega=new V();this.q=new Q();
    this.up=new V();this.right=new V();this.forward=new V();
    this.surface=new V();this.target=Y.clone();this.lastTarget=Y.clone();this.down=new V();
    this.ray=new R.Ray(new V(),new V());
    this.seatYaw=yaw(plan.find(p=>p.type==='seat'));
    this.localFront=new V(0,0,-1).applyAxisAngle(Y,this.seatYaw);
    this.localRight=new V(1,0,0).applyAxisAngle(Y,this.seatYaw);
    this.fragile=true;this.debris=[];this.float=true;
    this.reset(cp);
  }
  dispose(){
    if(this.rb)this.world.removeRigidBody(this.rb);
    for(const d of this.debris)this.world.removeRigidBody(d.rb);
    this.debris.length=0;this.rb=null;
  }
  reset(cp=0){
    const {pos,angle}=this.arena.start(cp);
    this.dispose();this.cp=cp;this.baseHeight=pos.y;
    const clearance=Math.max(...this.plan.map(p=>(p.type==='wheel'?REST:.52)-p.y));
    this.q.setFromAxisAngle(Y,angle-this.seatYaw);
    this.rb=this.world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true)
      .setTranslation(pos.x,pos.y+clearance+.025,pos.z).setRotation(this.q)
      .setCanSleep(false).setAngularDamping(.36).setLinearDamping(.036));
    this.nodes=this.plan.map((p,i)=>node(p,i,this));
    this.recalculate();
    this.target.copy(Y);this.lastTarget.copy(Y);
    this.steer=0;this.energy=1;this.cooling=false;this.cooldown=0;this.springHeld=false;
    this.grounded=this.boost=this.drifting=false;this.air=0;this.jumpStart=null;
    this.padTime=0;this.lastPad=null;this.breakDelay=0;this.contacts=0;this.lean=0;
    this.read();
  }
  recalculate(){
    this.rb.recomputeMassPropertiesFromColliders();
    Object.assign(this,measure(this.nodes.map(n=>n.p)));
    this.mass=this.rb.mass();this.center.copy(this.rb.localCom());
    this.inertia=new V().copy(this.rb.principalInertia());
    this.axes=new Q().copy(this.rb.principalInertiaLocalFrame());
    this.byHandle=new Map();
    for(const n of this.nodes){
      n.front=n.base.clone().sub(this.center).dot(this.localFront)>.05;
      this.byHandle.set(n.col.handle,n);
    }
  }
  read(){
    const {rb,q}=this;
    q.copy(rb.rotation()).normalize();
    this.pos.copy(rb.worldCom());this.origin.copy(rb.translation());
    this.vel.copy(rb.linvel());this.omega.copy(rb.angvel());this.speed=this.vel.length();
    this.forward.copy(this.localFront).applyQuaternion(q);
    this.right.copy(this.localRight).applyQuaternion(q);this.up.copy(Y).applyQuaternion(q);
    this.down.copy(this.up).negate();
    for(const n of this.nodes)n.world.copy(n.base).applyQuaternion(q).add(this.origin);
  }
  // Spring/damper, tire axes and slip are evaluated at each actual contact,
  // relative to the moving surface. A hinged deck gets the opposite load.
  tire(n,throttle){
    const {ray,world,rb,down,up,forward}=this;
    ray.origin.copy(n.world).addScaledVector(up,.21);ray.dir.copy(down);
    const hit=world.castRayAndGetNormal(ray,REST+.21,true,R.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,undefined,rb);
    n.contact=false;n.travel=.5-REST;
    n.steer=n.front?-this.steer*clamp(10/(this.speed+4),.205,.53):0;
    if(!hit||n.normal.copy(hit.normal).dot(up)<.28){n.spin-=throttle*STEP*8;return;}
    const dist=hit.timeOfImpact-.21,normal=n.normal;
    n.travel=clamp(.5-dist,-.32,.12);
    const point=n.point.copy(n.world).addScaledVector(down,dist);
    const other=hit.collider.parent();
    const rel=new V().copy(rb.velocityAtPoint(point));
    if(other)rel.sub(other.velocityAtPoint(point));
    const load=clamp((REST-dist)*SPRING_K-rel.dot(normal)*DAMP,0,625);
    n.contact=true;this.contacts++;this.surface.add(normal);
    const tangent=forward.clone().applyAxisAngle(up,n.steer).projectOnPlane(normal).normalize();
    const side=new V().crossVectors(tangent,normal);
    const speed=rel.dot(tangent),slip=rel.dot(side);
    n.spin-=speed*STEP*2;
    const friction=this.grip*(this.drifting?(n.front ? 0.9:.085):1);
    const drive=clamp(8.5*this.wheels/this.mass,.3,1.16);
    const max=throttle<0?14:38;
    let motor=throttle*(speed*throttle<0?28:17*drive*clamp(1-(speed/max)**2,0,1));
    if(!throttle&&!this.boost)motor=-speed*.46;
    const longitudinal=clamp(motor,-load*1.5,load*1.5)*this.grip;
    const lateral=clamp(-slip*(n.front?10:32)*friction,-load*1.87*friction,load*1.87*friction);
    const force=normal.clone().multiplyScalar(load).addScaledVector(tangent,longitudinal)
      .addScaledVector(side,lateral).multiplyScalar(this.mass/this.wheels);
    rb.addForceAtPoint(force,point,true);
    if(other?.isDynamic()){
      if(this.arena.types.get(hit.collider.handle)?.kind==='bridge')other.addForceAtPoint(force.negate(),point,true);
      else other.applyImpulseAtPoint(force.multiplyScalar(-STEP),point,true);
    }
  }
  stabilize(){
    if(!this.gyros)return;
    const {target,lastTarget,up,omega}=this;
    lastTarget.copy(target);
    if(this.contacts)target.lerp(this.surface,.38).normalize();
    else if(this.air>.07)target.lerp(Y,.085).normalize();
    const error=new V().crossVectors(up,target),length=error.length();
    if(length>1e-6)error.multiplyScalar(Math.atan2(length,up.dot(target))/length);
    else if(up.dot(target)<0)error.copy(this.forward).multiplyScalar(Math.PI);
    // Damping relative to the moving reference, so the motor never resists
    // forward pitch through the loop. Yaw is left to tires / air rudder.
    const derivative=new V().crossVectors(lastTarget,target).multiplyScalar(1/STEP)
      .sub(omega).projectOnPlane(target);
    const response=Math.min(2.2,Math.sqrt(this.gyros));
    const accel=error.multiplyScalar(345*response).addScaledVector(derivative,31*Math.sqrt(response));
    const frame=this.q.clone().multiply(this.axes);
    accel.clampLength(0,185*response).applyQuaternion(frame.clone().invert()).multiply(this.inertia).applyQuaternion(frame);
    this.rb.addTorque(accel,true);
  }
  step(input={},emit=empty){
    const {rb,arena,world,vel,up,forward,pos}=this;
    const {turn=0,throttle=0}=input;
    arena.beforeStep();rb.resetForces(false);rb.resetTorques(false);
    this.cooldown=Math.max(0,this.cooldown-STEP);this.breakDelay-=STEP;this.padTime-=STEP;
    this.steer+=(turn-this.steer)*(1-Math.exp(-STEP*10));
    this.boost=!!(input.boost&&this.thrust&&!this.cooling&&this.energy>0);
    this.energy=clamp(this.energy+STEP*(this.boost?-.196:.32),0,1);
    if(!this.energy)this.cooling=true;
    if(this.energy>.24||!input.boost)this.cooling=false;
    this.drifting=!!(input.drift&&this.grounded&&this.speed>4&&this.wheels);
    this.contacts=0;this.surface.setScalar(0);this.grip=1;
    if(arena.map==='coast'){
      const surface=sampleWorldHeight(pos.x,pos.z).surface;
      this.grip=surface==='sand' ? 0.56:surface==='grass' ? 0.76:1;
    }
    const airspeed=vel.dot(forward);
    // Ordinary quadratic drag and local downforce only. No track magnet.
    rb.addForce(vel.clone().multiplyScalar(-.0019*this.speed*this.mass),true);
    if(this.wheels)rb.addForce(this.down.clone().multiplyScalar(.0024*airspeed**2*this.mass),true);
    for(const n of this.nodes){
      if(n.wheel)this.tire(n,throttle);
      if(n.nozzle&&this.boost){
        const axis=n.nozzle.clone().applyQuaternion(this.q);
        const tip=n.world.clone().addScaledVector(axis,n.p.pitch===2 ? 0.38:.49);
        rb.addForceAtPoint(axis.multiplyScalar(-thrustOf(n.p)),tip,true);
      }
      if(n.p.type==='balloon'&&this.float){
        const top=n.world.clone().addScaledVector(up,1.15),v=rb.velocityAtPoint(top);
        const lift=PARTS.balloon.lift*clamp((this.baseHeight+29-pos.y)/7,0,1);
        rb.addForceAtPoint(new V(-v.x*.43,lift-v.y*5.25,-v.z*.43),top,true);
      }
    }
    if(this.contacts)this.surface.normalize();
    if(this.lift&&this.float&&!this.contacts){
      const yawForce=-this.steer*(this.boost?7:3)-this.omega.dot(up)*2.4;
      rb.addTorque(up.clone().multiplyScalar(yawForce*this.mass),true);
    }
    this.stabilize();
    if(input.spring&&!this.springHeld&&this.springs&&!this.cooldown){
      for(const n of this.nodes)if(n.p.type==='spring'){
        const power=(this.contacts||this.grounded?16.4:5.2)*Math.min(45,this.mass)/Math.sqrt(this.springs);
        rb.applyImpulseAtPoint(up.clone().multiplyScalar(power),n.world,true);
      }
      this.cooldown=1.8;emit('spring');
    }
    this.springHeld=!!input.spring;
    if(this.contacts&&arena.map==='parkour'){
      let current=null;
      for(const pad of pads){
        const delta=pos.clone().sub(pad.c);
        if(Math.abs(delta.dot(pad.f))>pad.length/2||Math.abs(delta.dot(pad.r))>9||Math.abs(delta.y)>4)continue;
        current=pad;
        if(this.lastPad===pad)break;
        const dir=pad.f.clone().projectOnPlane(this.surface).normalize();
        const speed=vel.dot(dir);
        if(speed>0){
          rb.applyImpulse(dir.multiplyScalar(Math.max(0,pad.speed-speed)*this.mass),true);
          this.padTime=.55;emit('pad',pad.s);
        }
        break;
      }
      this.lastPad=current;
    }
    const oldSpeed=vel.dot(forward);
    const incoming=vel.clone();
    world.step(arena.queue);
    this.read();
    this.lean+=.09*(clamp((vel.dot(forward)-oldSpeed)*.49,-.23,.23)-this.lean);
    const support=this.impacts(emit,incoming);
    const landed=!!this.contacts||support;
    if(!landed){
      if(this.grounded)this.jumpStart=pos.clone();
      this.air+=STEP;
    }else{
      if(this.jumpStart&&this.air>.21){
        const distance=Math.hypot(pos.x-this.jumpStart.x,pos.z-this.jumpStart.z);
        if(distance>2)emit('land',distance);
      }
      this.air=0;this.jumpStart=null;
    }
    this.grounded=landed;
    if(!Number.isFinite(pos.lengthSq()+vel.lengthSq()+this.q.lengthSq()+this.omega.lengthSq())){
      this.reset(this.cp);emit('invalid');
    }
  }
  impacts(emit,incoming){
    const {arena,byHandle}=this;
    let support=false,peak=0,hit=null;
    arena.queue.drainContactForceEvents(e=>{
      const a=e.collider1(),b=e.collider2(),n=byHandle.get(a)||byHandle.get(b);
      if(!n)return;
      const other=arena.types.get(n.col.handle===a?b:a);
      const impulse=e.totalForceMagnitude()*STEP;
      const kind=other?.kind??'ground';
      if(!other||kind==='bridge')support=true;
      if(kind==='box'&&!other.hit){
        other.hit=true;emit('box',new V().copy(other.rb.translation()));
        if(this.bumpers)other.rb.applyImpulse(this.forward.clone().multiplyScalar(6).addScaledVector(Y,5),true);
      }
      if(impulse>1&&other)emit('impact',{kind,impulse,index:n.index});
      const protection=this.nodes.some(k=>k.p.type==='bumper'&&k.base.distanceToSquared(n.base)<=2.1);
      const dangerous=kind==='arm'||kind==='hammer'||kind==='boulder';
      // CCD can concentrate a full landing into a single substep. Require
      // severe closing speed as well as stress for road and deck impacts.
      if(!dangerous&&(kind==='box'||Math.abs(incoming.dot(e.maxForceDirection()))<26))return;
      const stress=impulse/(this.mass*(dangerous?3.75:13.5)*(protection?1.85:1));
      if(stress>peak){peak=stress;hit=n;}
    });
    if(hit&&this.fragile&&this.breakDelay<=0&&peak>1)this.breakPart(hit,emit);
    return support;
  }
  breakPart(hit,emit){
    const candidates=this.nodes.filter(n=>n.p.type!=='seat');
    if(!candidates.length)return;
    const stress=n=>n.base.distanceToSquared(hit.base)-.2*n.base.distanceTo(this.center);
    const n=candidates.sort((a,b)=>stress(a)-stress(b))[0];
    const p=new V().copy(n.col.translation()),q=n.col.rotation();
    const v=new V().copy(this.rb.velocityAtPoint(p)).addScaledVector(p.clone().sub(this.pos).normalize(),5).addScaledVector(Y,3.5);
    const rb=this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setRotation(q)
      .setLinvel(...v.toArray()).setAngvel(this.omega.clone().add(new V(3,6,-5))).setCcdEnabled(true));
    this.world.createCollider(cuboid(n.p).setRestitution(.35),rb);
    this.debris.push({rb,n});
    this.world.removeCollider(n.col,true);
    this.nodes.splice(this.nodes.indexOf(n),1);
    this.recalculate();this.read();this.breakDelay=.24;
    emit('break',{part:n.p.type,pos:p});
  }
  sync(car,dt){
    car.quaternion.copy(this.q);car.position.copy(this.origin);
    for(const n of this.nodes){
      const o=car.children[n.index],a=o.userData;
      o.position.copy(n.base);o.rotation.set(0,yaw(n.p),0);
      if(n.wheel){
        a.steer.position.y=n.travel;a.steer.rotation.y=n.steer;a.roll.rotation.x=n.spin;
      }
      if(a.rider){a.rider.rotation.z=-this.steer*.215;a.rider.rotation.x=-this.lean;}
      if(a.bag)a.bag.material.color.setHex(this.float?0xffffff:0x738a98);
      if(a.rotor)a.rotor.rotation.y+=dt*(7+this.speed*.18);
      if(a.piston){
        const t=1.8-this.cooldown,k=clamp(Math.min(t/.045,(1.2-t)/1.155),0,1);
        a.piston.scale.y=1+1.07*k;a.coil.material.emissive.setRGB(0,k*.6,k*.32);
      }
      if(a.fan){
        a.fan.rotation.z+=dt*(this.boost?38:4);a.flame.visible=this.boost;a.flame.scale.y=.83+Math.random()*.34;
      }
    }
    const inv=this.q.clone().invert();
    for(const {n,rb} of this.debris){
      const o=car.children[n.index];
      o.position.copy(rb.translation()).sub(this.origin).applyQuaternion(inv);
      o.quaternion.copy(rb.rotation()).premultiply(inv);
      if(n.p.type==='balloon')o.position.addScaledVector(Y.clone().applyQuaternion(o.quaternion),-.475);
      if(o.userData.flame)o.userData.flame.visible=false;
    }
  }
}
