import * as THREE from '../vendor/three.module.min.js';
import RAPIER from '../vendor/rapier.mjs';
import {CAR,interact} from './interactions.js';
import * as trials from './trials.js';
import { PARTS,isWheel,moveWheel,exhaust,yaw,Y,thrustOf } from './parts.js';
import { Arena,GRAVITY,STEP } from './arena.js';
import { SUSPENSION,axles,suspension } from './suspension.js';
import { aeroBalance,aeroNode,aerodynamics } from './aero.js';
import { pads,LOOPS,WALLS,section,progress,CHECKS } from './track.js';
import { sampleWorldHeight } from './coast.js';
export {GRAVITY,STEP};
const V=THREE.Vector3, Q=THREE.Quaternion, R=RAPIER, clamp=THREE.MathUtils.clamp;
const socket=p=>new V(p.x,p.y+(p.type==='balloon' ? 0.475:0),p.z);
const location=p=>new V(p.x,p.y,p.z);
const empty=()=>{};

// Blueprint preview uses exactly the centres and masses supplied to Rapier.
export function measure(plan){
  let mass=0,wheels=0,lift=0,thrust=0,bumpers=0,gyros=0,springs=0;
  const center=new V(),net=new V(),moment=new V(),axle=new V();
  const tires=[];
  for(const p of plan){
    const spec=PARTS[p.type];
    mass+=spec.mass;center.addScaledVector(socket(p),spec.mass);
    if(isWheel(p)){wheels++;axle.add(location(p));tires.push(p.x);}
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
  return {...aeroBalance(plan,center),mass,center,wheels,lift,thrust,bumpers,gyros,springs,balance,net,moment};
}
function cuboid(p){
  const {size,mass}=PARTS[p.type];
  return R.ColliderDesc.cuboid(...size.map(x=>x/2)).setMass(mass)
    .setFriction(isWheel(p) ? 0.09:.55).setRestitution(p.type==='bumper' ? 0.28:.035);
}
function node(p,index,vehicle){
  const base=location(p),col=vehicle.world.createCollider(cuboid(p)
    .setTranslation(...socket(p).toArray()).setRotation(new Q().setFromAxisAngle(Y,yaw(p)))
    .setCollisionGroups(CAR).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(5),vehicle.rb);
  return {p,index,col,base,aero:aeroNode(p),wheel:isWheel(p),moto:p.type==='moto_wheel',nozzle:p.type==='thruster'?exhaust(p):null,
    world:new V(),normal:new V(),point:new V(),contact:false,spin:0,travel:0,steer:0};
}
export class Vehicle{
  constructor(plan,arena=new Arena(),cp=0,tune='balanced'){
    this.tune=typeof tune==='string'?SUSPENSION[tune]||SUSPENSION.balanced:tune;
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
    if(this.rb){
      for(const n of this.nodes)this.arena.types.delete(n.col.handle);
      this.world.removeRigidBody(this.rb);
    }
    for(const d of this.debris)this.world.removeRigidBody(d.rb);
    this.debris.length=0;this.rb=null;
  }
  reset(cp=0){
    const {pos,angle,bank}=this.arena.start(cp);
    this.dispose();this.cp=cp;this.s=this.arena.map==='parkour'?CHECKS[cp]:this.arena.map==='trials'?trials.CHECKS[cp]:cp;this.baseHeight=pos.y;
    // Preload narrow tyres at spawn so their suspension rays start on the road.
    const sag=Math.min(.13,GRAVITY/this.tune.k);
    const clearance=Math.max(...this.plan.map(p=>(isWheel(p)?this.tune.rest+(p.type==='moto_wheel'?.09-.025-sag:0):.52)-p.y));
    this.q.setFromAxisAngle(Y,angle-this.seatYaw);
    if(bank){
      // A restart on the mountain section must follow the bank, even when
      // the seat has been turned relative to the chassis in the workshop.
      this.q.setFromAxisAngle(Y,angle).multiply(new Q().setFromAxisAngle(new V(0,0,-1),bank))
        .multiply(new Q().setFromAxisAngle(Y,-this.seatYaw));
      pos.addScaledVector(Y.clone().applyQuaternion(this.q).sub(Y),clearance+.025);
    }
    this.rb=this.world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true)
      .setTranslation(pos.x,pos.y+clearance+.025,pos.z).setRotation(this.q)
      .setCanSleep(false).setAngularDamping(.36).setLinearDamping(.018));
    this.nodes=this.plan.map((p,i)=>node(p,i,this));
    this.recalculate();
    // A buoyant design needs tyre contact to engage the bank's run-up pads.
    if(this.lift>this.mass*GRAVITY&&this.arena.map==='parkour'&&[...LOOPS,...WALLS].some(l=>l.s>this.s&&l.s-this.s<165))this.float=false;
    this.target.copy(Y).applyQuaternion(this.q);this.lastTarget.copy(this.target);
    this.wind=new V();this.powers={};this.shield=false;this.repel=new WeakMap();
    this.steer=0;this.energy=1;this.cooling=false;this.cooldown=0;this.springHeld=false;
    this.grounded=this.boost=this.drifting=false;this.air=0;this.jumpStart=null;
    this.padTime=0;this.lastPad=null;this.breakDelay=0;this.contacts=0;this.lean=0;this.leanAngle=this.weightShift=0;
    this.aoa=this.stall=this.liftRatio=this.aeroDrag=0;
    this.read();
  }
  recalculate(){
    this.rb.recomputeMassPropertiesFromColliders();
    Object.assign(this,measure(this.nodes.map(n=>n.p)));
    this.mass=this.rb.mass();this.center.copy(this.rb.localCom());
    this.inertia=new V().copy(this.rb.principalInertia());
    this.axes=new Q().copy(this.rb.principalInertiaLocalFrame());
    axles(this);
    this.byHandle=new Map();
    for(const n of this.nodes){
      n.front=n.base.clone().sub(this.center).dot(this.localFront)>.05;
      this.byHandle.set(n.col.handle,n);
      this.arena.types.set(n.col.handle,{kind:'car',owner:this});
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
  stabilize(pitch=0,throttle=0,boost=false){
    if(!this.gyros&&!this.moto)return;
    const {target,lastTarget,up,omega}=this;
    lastTarget.copy(target);
    if(this.moto){
      const bank=this.narrow?1:.36;
      this.leanAngle+=(this.steer*bank*.454*clamp((this.speed-2)/19,0,1)-this.leanAngle)*.062;
      const prevShift=this.weightShift;
      this.weightShift+=(pitch-this.weightShift)*(1-Math.exp(-STEP*7.5));
      // True Newtonian motorcycle pitch: NO pitch servo holding a fake angle.
      // Pitch is driven solely by gravity, suspension, rear-tire drive reaction
      // torque, real rear-brake pitch-down, and realistic human body weight shift.
      const fAxis=this.contacts?this.forward.clone().projectOnPlane(this.surface).normalize():this.forward.clone();
      const rAxis=this.contacts?fAxis.clone().cross(this.surface).normalize():this.right.clone();
      const pitchRate=omega.dot(rAxis);
      const load=this.weightShift;
      if(this.contacts){
        const tug=Math.max(0,pitch-prevShift)*clamp(this.rearDrive/10+this.speed/18,0,1);
        let pitchTorque=load*(load>0?.17:.24)*this.mass*GRAVITY;
        if(this.rearDrive>0){
          const gear=clamp(1.15-this.speed/44,.32,1.15);
          // Tyre forces already transfer load under neutral acceleration.
          // Only leaning back and the brief pull add leverage.
          const pull=clamp(.25+.13*this.speed,.25,3);
          pitchTorque+=this.rearDrive*this.mass*gear*(.64*Math.max(0,load)+pull*tug);
        }else if(this.rearDrive<0){
          pitchTorque+=this.rearDrive*this.mass*.68;
        }
        if(boost&&this.rearDrive>=0&&load>0){
          pitchTorque+=load*.28*this.mass*GRAVITY;
        }
        pitchTorque-=pitchRate*14*this.mass;
        this.rb.addTorque(rAxis.multiplyScalar(pitchTorque),true);
      }else if(this.air>.06&&!this.col){
        // Mid-air: subtle rear-wheel inertia (rev=nose up, brake=nose down) + rider tuck.
        const airTorque=(throttle*2.1+load*3.6-pitchRate*8)*this.mass;
        this.rb.addTorque(rAxis.multiplyScalar(airTorque),true);
      }
      // Stabilizer on a motorcycle controls ROLL (lateral balance & cornering lean) ONLY.
      const refUp=this.contacts?this.surface.clone():(this.air>.07&&(!this.col||this.speed<14)?Y.clone():up.clone());
      const desiredUp=refUp.applyAxisAngle(fAxis,this.contacts?this.leanAngle:0);
      const curProj=up.clone().projectOnPlane(fAxis);
      const desProj=desiredUp.clone().projectOnPlane(fAxis);
      if(curProj.lengthSq()>1e-5&&desProj.lengthSq()>1e-5){
        curProj.normalize();desProj.normalize();
        const rollErr=Math.atan2(curProj.clone().cross(desProj).dot(fAxis),curProj.dot(desProj));
        const rollRate=omega.dot(fAxis);
        const response=Math.min(2.2,Math.sqrt(this.gyros||.42));
        const {smoothstep}=THREE.MathUtils;
        const flying=this.col?smoothstep(this.air,.12,.28)*smoothstep(this.speed,9,14):0;
        const catchRoll=this.narrow?1:smoothstep(Math.abs(rollErr),.16,.36);
        const rescue=Math.max(catchRoll,this.col?0:smoothstep(this.air,.04,.18));
        const rollAccel=clamp((8+337*rescue)*response*rollErr-(3+28*rescue)*Math.sqrt(response)*rollRate,-185*response,185*response)*(1-flying);
        const frame=this.q.clone().multiply(this.axes);
        const rollVec=fAxis.clone().multiplyScalar(rollAccel).applyQuaternion(frame.clone().invert()).multiply(this.inertia).applyQuaternion(frame);
        this.rb.addTorque(rollVec,true);
      }
      target.copy(desiredUp);
      return;
    }
    if(this.contacts)target.lerp(this.surface,.38).normalize();
    else if(this.air>.07&&(!this.col||this.speed<14))target.lerp(Y,.085).normalize();
    const error=new V().crossVectors(up,target),length=error.length();
    if(length>1e-6)error.multiplyScalar(Math.atan2(length,up.dot(target))/length);
    else if(up.dot(target)<0)error.copy(this.forward).multiplyScalar(Math.PI);
    // Damping relative to the moving reference, so the motor never resists
    // forward pitch through the loop. Yaw is left to tires / air rudder.
    const derivative=new V().crossVectors(lastTarget,target).multiplyScalar(1/STEP)
      .sub(omega).projectOnPlane(target);
    const response=Math.min(2.2,Math.sqrt(this.gyros||.42));
    const {smoothstep}=THREE.MathUtils;
    const flying=this.col?smoothstep(this.air,.12,.28)*smoothstep(this.speed,9,14):0;
    const catchRoll=this.narrow?1:smoothstep(error.length(),.16,.36);
    const follow=this.contacts?smoothstep(1-lastTarget.dot(target),.000002,.000065):0;
    const rescue=Math.max(follow,catchRoll,this.col?0:smoothstep(this.air,.04,.18));
    const accel=error.multiplyScalar((8+337*rescue)*response)
      .addScaledVector(derivative,(3+28*rescue)*Math.sqrt(response)).multiplyScalar(1-flying);
    const frame=this.q.clone().multiply(this.axes);
    accel.clampLength(0,185*response).applyQuaternion(frame.clone().invert()).multiply(this.inertia).applyQuaternion(frame);
    this.rb.addTorque(accel,true);
  }
  // Directional tyre assistance on the painted banks. Only turns about the
  // contact normal. Never adds support, clamps height or changes velocity.
  guide(turn){
    if(!this.contacts||this.speed<19||this.arena.map!=='parkour')return;
    const {s}=this,l=LOOPS.find(t=>s>t.s-40&&s<t.end+68);
    if(!l&&!WALLS.some(t=>s>t.s-25&&s<t.end+68))return;
    const row=section(s),v=this.vel.dot(row.f);
    if(v<15)return;
    const x=this.pos.clone().sub(row.c).dot(row.r);
    const target=this.guideLane??0;
    const tangent=row.f
      .addScaledVector(row.r,clamp((target-x)/21,-.42,.42)+turn*.38)
      .projectOnPlane(this.surface).normalize();
    const yaw=this.forward.clone().cross(tangent).dot(this.surface);
    const rate=this.omega.dot(this.surface);
    const moment=clamp(110*yaw-13*rate,-28,28);
    const frame=this.q.clone().multiply(this.axes);
    const torque=this.surface.clone().applyQuaternion(frame.clone().invert()).multiply(this.inertia).applyQuaternion(frame);
    this.rb.addTorque(torque.multiplyScalar(moment),true);
  }
  step(input={},emit=empty){
    simulate(this.arena,[{car:this,input,emit}]);
  }
  prepare(input={},emit=empty){
    const {rb,arena,vel,up,forward,pos}=this;
    const {turn=0,throttle=0}=input;
    rb.resetForces(false);rb.resetTorques(false);
    this.cooldown=Math.max(0,this.cooldown-STEP);this.breakDelay-=STEP;this.padTime-=STEP;
    this.steer+=(turn-this.steer)*(1-Math.exp(-STEP*10));
    interact(this,emit);
    this.boost=!!(input.boost&&this.thrust&&!this.cooling&&this.energy>0);
    this.energy=this.powers.energy>arena.time?1:clamp(this.energy+STEP*(this.boost?-.196:.32*(input.recharge??1)),0,1);
    if(!this.energy)this.cooling=true;
    if(this.energy>.24||!input.boost)this.cooling=false;
    this.drifting=!!(input.drift&&this.grounded&&this.speed>4&&this.wheels);
    this.contacts=0;this.surface.setScalar(0);this.grip=1;
    if(arena.map==='coast'){
      const surface=sampleWorldHeight(pos.x,pos.z).surface;
      this.grip=surface==='sand' ? 0.56:surface==='grass' ? 0.76:1;
    }
    suspension(this,throttle);
    // Rival draft is a forward force at the centre of mass. No change to
    // tyre grip, suspension, air control or the player's thrust curve.
    if(input.draft>0&&this.contacts){
      const along=forward.clone().projectOnPlane(this.surface).normalize();
      rb.addForce(along.multiplyScalar(this.mass*input.draft),true);
    }
    this.guide(turn);
    aerodynamics(this,input);
    for(const n of this.nodes){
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
    if(this.lift&&this.float&&!this.contacts){
      const yawForce=-this.steer*(this.boost?7:3)-this.omega.dot(up)*2.4;
      rb.addTorque(up.clone().multiplyScalar(yawForce*this.mass),true);
    }
    this.stabilize(input.pitch,throttle,this.boost);
    if(!this.contacts&&this.air>.08&&!this.col&&!this.moto&&Number.isFinite(input.pitch)&&Math.abs(input.pitch)>.01){
      const pitchRate=this.omega.dot(this.right);
      const airPitch=THREE.MathUtils.clamp(input.pitch*10.5-pitchRate*2.4,-14,14);
      rb.addTorque(this.right.clone().multiplyScalar(airPitch*this.mass),true);
    }
    if(input.spring&&!this.springHeld&&this.springs&&!this.cooldown){
      for(const n of this.nodes)if(n.p.type==='spring'){
        const power=(this.contacts||this.grounded?16.4:5.2)*Math.min(45,this.mass)/Math.sqrt(this.springs);
        // Distribute a grounded bike's spring launch through the chassis.
        // The front socket alone would apply a large backflip impulse.
        if(this.moto&&this.narrow&&this.contacts&&up.y>.7)rb.applyImpulse(Y.clone().multiplyScalar(power),true);
        else rb.applyImpulseAtPoint(up.clone().multiplyScalar(power),n.world,true);
      }
      this.cooldown=1.8;emit('spring');
    }
    this.springHeld=!!input.spring;
    if(this.contacts&&arena.map==='parkour'){
      let current=null;
      for(const pad of pads){
        if(pad.c.distanceToSquared(pos)>650)continue;
        const delta=pos.clone().sub(pad.c);
        if(Math.abs(delta.dot(pad.f))>pad.length/2||Math.abs(delta.dot(pad.r))>pad.width/2||
          Math.abs(delta.dot(pad.u))>5||this.surface.dot(pad.u)<.6)continue;
        current=pad;
        if(this.lastPad===pad)break;
        const dir=pad.f.clone().projectOnPlane(this.surface).normalize();
        const speed=vel.dot(dir);
        if(speed>0){
          if(this.lift&&this.float&&[...LOOPS,...WALLS].some(l=>pad.s>=l.s-85&&pad.s<l.s)){
            this.float=false;emit('reef');
          }
          rb.applyImpulse(dir.multiplyScalar(Math.max(0,pad.speed-speed)*this.mass),true);
          this.padTime=.55;emit('pad',pad.s);
        }
        break;
      }
      this.lastPad=current;
    }
    this.oldSpeed=vel.dot(forward);
    (this.incoming??=new V()).copy(vel);
    this.support=false;this.stress=this.slam=0;this.hit=null;
  }
  finishStep(emit=empty){
    const {vel,forward,pos,oldSpeed}=this;
    this.read();
    this.s=this.arena.map==='parkour'?progress(pos,this.s):this.arena.map==='trials'?trials.progress(pos,this.s):-pos.z;
    this.lean+=.09*(clamp((vel.dot(forward)-oldSpeed)*.49,-.23,.23)-this.lean);
    if(this.hit&&!this.shield&&this.fragile&&this.breakDelay<=0&&(this.stress>1||this.slam>this.mass*24))this.breakPart(this.hit,emit);
    const landed=!!this.contacts||this.support;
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
  impact(e,emit=empty){
    const {arena,byHandle,incoming}=this;
    const a=e.collider1(),b=e.collider2(),n=byHandle.get(a)||byHandle.get(b);
    if(!n)return;
    const other=arena.types.get(n.col.handle===a?b:a);
    const impulse=e.totalForceMagnitude()*STEP;
    const kind=other?.kind??'ground';
    if(!other||kind==='bridge')this.support=true;
    if(this.shield)return;
    if(kind==='box'&&!other.hit){
      other.hit=true;emit('box',new V().copy(other.rb.translation()));
      const offset=new V().copy(other.rb.translation()).sub(this.pos).dot(this.right);
      const impulse=this.forward.clone().multiplyScalar(this.bumpers?6:2)
        .addScaledVector(Y,this.bumpers?5:2).addScaledVector(this.right,offset<0?-3:3);
      other.rb.applyImpulse(impulse,true);
      this.rb.applyImpulse(impulse.negate(),true);
    }
    if(impulse>1&&other)emit('impact',{kind,impulse,index:n.index});
    const protection=this.nodes.some(k=>k.p.type==='bumper'&&k.base.distanceToSquared(n.base)<=2.1);
    const dangerous=['arm','hammer','boulder','slider','shear','pin','wall','funnel','island'].includes(kind);
    // CCD can concentrate a full landing into a single substep. Require
    // severe closing speed as well as stress for road and deck impacts.
    if(!dangerous&&(kind==='box'||Math.abs(incoming.dot(e.maxForceDirection()))<26))return;
    if(!dangerous)this.slam+=impulse;
    const stress=impulse/(this.mass*(kind==='boulder'?8.5:dangerous?3.75:13.5)*(protection?1.85:1));
    if(stress>this.stress){this.stress=stress;this.hit=n;}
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
    this.arena.types.delete(n.col.handle);
    this.world.removeCollider(n.col,true);
    this.nodes.splice(this.nodes.indexOf(n),1);
    this.recalculate();this.read();this.breakDelay=.24;
    emit('break',{part:n.p.type,pos:p});
  }
  sync(car,dt){
    car.quaternion.copy(this.q);car.position.copy(this.origin);
    if(this.shield&&!car.userData.shell){
      const shell=car.userData.shell=new THREE.Mesh(new THREE.IcosahedronGeometry(1,2),
        new THREE.MeshStandardMaterial({color:0x32ffca,emissive:0x12b8cf,roughness:.14,metalness:.54,
          flatShading:true,transparent:true,opacity:.22,depthWrite:false}));
      const radius=Math.max(...this.nodes.map(n=>n.base.distanceTo(this.center)))+.91;
      shell.scale.setScalar(radius);shell.position.copy(this.center);
      for(const j of [-1,1]){
        const band=new THREE.Mesh(new THREE.TorusGeometry(1,.012,6,56),
          new THREE.MeshBasicMaterial({color:j===1?0xffce43:0x88ffff}));
        band.rotation.x=1.35+j*.31;shell.add(band);
      }
      car.add(shell);
    }
    if(car.userData.shell){
      car.userData.shell.visible=this.shield;
      car.userData.shell.rotation.y+=dt*2;
    }
    for(const n of this.nodes){
      const o=car.children[n.index],a=o.userData;
      o.position.copy(n.base);o.rotation.set(0,yaw(n.p),0);
      if(n.wheel){
        moveWheel(a,n.travel,n.loadRatio,n.steer,n.spin);
      }
      if(a.flaps){
        for(let i=0;i<2;i++)a.flaps[i].rotation.x=n.aero.deflection[i];
        if(a.rudder)a.rudder.rotation.y=-n.aero.rudder;
      }
      if(a.rider){a.rider.rotation.z=-this.steer*.215;a.rider.rotation.x=-this.lean+this.weightShift*.42;a.rider.position.z=this.weightShift*.18;}
      if(a.bag){
        a.bag.material.color.setHex(this.float?0xffffff:0x738a98);
        a.bag.scale.y=this.float?1.19:.62;
      }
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

// All drivers submit forces before a single world step. Read both sides of
// each contact while the event is valid, defer detachment until after draining.
export function simulate(arena,drivers){
  arena.beforeStep(drivers.map(d=>d.car));
  for(const {car,input,emit} of drivers){
    car.listener=emit;car.prepare(input,emit);
  }
  arena.world.step(arena.queue);
  arena.queue.drainContactForceEvents(e=>{
    const a=arena.types.get(e.collider1())?.owner,b=arena.types.get(e.collider2())?.owner;
    if(a)a.impact(e,a.listener);
    if(b&&a!==b)b.impact(e,b.listener);
  });
  for(const {car,emit} of drivers)car.finishStep(emit);
}
