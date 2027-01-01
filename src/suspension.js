import {Vector3 as V,MathUtils} from '../vendor/three.module.min.js';
import R from '../vendor/rapier.mjs';
import {GRAVITY,STEP} from './arena.js';
import {PARTS} from './parts.js';
import {sampleSurface} from './highland.js';
import {sampleWorldHeight} from './coast.js';

const {clamp}=MathUtils;
// Each entry is [grip, rolling multiplier, additional drive load, viscosity
// or hydrodynamic coefficient]. Road and sand retain the coastal compounds.
const compounds=['small_wheel','wheel','monster_wheel','moto_wheel'];
const soil={
  dirt:  [[.88,1.08],[.98,1],[1.02,1],[.96,1.02]],
  gravel:[[.74,1.22],[.95,1.04],[1.02,1.02],[.92,1.06]],
  rock:  [[.78,1.12],[.96,1.04],[1.08,1.02],[.98,1.04]],
  grass: [[.76,1.24],[.90,1.08],[.98,1.04],[.88,1.10]],
  mud:   [[.36,2.80,.35,1.36],[.74,1.45,.16,.36],[.92,1.15,.08,.13],[.62,1.65,.20,.51]],
  water: [[.48,1,.22,.065],[.78,1,.12,.032],[.90,1,.06,.008],[.70,1,.15,.04]]
};
soil.bridge=soil.dirt;
const priority={gravel:1,rock:2,mud:3,water:4};
function contactMaterial(car,n){
  const {x,z}=n.point;
  if(car.arena.map==='coast'){
    n.surface=sampleWorldHeight(x,z).surface;
    n.grip=n.surface==='sand'?.56:n.surface==='grass'?.76:1;
    return;
  }
  if(car.arena.map!=='highland')return;
  const {surface,waterDepth,mudDepth}=sampleSurface(x,z,car.s,n.point.y);
  n.surface=surface;n.waterDepth=waterDepth;n.mudDepth=mudDepth;
  const [grip,rolling,extra=0,drag=0]=soil[surface][n.compound];
  n.grip=grip;n.rollingMult=rolling;n.driveCost=1+extra;
  if((priority[surface]||0)>(priority[car.terrainHint]||0))car.terrainHint=surface;
  if(mudDepth){
    n.mudIntensity=clamp(mudDepth/.28,0,1);
    n.viscosity=drag*n.mudIntensity;
    car.mudIntensity=Math.max(car.mudIntensity,n.mudIntensity);
  }
  if(waterDepth){
    // Clearance at this axle follows live spring deflection, chassis floor
    // height (including raised sockets) and roll. Tyres displace water
    // even when there is no bow wave touching the underside.
    const margin=Math.max(0,n.world.y-n.point.y+(car.floorY-n.base.y)*car.up.y-.08);
    n.submerge=clamp(waterDepth-margin,0,1);
    n.waterIntensity=clamp(waterDepth/.58,0,1);
    n.hydro=drag*(.38*n.waterIntensity+3.2*n.submerge);
    car.waterIntensity=Math.max(car.waterIntensity,n.waterIntensity);
  }
}
// Each corner has its own spring (N/m), dampers (N s/m) and travel (m).
const MAX_LOAD=6800, MAX_ROLLING_POWER=1350;
export const SUSPENSION={
  soft:     {name:'越野软悬',rest:1.15,stroke:.69,k:820, bump:85, rebound:138,bar:105},
  balanced: {name:'均衡运动',rest:1.04,stroke:.58,k:1280,bump:118,rebound:185,bar:295},
  stiff:    {name:'硬核竞速',rest:.89, stroke:.43,k:2280,bump:168,rebound:240,bar:760}
};

export function axles(car){
  const rows=new Map();
  car.tires=car.nodes.filter(n=>n.wheel);
  car.moto=car.tires.some(n=>n.moto);
  car.pairs=[];
  for(const n of car.tires){
    n.lateral=Math.round(n.base.dot(car.localRight));
    const row=Math.round(n.base.dot(car.localFront))+'/'+n.base.y;
    if(!rows.has(row))rows.set(row,[]);
    rows.get(row).push(n);
    if(n.rel)continue;
    n.rel=new V();n.tangent=new V();n.side=new V();n.force=new V();
    n.normalLoad=n.loadRatio=n.compression=0;
    const spec=n.wheelSpec=PARTS[n.p.type];
    n.compound=compounds.indexOf(n.p.type);
    setTravel(n,car.tune);
    n.ratedLoad=spec.ratedKg*GRAVITY;
    n.travel=spec.radius-n.rest;
    n.offset=spec.radius>=.58?.42*spec.radius:0;
    n.arcRise=spec.radius-Math.sqrt(spec.radius**2-n.offset**2);
  }
  const xs=car.tires.map(n=>n.lateral);
  car.narrow=car.wheels<=2||Math.max(...xs)-Math.min(...xs)<1;
  for(const row of rows.values()){
    row.sort((a,b)=>a.lateral-b.lateral);
    for(let i=0,j=row.length-1;i<j;i++,j--){
      if(row[i].lateral!==row[j].lateral)car.pairs.push([row[i],row[j]]);
    }
  }
}

function setTravel(n,tune){
  n.tune=tune;
  n.rest=tune.rest+n.wheelSpec.restOff;
  n.stroke=tune.stroke+n.wheelSpec.strokeOff;
  n.k=tune.k*n.wheelSpec.kMult;
}

// The rays sample a circular envelope. Keep the actual world contact for
// torque and moving surfaces, but measure spring travel at the wheel centre.
const probeNormal=new V(),average=new V();
function footprint(car,n,side,groups,portal=null){
  const {ray,world,rb,down,up}=car;
  const offsets=n.offset&&!portal?3:1;
  let best=null,distance=Infinity;
  for(let i=0;i<offsets;i++){
    const rise=portal?n.wheelSpec.radius-portal.drop-portal.radius:i?n.arcRise:0;
    ray.origin.copy(n.world).addScaledVector(up,.21);
    if(side)ray.origin.addScaledVector(portal?car.right:n.side,side);
    if(i)ray.origin.addScaledVector(n.tangent,i===1?n.offset:-n.offset);
    const hit=world.castRayAndGetNormal(ray,n.rest+.21-rise,true,R.QueryFilterFlags.EXCLUDE_SENSORS,groups,undefined,rb);
    if(!hit||probeNormal.copy(hit.normal).dot(up)<.28)continue;
    const d=hit.timeOfImpact-.21+rise;
    if(d<distance){
      if(best&&distance-d<.12)average.multiplyScalar(.35).add(probeNormal);
      else average.copy(probeNormal);
      best=hit;distance=d;
      n.point.copy(ray.origin).addScaledVector(down,hit.timeOfImpact);
    }else if(d-distance<.12)average.addScaledVector(probeNormal,.35);
  }
  if(!best)return false;
  n.normal.copy(average);
  if(offsets>1)n.normal.normalize();
  n.compression=clamp(n.rest-distance,0,n.stroke);
  n.other=best.collider.parent();n.hitHandle=best.collider.handle;
  return true;
}

function sample(car,n,throttle){
  const {ray,rb,down,up,tune}=car;
  if(n.tune!==tune)setTravel(n,tune);
  const {bump,rebound}=tune;
  const {rest,stroke,k,wheelSpec:{radius,width}}=n;
  ray.dir.copy(down);
  const groups=car.shield?0x0001fff8:0x0001fffd;
  n.contact=false;n.motor=n.brake=n.load=n.loadRatio=n.normalLoad=n.compression=0;
  n.grip=n.rollingMult=n.driveCost=1;n.surface='';
  n.viscosity=n.hydro=n.mudIntensity=n.waterIntensity=n.mudDepth=n.waterDepth=n.submerge=n.dragForce=0;
  n.steer=n.front?-car.steer*(n.moto?clamp(12/(car.speed+4),.25,.59):clamp(10/(car.speed+4),.205,.53)):0;
  n.tangent.copy(car.forward).applyAxisAngle(up,n.steer);
  let hit=footprint(car,n,0,groups);
  // On the edge of a beam a wide tyre may still touch on one shoulder.
  // Use the actual contact point for load transfer and reaction torque.
  if(!hit&&!n.moto){
    n.side.copy(car.right).applyAxisAngle(up,n.steer);
    hit=footprint(car,n,-width*.48,groups)||footprint(car,n,width*.48,groups);
    // A wide portal axle can straddle a beam. Its inboard drive drum is
    // smaller and only bears weight after the outside tread loses support.
    const {portal}=n.wheelSpec;
    if(!hit&&portal&&Math.abs(n.lateral)>=2)
      hit=footprint(car,n,-Math.sign(n.lateral)*portal.inset,groups,portal);
  }
  if(!hit){
    n.travel=Math.max(radius-rest,n.travel-STEP*6);
    if(car.powered)n.spin-=throttle*STEP*4/radius;
    return;
  }
  n.travel=radius-rest+n.compression;
  contactMaterial(car,n);
  if(car.frostTime>0)n.grip*=PARTS.frost.grip;
  n.rel.copy(rb.velocityAtPoint(n.point));
  if(n.other)n.rel.sub(n.other.velocityAtPoint(n.point));
  const rate=-n.rel.dot(n.normal),r=n.compression/stroke;
  const stop=Math.max(0,(r-.8)*5);
  const spring=k*n.compression*(1+.67*r*r)+2850*stop*stop;
  // Rebound damping cannot pull the tire into the road.
  // High shaft velocities open the secondary compression circuit. Restrict
  // the rapid extension of the bump stop to dissipate energy on touchdown.
  const damping=rate>0?bump+8*Math.max(0,rate-4):rebound+stop*620;
  n.load=clamp(spring+rate*damping,0,MAX_LOAD);
  n.contact=true;car.contacts++;car.surface.add(n.normal);
}

// Use the contact patch velocity relative to the road (including moving
// platforms) for both the brake/drive decision and the electrical load.
function demand(car,n,throttle){
  n.tangent.projectOnPlane(n.normal).normalize();
  const speed=n.roadSpeed=n.rel.dot(n.tangent);
  const {brake,peak,maxSpeed,watts,curve}=n.wheelSpec;
  const max=throttle<0?14:maxSpeed;
  // Tiny velocities from suspension settling are not a braking request.
  const braking=speed*throttle<0&&Math.abs(speed)>.05;
  if(braking)n.brake=throttle*brake;
  else if(car.powered&&n.load>0){
    const ratio=Math.abs(speed)/max;
    n.motor=throttle*peak*clamp(1-ratio**curve,0,1);
  }
  return n.motor?watts*n.driveCost:0;
}

function apply(car,n,throttle,power){
  const {mass,drifting,forward,rb}=car,{grip}=n;
  const {normal,point,rel,tangent,side,force,other,load,roadSpeed:speed}=n;
  const {radius,gripMult,referenceGrip,rolling:loss,traction,sideGrip,frontStiffness,ratedKg}=n.wheelSpec;
  n.normalLoad=load;n.loadRatio=load/n.ratedLoad;
  side.crossVectors(tangent,normal);
  const slip=rel.dot(side);
  n.spin-=speed/(2*radius)*STEP;
  n.motor*=power;
  const motor=n.motor+n.brake;
  const rolling=-speed*(loss*n.normalLoad)*n.rollingMult;
  // Load sensitivity and combined slip: lateral capacity left after braking.
  // The original narrow tyre's measured compound (1.22) is the reference
  // for its longitudinal and lateral curves. Preserve its wheelie balance.
  const gripLoad=n.ratedLoad*Math.pow(n.loadRatio,.86)*(gripMult/referenceGrip);
  const driveLimit=gripLoad*(traction-.36*Math.abs(car.steer));
  const corner=throttle>0&&speed>=0?1-.32*Math.abs(car.steer):1;
  // Tyre hysteresis saturates under sustained high-speed compression.
  // Limit dissipated power per tyre, including during high-g banking.
  const lossLimit=MAX_ROLLING_POWER/Math.max(1,Math.abs(speed));
  const rollingForce=clamp(rolling,-lossLimit,lossLimit);
  // Soft ground dissipates rolling energy even when grip is low.
  const longitudinal=car.arena.map==='highland'?
    clamp(motor*corner*grip+rollingForce,-driveLimit*grip,driveLimit*grip):
    clamp(motor*corner+rollingForce,-driveLimit,driveLimit)*grip;
  const usage=gripLoad?longitudinal/(traction*gripLoad*grip):0;
  const limit=sideGrip*gripLoad*Math.sqrt(Math.max(0,1-usage*usage));
  const stiffness=(n.front?frontStiffness:320)*Math.pow(n.loadRatio,.52)*Math.max(1,ratedKg/10);
  const lateral=clamp(-slip*stiffness,-limit,limit)*grip*(drifting?(n.front ? .9:.085):1);
  force.copy(normal).multiplyScalar(load).addScaledVector(tangent,longitudinal)
    .addScaledVector(side,lateral);
  if(n.viscosity||n.hydro){
    // Apply the full tangential resistance at the patch. No yaw assist:
    // moment is the lever arm to the COM crossed with the actual drag.
    const v=Math.hypot(speed,slip),share=mass/car.wheels;
    const drag=share*(n.viscosity+n.hydro*v);
    force.addScaledVector(tangent,-speed*drag).addScaledVector(side,-slip*drag);
    n.dragForce=v*drag;
    force.y+=share*GRAVITY*(.026*n.waterIntensity+.18*n.submerge);
  }
  rb.addForceAtPoint(force,point,true);
  if(!n.front)car.rearDrive+=longitudinal/mass;
  if(car.powered&&car.moto&&car.narrow&&car.gyros){
    // A single contact line has no anti-roll bar. Feed the measured contact
    // moment to the balance motor so tyre scrub cannot overpower the lean
    // servo. Leave yaw, weight transfer and net traction unmodified.
    const torque=n.rel.copy(point).sub(car.pos).cross(force).dot(forward);
    car.rollTorque+=torque;
  }
  if(other?.isDynamic()){
    if(car.arena.types.get(n.hitHandle)?.kind==='bridge')other.addForceAtPoint(force.negate(),point,true);
    else other.applyImpulseAtPoint(force.multiplyScalar(-STEP),point,true);
  }
}

export function sampleSuspension(car,throttle){
  car.rollTorque=0;car.rearDrive=0;
  car.terrainHint='';car.mudIntensity=car.waterIntensity=0;
  for(const n of car.tires)sample(car,n,throttle);
  // Both ends of a bar use this step's measurements. No fictitious net lift.
  for(const [a,b] of car.pairs){
    if(!a.contact||!b.contact)continue;
    const transfer=clamp((a.compression-b.compression)*car.tune.bar,Math.max(-a.load,b.load-MAX_LOAD),Math.min(b.load,MAX_LOAD-a.load));
    a.load+=transfer;b.load-=transfer;
  }
  if(car.contacts)car.surface.normalize();
  let watts=0;
  for(const n of car.tires)if(n.contact)watts+=demand(car,n,throttle);
  return watts*car.weightFactor*(1+.45*clamp(car.forward.y,0,.8));
}

export function suspension(car,throttle,power){
  for(const n of car.tires)if(n.contact)apply(car,n,throttle,power);
  if(car.rollTorque)car.rb.addTorque(car.forward.clone().multiplyScalar(-car.rollTorque),true);
}
