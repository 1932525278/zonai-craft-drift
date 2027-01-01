import {Vector3 as V,MathUtils} from '../vendor/three.module.min.js';
import R from '../vendor/rapier.mjs';
import {GRAVITY,STEP} from './arena.js';
import {PARTS} from './parts.js';

const {clamp}=MathUtils;
// Each corner has its own spring (N/m), dampers (N s/m) and travel (m).
const RATED_LOAD=10*GRAVITY, MAX_LOAD=6800, MAX_ROLLING_POWER=1350;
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
    n.travel=n.moto?.53-car.tune.rest-.09:.5-car.tune.rest;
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

function sample(car,n,throttle){
  const {ray,world,rb,down,up,tune}=car;
  const {bump,rebound}=tune;
  const rest=tune.rest+(n.moto?.09:0),stroke=tune.stroke+(n.moto?.09:0),k=tune.k*(n.moto?.92:1),radius=n.moto?.53:.5;
  ray.origin.copy(n.world).addScaledVector(up,.21);ray.dir.copy(down);
  const groups=car.shield?0x0001fff8:0x0001fffd;
  let hit=world.castRayAndGetNormal(ray,rest+.21,true,R.QueryFilterFlags.EXCLUDE_SENSORS,groups,undefined,rb);
  n.contact=false;n.motor=n.brake=n.load=n.loadRatio=n.normalLoad=n.compression=0;
  n.steer=n.front?-car.steer*(n.moto?clamp(12/(car.speed+4),.25,.59):clamp(10/(car.speed+4),.205,.53)):0;
  // On the edge of a beam a wide tyre may still touch on one shoulder.
  // Use the actual contact point for load transfer and reaction torque.
  if(!hit&&!n.moto){
    n.side.copy(car.right).applyAxisAngle(up,n.steer);
    for(const offset of [-.34,.34]){
      ray.origin.copy(n.world).addScaledVector(up,.21).addScaledVector(n.side,offset);
      hit=world.castRayAndGetNormal(ray,rest+.21,true,R.QueryFilterFlags.EXCLUDE_SENSORS,groups,undefined,rb);
      if(hit)break;
    }
  }
  if(!hit||n.normal.copy(hit.normal).dot(up)<.28){
    n.travel=Math.max(radius-rest,n.travel-STEP*6);
    if(car.powered)n.spin-=throttle*STEP*8;
    return;
  }
  const dist=hit.timeOfImpact-.21;
  n.compression=clamp(rest-dist,0,stroke);
  n.travel=radius-rest+n.compression;
  n.point.copy(ray.origin).addScaledVector(down,hit.timeOfImpact);
  n.other=hit.collider.parent();n.hitHandle=hit.collider.handle;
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
  n.tangent.copy(car.forward).applyAxisAngle(car.up,n.steer).projectOnPlane(n.normal).normalize();
  const speed=n.roadSpeed=n.rel.dot(n.tangent);
  const max=throttle<0?14:38;
  const peak=throttle<0?285:n.moto?235:170;
  // Tiny velocities from suspension settling are not a braking request.
  const braking=speed*throttle<0&&Math.abs(speed)>.05;
  if(braking)n.brake=throttle*285;
  else if(car.powered&&n.load>0)n.motor=throttle*(peak*clamp(1-(speed/max)**2,0,1));
  return n.motor?PARTS[n.p.type].watts:0;
}

function apply(car,n,throttle,power){
  const {mass,grip,drifting,forward,rb}=car;
  const {normal,point,rel,tangent,side,force,other,load,roadSpeed:speed}=n;
  n.normalLoad=load;n.loadRatio=load/RATED_LOAD;
  side.crossVectors(tangent,normal);
  const slip=rel.dot(side);
  n.spin-=speed*STEP*2;
  n.motor*=power;
  const motor=n.motor+n.brake;
  const rolling=-speed*(.011*n.normalLoad);
  // Load sensitivity and combined slip: lateral capacity left after braking.
  const gripLoad=RATED_LOAD*Math.pow(n.loadRatio,.86);
  const driveLimit=gripLoad*((n.moto?1.85:1.5)-.36*Math.abs(car.steer));
  const corner=throttle>0&&speed>=0?1-.32*Math.abs(car.steer):1;
  // Tyre hysteresis saturates under sustained high-speed compression.
  // Limit dissipated power per tyre, including during high-g banking.
  const lossLimit=MAX_ROLLING_POWER/Math.max(1,Math.abs(speed));
  const longitudinal=clamp(motor*corner+clamp(rolling,-lossLimit,lossLimit),-driveLimit,driveLimit)*grip;
  const usage=gripLoad?longitudinal/((n.moto?1.85:1.5)*gripLoad*grip):0;
  const limit=(n.moto?2.26:1.87)*gripLoad*Math.sqrt(Math.max(0,1-usage*usage));
  const stiffness=(n.front?(n.moto?185:100):320)*Math.pow(n.loadRatio,.52);
  const lateral=clamp(-slip*stiffness,-limit,limit)*grip*(drifting?(n.front ? .9:.085):1);
  force.copy(normal).multiplyScalar(load).addScaledVector(tangent,longitudinal)
    .addScaledVector(side,lateral);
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
