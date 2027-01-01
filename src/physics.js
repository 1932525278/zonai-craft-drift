import * as THREE from '../vendor/three.module.min.js';
import RAPIER from '../vendor/rapier.mjs';
import {CAR,DEBRIS,interact} from './interactions.js';
import * as highland from './highland.js';
import * as trials from './trials.js';
import { PARTS,isWheel,moveWheel,exhaust,yaw,Y,thrustOf,restoreFinish,syncFinish } from './parts.js';
import { Arena,GRAVITY,STEP } from './arena.js';
import { SUSPENSION,axles,sampleSuspension,suspension } from './suspension.js';
import { aeroBalance,aeroNode,aerodynamics } from './aero.js';
import {weaponStats,linkMounts,prepareWeapons,sustain,resolveWeapons,syncMount} from './weapons.js';
import { pads,LOOPS,WALLS,section,progress,CHECKS } from './track.js';
import { sampleWorldHeight } from './coast.js';
export {GRAVITY,STEP};
const V=THREE.Vector3, Q=THREE.Quaternion, R=RAPIER, clamp=THREE.MathUtils.clamp;
const socket=p=>new V(p.x,p.y+(p.type==='balloon' ? 0.475:0),p.z);
const location=p=>new V(p.x,p.y,p.z);
const empty=()=>{};
const IDLE_TICKS=Math.round(.55/STEP),RESTART_LEVEL=.25,RESTART_SECONDS=2;
const hazards=new Set(['hammer','boulder','arm','sweep','shear','pin']);
const motion=new WeakMap();
function velocityAt(state,point){
  return new V().subVectors(point,state.pos).cross(state.omega).negate().add(state.incoming);
}

// Blueprint preview uses exactly the centres and masses supplied to Rapier.
export function measure(plan){
  let mass=0,wheels=0,lift=0,thrust=0,bumpers=0,gyros=0,springs=0,batteries=0,totalHp=0;
  let wheelW=0,balloons=0,ratedCapacity=0,wheelSpeed=0,maxRadius=0;
  const center=new V(),net=new V(),moment=new V(),axle=new V();
  const forward=new V(0,0,-1).applyAxisAngle(Y,yaw(plan.find(p=>p.type==='seat')));
  const right=forward.clone().cross(Y);
  let front=-Infinity,rear=Infinity;
  const tires=[];
  for(const p of plan){
    const spec=PARTS[p.type];
    totalHp+=spec.hp;
    mass+=spec.mass;center.addScaledVector(socket(p),spec.mass);
    if(isWheel(p)){
      const v=location(p),z=v.dot(forward);
      wheels++;wheelW+=spec.watts;axle.add(v);tires.push(v.dot(right));
      ratedCapacity+=spec.ratedKg;wheelSpeed+=spec.maxSpeed;
      maxRadius=Math.max(maxRadius,spec.radius);
      front=Math.max(front,z);rear=Math.min(rear,z);
    }
    if(p.type==='battery')batteries++;
    if(p.type==='bumper')bumpers++;
    if(p.type==='stabilizer')gyros++;
    if(p.type==='spring')springs++;
    if(p.type==='balloon'){lift+=spec.lift;balloons++;}
    if(p.type==='thruster'){thrust+=thrustOf(p);net.addScaledVector(exhaust(p),-thrustOf(p));}
  }
  center.divideScalar(mass||1);
  for(const p of plan)if(p.type==='thruster')
    moment.addScaledVector(location(p).sub(center).cross(exhaust(p)),-thrustOf(p));
  axle.divideScalar(wheels||1);
  const wheelbase=Math.max(0,front-rear);
  const frontWeightRatio=wheelbase>.01?clamp((center.dot(forward)-rear)/wheelbase,0,1):.5;
  // Static load estimate for the workshop only. Share on the outermost
  // axles is referenced to the driver's heading, even for rotated seats.
  const loadRatio=mass*(1+Math.abs(2*frontWeightRatio-1))/(ratedCapacity||1);
  const loadRating=!wheels?'无悬架':loadRatio<.8?'轻盈':loadRatio<1.4?'均衡':loadRatio<2?'偏重':'过载触底';
  const weightAdvice=frontWeightRatio>.60?'车头偏重 · 前悬下压':frontWeightRatio<.40?'车尾偏重 · 易翘头':'';
  const maxEnergy=PARTS.seat.capacity+batteries*PARTS.battery.capacity;
  const rechargeRate=PARTS.seat.recharge+batteries*PARTS.battery.recharge;
  // Level-road estimates include every driven tyre, gyro and inflated bag.
  // These same rates are recalculated when a part breaks off.
  const weightFactor=clamp(.65+.35*(mass/30),.75,2.8),aux=.8+.2*weightFactor;
  const gyroW=gyros*PARTS.stabilizer.watts*aux,balloonW=balloons*PARTS.balloon.watts*aux;
  const jetW=thrust*PARTS.thruster.wattsPerN*(.75+.25*weightFactor);
  const springCost=PARTS.spring.cost*Math.sqrt(springs);
  const cruiseW=wheelW*weightFactor+gyroW+balloonW,fullW=cruiseW+jetW;
  const cruiseSeconds=cruiseW?maxEnergy/cruiseW:Infinity,boostSeconds=fullW?maxEnergy/fullW:Infinity;
  const highPower=cruiseSeconds<14||boostSeconds<2.5;
  const offset=center.clone().sub(axle),high=offset.y>.53||Math.max(...tires)-Math.min(...tires)<1;
  const balance=!wheels?'无轮 · 靠喷射移动':!gyros&&high?'易侧翻 · 建议装不倒翁':
    Math.abs(offset.dot(right))>.35?'重心偏'+(offset.dot(right)>0?'右':'左'):weightAdvice||
    (gyros?'陀螺平衡已启用':'重心平衡');
  return {...aeroBalance(plan,center),...weaponStats(plan,maxEnergy),mass,center,wheels,lift,thrust,bumpers,gyros,springs,balance,net,moment,
    wheelbase,frontWeightRatio,weightAdvice,loadRating,maxRadius,wheelSpeed:wheelSpeed/(wheels||1),totalHp,batteries,maxEnergy,rechargeRate,weightFactor,
    gyroW,balloonW,jetW,springCost,cruiseW,fullW,cruiseSeconds,boostSeconds,highPower};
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
  const maxHp=PARTS[p.type].hp;
  return {p,index,col,base,aero:aeroNode(p),wheel:isWheel(p),moto:p.type==='moto_wheel',nozzle:p.type==='thruster'?exhaust(p):null,
    maxHp,hp:maxHp,damage:0,hitTimer:0,hitFlash:0,
    world:new V(),normal:new V(),point:new V(),contact:false,spin:0,travel:0,steer:0};
}
export class Vehicle{
  get energy(){return this.maxEnergy?clamp(this.charge/this.maxEnergy,0,1):0;}
  set energy(ratio){this.charge=clamp(ratio,0,1)*this.maxEnergy;}
  get powered(){return !this.depleted&&this.charge>0;}
  get recoverySeconds(){return this.depleted?RESTART_SECONDS*(1-this.energy/RESTART_LEVEL):0;}
  get inflated(){return this.float&&this.powered;}
  get infinite(){return this.powers.energy>this.arena.time+1e-8;}
  get canAffordSpring(){return this.infinite||this.powered&&this.charge>=this.springCost;}
  recharge(fraction){
    if(!(fraction>0))return;
    this.charge=Math.min(this.maxEnergy,this.charge+fraction*this.maxEnergy);
    if(this.depleted)this.powerW=0;
    this.depleted=false;
  }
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
    this.driverMaxHp=PARTS.seat.driverHp;
    this.reset(cp);
  }
  dispose(){
    if(this.arena.projectiles?.length)this.arena.projectiles=this.arena.projectiles.filter(s=>s.owner!==this);
    if(this.rb){
      for(const n of this.nodes)this.arena.types.delete(n.col.handle);
      this.world.removeRigidBody(this.rb);
    }
    for(const d of this.debris)this.world.removeRigidBody(d.rb);
    this.debris.length=0;this.rb=null;
  }
  reset(cp=0){
    const {pos,angle,bank}=this.arena.start(cp);
    this.dispose();this.cp=cp;this.baseHeight=pos.y;
    const {map}=this.arena;
    this.s=map==='highland'?highland.CHECKS[cp]:map==='parkour'?CHECKS[cp]:map==='trials'?trials.CHECKS[cp]:cp;
    // Preload only the lowest axle(s). Respect the solid chassis envelope
    // even with raised sockets, mixed tyre sizes or a wheel-less build.
    const load=this.plan.reduce((kg,p)=>kg+PARTS[p.type].mass,0)*GRAVITY/(this.plan.filter(isWheel).length||1);
    const clearance=Math.max(...this.plan.map(p=>{
      const spec=PARTS[p.type];
      if(!spec.wheel)return .545-p.y;
      const sag=Math.min(.13,load/(this.tune.k*spec.kMult));
      return this.tune.rest+spec.restOff-sag-p.y;
    }));
    this.q.setFromAxisAngle(Y,angle-this.seatYaw);
    if(bank){
      // A restart on the mountain section must follow the bank, even when
      // the seat has been turned relative to the chassis in the workshop.
      this.q.setFromAxisAngle(Y,angle).multiply(new Q().setFromAxisAngle(new V(0,0,-1),bank))
        .multiply(new Q().setFromAxisAngle(Y,-this.seatYaw));
      pos.addScaledVector(Y.clone().applyQuaternion(this.q).sub(Y),clearance);
    }
    this.rb=this.world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true)
      .setTranslation(pos.x,pos.y+clearance,pos.z).setRotation(this.q)
      .setCanSleep(false).setAngularDamping(.36).setLinearDamping(.018));
    this.nodes=this.plan.map((p,i)=>node(p,i,this));
    this.driverHp=this.driverMaxHp;this.driverDead=false;this.driverHitFlash=0;
    this.driverKiller=null;this.lastCombatHit=-Infinity;
    this.lock=null;this.firing=false;this.weaponW=this.nextAmmo=this.nextLock=this.nextShield=this.frostTime=0;
    this.initialHp=this.nodes.reduce((sum,n)=>sum+(n.p.type==='seat'?0:n.maxHp),0);
    this.hits=new Map();
    this.recalculate();
    for(const n of this.tires){
      n.compression=clamp(n.rest-clearance-n.base.y,0,n.stroke);
      n.travel=n.wheelSpec.radius-n.rest+n.compression;
    }
    // A buoyant design needs tyre contact to engage the bank's run-up pads.
    if(this.lift>this.mass*GRAVITY&&this.arena.map==='parkour'&&[...LOOPS,...WALLS].some(l=>l.s>this.s&&l.s-this.s<165))this.float=false;
    this.target.copy(Y).applyQuaternion(this.q);this.lastTarget.copy(this.target);
    this.wind=new V();this.powers={};this.shield=false;this.repel=new WeakMap();
    this.steer=0;this.energy=1;this.depleted=false;this.powerW=this.idleTicks=0;
    this.cooldown=0;this.springHeld=false;
    this.grounded=this.boost=this.drifting=false;this.air=0;this.jumpStart=null;
    this.padTime=0;this.lastPad=null;this.contacts=0;this.lean=0;this.leanAngle=this.weightShift=0;
    this.terrainHint='';this.waterIntensity=this.mudIntensity=0;
    this.nextWarning=0;
    this.aoa=this.stall=this.liftRatio=this.aeroLift=this.aeroDrag=0;
    this.read();
  }
  recalculate(){
    // Cells discharge in parallel. A detached module carries its own charge.
    const remaining=this.energy;
    this.rb.recomputeMassPropertiesFromColliders();
    Object.assign(this,measure(this.nodes.map(n=>n.p)));
    this.energy=remaining;
    this.mass=this.rb.mass();this.center.copy(this.rb.localCom());
    this.inertia=new V().copy(this.rb.principalInertia());
    this.axes=new Q().copy(this.rb.principalInertiaLocalFrame());
    this.floorY=Math.min(...this.nodes.filter(n=>!n.wheel).map(n=>socket(n.p).y-PARTS[n.p.type].size[1]/2));
    axles(this);
    linkMounts(this);
    this.contacts=this.tires.filter(n=>n.contact).length;
    if(!this.thrust)this.boost=false;
    this.byHandle=new Map();
    for(const n of this.nodes){
      n.front=n.base.clone().sub(this.center).dot(this.localFront)>.05;
      this.byHandle.set(n.col.handle,n);
      this.arena.types.set(n.col.handle,{kind:'car',owner:this});
    }
    this.updateHealth();
  }
  updateHealth(){
    let hp=0,worst=null;
    for(const n of this.nodes){
      if(n.p.type==='seat')continue;
      hp+=n.hp;
      if(n.damage>(worst?.damage??0))worst=n;
    }
    this.integrity=this.initialHp?clamp(hp/this.initialHp,0,1):1;
    this.worstPart=worst?{index:worst.index,name:PARTS[worst.p.type].name,
      percent:Math.ceil(100*worst.hp/worst.maxHp)}:null;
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
    if(!this.powered||!this.gyros&&!this.moto)return;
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
        // Rolling resistance can give positive rearDrive while the suspension settles.
        // Blend in the powered pull over the first 0.1 g of forward traction.
        const drive=throttle>0?THREE.MathUtils.smoothstep(this.rearDrive,0,.1*GRAVITY):0;
        // Use the seat mass as a rider proxy. At rest the shift can consume
        // at most 5% of the gravity moment about the rear axle.
        const reach=.46;
        const parked=Math.min(reach*PARTS.seat.mass/this.mass,.05*this.wheelbase*this.frontWeightRatio);
        const backShift=THREE.MathUtils.lerp(parked,reach+(boost?.28:0),drive);
        // Moving over the bars restores front contact on steep grades.
        const shift=load>0?backShift*load:.62*Math.tanh(4*load);
        let pitchTorque=shift*this.mass*GRAVITY;
        if(drive>0){
          // Low gear supplies reaction torque. The initial tug transfers
          // wheel momentum only while the rider is shifting backwards.
          const tug=Math.max(0,pitch-prevShift)*clamp(this.rearDrive/10+this.speed/18,0,1);
          const gear=clamp(1-(this.speed/14)**2,.16,1);
          const pull=.4+2*clamp(this.speed-4,0,12);
          pitchTorque+=this.rearDrive*this.mass*(gear*4.32*Math.max(0,load)+pull*tug);
        }else if(this.rearDrive<0){
          pitchTorque+=this.rearDrive*this.mass*(throttle<0?.95:.68);
        }
        pitchTorque-=pitchRate*14*this.mass;
        this.rb.addTorque(rAxis.multiplyScalar(pitchTorque),true);
      }else if(this.air>.06&&!this.col){
        // Mid-air: subtle rear-wheel inertia (rev=nose up, brake=nose down) + rider tuck.
        const airTorque=(throttle*1.8+load*3.6-pitchRate*8)*this.mass;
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
    const catchRoll=this.narrow?1:smoothstep(error.length(),.24,.4);
    const follow=this.contacts?smoothstep(1-lastTarget.dot(target),.000002,.000065):0;
    const rescue=Math.max(follow,catchRoll,this.col?0:smoothstep(this.air,.04,.18));
    const stiffness=this.contacts&&!this.narrow?.15:8;
    const accel=error.multiplyScalar((stiffness+337*rescue)*response)
      .addScaledVector(derivative,(3+28*rescue)*Math.sqrt(response)).multiplyScalar(1-flying);
    // In powered flight with a stabilizer installed, transition smoothly into
    // a capped Flight Stability Augmentation System (wing-leveler, bank limiter,
    // and anti-backflip pitch damping) without overriding genuine aero stalls
    // or heavy asymmetric wing damage.
    if(flying>0&&this.gyros>0&&this.wings>0){
      const pitchCmd=Number.isFinite(pitch)?pitch:(throttle<0?1:0);
      const sas=new V();
      if(Math.abs(this.forward.y)<.94){
        const levelUp=Y.clone().addScaledVector(this.forward,-this.forward.y).normalize();
        const bank=Math.atan2(levelUp.clone().cross(up).dot(this.forward),levelUp.dot(up));
        const targetBank=this.steer*.62;
        const rollRate=omega.dot(this.forward);
        const rollAccel=clamp((18*(targetBank-bank)-5.8*rollRate)*response,-14*response,14*response);
        sas.addScaledVector(this.forward,rollAccel);
      }
      const pitchAngle=Math.asin(clamp(this.forward.y,-1,1));
      const pitchRate=omega.dot(this.right);
      const activePitch=Math.abs(pitchCmd)>.05;
      // Scale idle climb target down smoothly when airspeed drops near stall,
      // and yield pitch hold during stall so the nose dips to recover speed.
      const airAuthority=smoothstep(this.speed,18,30);
      const desiredPitch=activePitch?(pitchCmd>0?pitchCmd*.56:pitchCmd*.66):(boost?.12*airAuthority:-.04+.06*airAuthority);
      const pastLimit=activePitch&&Math.sign(pitchCmd)*(pitchAngle-desiredPitch)>0;
      const pStiff=(activePitch?(pastLimit?11:0):8.2)*(1-.88*this.stall);
      const pDamp=(activePitch&&!pastLimit?1.5:4.8)*(1-.25*this.stall);
      const stallDrop=this.stall>0?-5.2*this.stall*smoothstep(pitchAngle,-.1,.28):0;
      const pitchAccel=clamp((pStiff*(desiredPitch-pitchAngle)-pDamp*pitchRate+stallDrop)*response,-13*response,13*response);
      const yawAccel=clamp(-2.6*omega.dot(up)*response,-6*response,6*response);
      sas.addScaledVector(this.right,pitchAccel).addScaledVector(up,yawAccel);
      accel.addScaledVector(sas,flying);
    }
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
  cutPower(emit){
    this.charge=0;this.boost=false;this.idleTicks=0;
    if(!this.depleted){this.depleted=true;emit('depleted');}
  }
  // Reserve the spring impulse first. Continuous loads then share whatever
  // fraction of this tick the pack can deliver. Brakes are mechanical.
  supply(throttle,wheelW){
    if(this.depleted){
      this.powerW=this.maxEnergy*RESTART_LEVEL/RESTART_SECONDS;
      return 0;
    }
    this.idleTicks=throttle||this.boost||this.firing?0:this.idleTicks+1;
    if(this.infinite){this.powerW=0;return 1;}
    // Unequal axle loads can leave a parked chassis pitched a few degrees
    // on a level road. Do not bill ordinary static suspension sag as tilt.
    const level=this.contacts>=2&&this.surface.y>.9998;
    const working=throttle||this.boost||this.speed>.1||this.omega.lengthSq()>.0025||this.up.y<(level?.995:.9998);
    const load=wheelW+(this.boost?this.jetW:0)+(working?this.gyroW:0)+(this.inflated?this.balloonW:0)+this.weaponW;
    const net=(this.idleTicks>IDLE_TICKS?this.rechargeRate:0)-load;
    this.powerW=clamp(net,-this.charge/STEP,(this.maxEnergy-this.charge)/STEP);
    return net<0?this.powerW/net:1;
  }
  settlePower(emit){
    this.charge=clamp(this.charge+this.powerW*STEP,0,this.maxEnergy);
    if(this.depleted){
      const target=this.maxEnergy*RESTART_LEVEL;
      if(this.charge>=target-1e-8){
        this.charge=target;this.depleted=false;emit('restored');
      }
    }else if(this.charge<1e-8)this.cutPower(emit);
  }
  prepare(input={},emit=empty){
    const {rb,arena,vel,up,forward,pos}=this;
    const {turn=0}=input,throttle=Math.abs(input.throttle)>.05?input.throttle:0;
    rb.resetForces(false);rb.resetTorques(false);
    this.driverHitFlash=Math.max(0,this.driverHitFlash-STEP*3.5);
    this.cooldown=Math.max(0,this.cooldown-STEP);this.padTime-=STEP;
    this.steer+=(turn-this.steer)*(1-Math.exp(-STEP*10));
    if(this.lift&&typeof input.float==='boolean')this.float=input.float;
    interact(this,emit);
    if(this.infinite)this.recharge(1);
    else if(this.charge<=0)this.cutPower(emit);
    const trigger=input.spring&&!this.springHeld&&this.springs;
    const launch=trigger&&this.canAffordSpring&&!this.cooldown;
    if(trigger&&!this.canAffordSpring)emit('low_energy');
    if(launch&&!this.infinite){
      this.charge-=this.springCost;
      this.idleTicks=0;
    }
    this.springHeld=!!input.spring;
    if(this.frostTime>0)this.frostTime=this.frostTime<=STEP+1e-8?0:this.frostTime-STEP;
    if(this.guns.length||this.heads.length)prepareWeapons(this,input.fire,emit);
    this.boost=!!(input.boost&&this.thrust&&this.powered);
    this.drifting=!!(input.drift&&this.grounded&&this.speed>4&&this.wheels);
    this.contacts=0;this.surface.setScalar(0);this.grip=1;
    if(arena.map==='coast'){
      const surface=sampleWorldHeight(pos.x,pos.z).surface;
      this.grip=surface==='sand' ? 0.56:surface==='grass' ? 0.76:1;
    }
    const wheelW=sampleSuspension(this,throttle);
    const power=this.supply(throttle,wheelW);
    if(this.firing)sustain(this,power);
    suspension(this,throttle,power);
    // Rival draft is a forward force at the centre of mass. No change to
    // tyre grip, suspension, air control or the player's thrust curve.
    if(input.draft>0&&this.contacts&&this.powered){
      const along=forward.clone().projectOnPlane(this.surface).normalize();
      rb.addForce(along.multiplyScalar(this.mass*input.draft),true);
    }
    this.guide(turn);
    aerodynamics(this,input);
    for(const n of this.nodes){
      if(n.hitTimer>0)n.hitTimer=Math.max(0,n.hitTimer-STEP);
      if(n.hitFlash>0)n.hitFlash=Math.max(0,n.hitFlash-STEP*6);
      if(n.nozzle&&this.boost){
        const axis=n.nozzle.clone().applyQuaternion(this.q);
        const tip=n.world.clone().addScaledVector(axis,n.p.pitch===2 ? 0.38:.49);
        rb.addForceAtPoint(axis.multiplyScalar(-thrustOf(n.p)*power),tip,true);
      }
      if(n.p.type==='balloon'&&this.inflated){
        const top=n.world.clone().addScaledVector(up,1.15),v=rb.velocityAtPoint(top);
        const lift=PARTS.balloon.lift*clamp((this.baseHeight+29-pos.y)/7,0,1);
        rb.addForceAtPoint(new V(-v.x*.43,lift-v.y*5.25,-v.z*.43).multiplyScalar(power),top,true);
      }
    }
    if(this.lift&&this.inflated&&!this.contacts){
      const yawForce=-this.steer*(this.boost?7:3)-this.omega.dot(up)*2.4;
      rb.addTorque(up.clone().multiplyScalar(yawForce*this.mass),true);
    }
    this.stabilize(input.pitch,throttle,this.boost);
    if(!this.contacts&&this.air>.08&&!this.col&&!this.moto&&Number.isFinite(input.pitch)&&Math.abs(input.pitch)>.01){
      const pitchRate=this.omega.dot(this.right);
      const airPitch=THREE.MathUtils.clamp(input.pitch*10.5-pitchRate*2.4,-14,14);
      rb.addTorque(this.right.clone().multiplyScalar(airPitch*this.mass),true);
    }
    if(launch){
      for(const n of this.nodes)if(n.p.type==='spring'){
        const power=(this.contacts||this.grounded?16.4:5.2)*Math.min(45,this.mass)/Math.sqrt(this.springs);
        // Distribute a grounded bike's spring launch through the chassis.
        // The front socket alone would apply a large backflip impulse.
        if(this.moto&&this.narrow&&this.contacts&&up.y>.7)rb.applyImpulse(Y.clone().multiplyScalar(power),true);
        else rb.applyImpulseAtPoint(up.clone().multiplyScalar(power),n.world,true);
      }
      this.cooldown=1.8;emit('spring');
    }
    this.settlePower(emit);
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
          this.padTime=.55;this.recharge(.15);emit('pad',pad.s);
        }
        break;
      }
      this.lastPad=current;
    }
    this.oldSpeed=vel.dot(forward);
    (this.incoming??=new V()).copy(vel);
    this.support=false;
  }
  finishStep(emit=empty){
    const {vel,forward,pos,oldSpeed}=this;
    this.read();
    const {map}=this.arena;
    this.s=map==='highland'?highland.progress(pos,this.s):map==='parkour'?progress(pos,this.s):
      map==='trials'?trials.progress(pos,this.s):-pos.z;
    this.lean+=.09*(clamp((vel.dot(forward)-oldSpeed)*.49,-.23,.23)-this.lean);
    if(this.hits.size){
      for(const [n,amount] of this.hits){
        if(n.p.type==='seat'){
          n.hitTimer=.35;
          this.hurtDriver(amount,n,null,emit);
          continue;
        }
        n.hp=Math.max(0,n.hp-amount);
        n.damage=1-n.hp/n.maxHp;n.hitFlash=1;n.hitTimer=.14;
        if(n.hp>0)emit('damage',{part:n.p.type,index:n.index,hp:n.hp,maxHp:n.maxHp,pos:n.world.clone()});
      }
      for(const n of this.hits.keys())if(!n.hp)this.breakPart(n,emit);
      this.hits.clear();this.updateHealth();
    }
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
    const handle=n.col.handle===a?b:a,other=arena.types.get(handle);
    const impulse=e.totalForceMagnitude()*STEP;
    const normal=new V().copy(e.maxForceDirection()).normalize();
    const collider=this.world.getCollider(handle);
    // Mesh roads include vertical, banked and inverted sections. An unlabelled
    // rigid barrier hit face-on is a wall, even when it has no Arena record.
    const road=collider?.shapeType()===R.ShapeType.TriMesh||Math.abs(normal.y)>.65;
    const kind=other?.kind??(road?'ground':'wall');
    const landing=kind==='ground'||kind==='bridge';
    if(landing)this.support=true;
    if(this.shield)return;
    const rb=other?.rb??collider?.parent();
    const pos=n.world.clone();
    if(collider)this.world.contactPair(n.col,collider,m=>{
      if(m.numSolverContacts())pos.copy(m.solverContactPoint(0));
    });
    let vClose=Math.abs(incoming.dot(normal));
    if(rb&&!rb.isFixed()){
      const state=other?.owner??(rb.isDynamic()?motion.get(rb):null);
      const velocity=state?velocityAt(state,pos):rb.velocityAtPoint(pos);
      vClose=Math.abs(velocityAt(this,pos).sub(velocity).dot(normal));
    }
    if(kind==='box'&&!other.hit){
      other.hit=true;emit('box',new V().copy(other.rb.translation()));
      const offset=new V().copy(other.rb.translation()).sub(this.pos).dot(this.right);
      const impulse=this.forward.clone().multiplyScalar(this.bumpers?6:2)
        .addScaledVector(Y,this.bumpers?5:2).addScaledVector(this.right,offset<0?-3:3);
      other.rb.applyImpulse(impulse,true);
      this.rb.applyImpulse(impulse.negate(),true);
    }
    if(impulse>1&&(!landing||vClose>8))emit('impact',{kind,impulse,index:n.index,pos,vClose});
    if(!this.fragile||n.hitTimer>0||kind==='box')return;
    const heavy=hazards.has(kind),cockpit=n.p.type==='seat';
    // Only a forceful contact on the cockpit itself can injure its occupant.
    // Allow extra travel for ordinary upright landings and reject glancing taps.
    if(cockpit&&impulse<this.mass*1.5)return;
    const threshold=cockpit?(landing?(this.up.y<0?18:26):heavy?12:17):landing?16:heavy?5.5:9.5;
    if(vClose<=threshold)return;
    const massFactor=clamp(Math.sqrt(this.mass/36),.72,1.95);
    const hazardMult=landing?1:heavy?1.5:kind==='car'?1.1:2.08;
    const rawDmg=Math.pow(vClose-threshold,1.48)*hazardMult*massFactor*1.15;
    // Multiple manifolds and CCD substeps from one blow count once per part.
    const record=(part,amount)=>{
      if(!part.hitTimer&&amount>(this.hits.get(part)??0))this.hits.set(part,amount);
    };
    this.armour(n,rawDmg,record);
  }
  armour(n,rawDmg,record){
    if(n.p.type==='seat'){
      // Each kind of cover counts once. A destroyed guard no longer protects
      // the driver, and the seat never shares the driver's health pool.
      const guard=this.nodes.some(k=>k.p.type==='bumper'&&k.base.distanceToSquared(n.base)<=2.25);
      const frame=this.nodes.some(k=>k.p.type==='frame'&&k.base.distanceToSquared(n.base)===1);
      record(n,rawDmg*(guard?.46:1)*(frame?.68:1));
    }else if(n.p.type==='bumper')record(n,rawDmg*.52);
    else{
      const guard=this.nodes.find(k=>k.p.type==='bumper'&&k.base.distanceToSquared(n.base)<=2.25);
      record(n,rawDmg*(guard?.58:1));
      if(guard)record(guard,rawDmg*.30);
    }
  }
  hurtDriver(amount,seat,killer,emit){
    if(!this.fragile||this.driverDead||amount<=0)return;
    this.driverHp=Math.max(0,this.driverHp-amount);
    this.driverHitFlash=1;
    if(!this.driverHp)this.knockOut(killer,seat.world,emit);
  }
  knockOut(killer,pos,emit){
    if(this.driverDead)return;
    this.driverHp=0;this.driverDead=true;this.driverKiller=killer;
    this.firing=this.boost=false;this.lock=null;
    emit('driver_ko',{killer,pos:pos.clone()});
  }
  applyWeaponDamage(n,dmg,impulseVec,impulsePos,kind,emit=this.listener??empty,killer=null){
    if(!this.nodes.includes(n))return;
    const now=this.arena.time;
    this.lastCombatHit=now;
    if(this.powers.shield>now){
      if(now>=(this.nextShield??0)){
        emit('shield_hit',(impulsePos??n.world).clone());this.nextShield=now+.16;
      }
      return;
    }
    if(impulseVec){
      this.rb.applyImpulseAtPoint(impulseVec,impulsePos??n.world,true);
      this.read();
    }
    if(kind==='frost'){
      if(!this.frostTime)emit('frozen',n.world.clone());
      this.frostTime=PARTS.frost.freeze;
    }
    if(!this.fragile||!(dmg>0))return;
    const broken=[];
    this.armour(n,dmg,(part,amount)=>{
      if(part.p.type==='seat'){
        this.hurtDriver(amount,part,killer,emit);
        return;
      }
      part.hp=Math.max(0,part.hp-amount);
      part.damage=1-part.hp/part.maxHp;
      if(!part.hp)broken.push(part);
      else if(now>=(part.nextReport??0)){
        part.hitFlash=1;part.nextReport=now+.32;
        emit('damage',{part:part.p.type,index:part.index,hp:part.hp,maxHp:part.maxHp,pos:part.world.clone()});
      }
    });
    for(const part of broken)this.breakPart(part,emit);
    this.updateHealth();
  }
  breakPart(n,emit=empty){
    if(!this.fragile||n.hp>0||n.p.type==='seat'||!this.nodes.includes(n))return;
    const p=new V().copy(n.col.translation()),q=n.col.rotation();
    const v=new V().copy(this.rb.velocityAtPoint(p)).addScaledVector(p.clone().sub(this.pos).normalize(),5).addScaledVector(Y,3.5);
    const rb=this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setRotation(q)
      .setLinvel(...v.toArray()).setAngvel(this.omega.clone().add(new V(3,6,-5))).setCcdEnabled(true));
    this.world.createCollider(cuboid(n.p).setRestitution(.35).setCollisionGroups(DEBRIS),rb);
    this.debris.push({rb,n});
    this.arena.types.delete(n.col.handle);
    this.world.removeCollider(n.col,true);
    this.nodes.splice(this.nodes.indexOf(n),1);
    this.recalculate();this.read();
    const info={part:n.p.type,index:n.index,pos:p,maxEnergy:this.maxEnergy};
    emit('break',info);
    if(n.p.type==='battery')emit('battery_break',info);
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
      restoreFinish(o);
      o.position.copy(n.base);o.rotation.set(0,yaw(n.p),0);
      if(a.turret)syncMount(this,n,o);
      if(n.wheel){
        moveWheel(a,n.travel,n.loadRatio,n.steer,n.spin);
      }
      if(a.flaps){
        for(let i=0;i<2;i++)a.flaps[i].rotation.x=n.aero.deflection[i];
        if(a.rudder)a.rudder.rotation.y=-n.aero.rudder;
      }
      if(a.rider){a.rider.rotation.z=-this.steer*.215;a.rider.rotation.x=-this.lean+this.weightShift*.42;a.rider.position.z=this.weightShift*.18;}
      if(a.bag){
        a.bag.material.color.setHex(this.inflated?0xffffff:0x738a98);
        a.bag.scale.y=this.inflated?1.19:.62;
      }
      if(a.rotor&&this.powered)a.rotor.rotation.y+=dt*(7+this.speed*.18);
      if(a.piston){
        const t=1.8-this.cooldown,k=clamp(Math.min(t/.045,(1.2-t)/1.155),0,1);
        a.piston.scale.y=1+1.07*k;a.coil.material.emissive.setRGB(0,k*.6,k*.32);
      }
      if(a.fan){
        a.fan.rotation.z+=dt*(this.boost?38:4);a.flame.visible=this.boost;a.flame.scale.y=.83+Math.random()*.34;
      }
      syncFinish(o,n.damage,n.hitFlash,this.energy,this.frostTime);
    }
    const inv=this.q.clone().invert();
    for(const {n,rb} of this.debris){
      const o=car.children[n.index];
      restoreFinish(o);syncFinish(o,1,0,0);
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
  // A depleted driver cannot submit another input, even if the final hit
  // arrived between ticks. Race owns the checkpoint timers.
  if(drivers.some(d=>d.car.driverHp<=0))drivers=drivers.filter(({car,emit})=>{
    if(car.driverHp>0)return true;
    car.knockOut(null,car.pos,emit??empty);
    car.rb.setEnabled(false);return false;
  });
  arena.beforeStep(drivers.map(d=>d.car));
  for(const {car,emit} of drivers)car.listener=emit??empty;
  for(const {car,input,emit} of drivers)car.prepare(input,emit);
  // Rapier reports contact forces after solving. Snapshot moving hazards
  // before restitution reverses their closing velocity.
  for(const {rb,active} of arena.objects??[]){
    if(!active||!rb.isDynamic())continue;
    let state=motion.get(rb);
    if(!state)motion.set(rb,state={pos:new V(),incoming:new V(),omega:new V()});
    state.pos.copy(rb.worldCom());state.incoming.copy(rb.linvel());state.omega.copy(rb.angvel());
  }
  arena.world.step(arena.queue);
  arena.queue.drainContactForceEvents(e=>{
    const a=arena.types.get(e.collider1())?.owner,b=arena.types.get(e.collider2())?.owner;
    if(a)a.impact(e,a.listener);
    if(b&&a!==b)b.impact(e,b.listener);
  });
  for(const {car,emit} of drivers)car.finishStep(emit);
  resolveWeapons(arena,drivers);
}
