import {Vector3 as V,MathUtils} from '../vendor/three.module.min.js';
import R from '../vendor/rapier.mjs';
import {GRAVITY,STEP} from './arena.js';

const {clamp}=MathUtils;
// Rates are per kg of sprung mass. A change in part count does not use up the
// available stroke, but the actual distribution of that mass still matters.
export const SUSPENSION={
  soft:     {name:'越野软悬',rest:1.15,stroke:.69,k:94, bump:9, rebound:15,bar:12},
  balanced: {name:'均衡运动',rest:1.04,stroke:.58,k:145,bump:12,rebound:19,bar:34},
  stiff:    {name:'硬核竞速',rest:.89, stroke:.43,k:260,bump:17,rebound:24,bar:88}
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
  const rest=tune.rest+(n.moto?.09:0),stroke=tune.stroke+(n.moto?.09:0),k=tune.k*(n.moto?.91:1),radius=n.moto?.53:.5;
  ray.origin.copy(n.world).addScaledVector(up,.21);ray.dir.copy(down);
  const hit=world.castRayAndGetNormal(ray,rest+.21,true,R.QueryFilterFlags.EXCLUDE_SENSORS,
    car.shield?0x0001fff8:0x0001fffd,undefined,rb);
  n.contact=false;n.load=n.loadRatio=n.normalLoad=n.compression=0;
  n.steer=n.front?-car.steer*(n.moto?clamp(12/(car.speed+4),.25,.59):clamp(10/(car.speed+4),.205,.53)):0;
  if(!hit||n.normal.copy(hit.normal).dot(up)<.28){
    n.travel=Math.max(radius-rest,n.travel-STEP*6);
    n.spin-=throttle*STEP*8;return;
  }
  const dist=hit.timeOfImpact-.21;
  n.compression=clamp(rest-dist,0,stroke);
  n.travel=radius-rest+n.compression;
  n.point.copy(n.world).addScaledVector(down,dist);
  n.other=hit.collider.parent();n.hitHandle=hit.collider.handle;
  n.rel.copy(rb.velocityAtPoint(n.point));
  if(n.other)n.rel.sub(n.other.velocityAtPoint(n.point));
  const rate=-n.rel.dot(n.normal),r=n.compression/stroke;
  const stop=Math.max(0,(r-.8)*5);
  const spring=k*n.compression*(1+.67*r*r)+325*stop*stop;
  // Rebound damping cannot pull the tire into the road.
  // High shaft velocities open the secondary compression circuit. Restrict
  // the rapid extension of the bump stop to dissipate energy on touchdown.
  const damping=rate>0?bump+.86*Math.max(0,rate-4):rebound+stop*70;
  n.load=clamp(spring+rate*damping,0,690);
  n.contact=true;car.contacts++;car.surface.add(n.normal);
}

function apply(car,n,throttle){
  const {mass,wheels,grip,drifting,forward,up,rb}=car;
  const {normal,point,rel,tangent,side,force,other,load}=n;
  const sprung=mass/wheels;
  n.normalLoad=load*sprung;n.loadRatio=load/GRAVITY;
  tangent.copy(forward).applyAxisAngle(up,n.steer).projectOnPlane(normal).normalize();
  side.crossVectors(tangent,normal);
  const speed=rel.dot(tangent),slip=rel.dot(side);
  n.spin-=speed*STEP*2;
  const drive=clamp(8.5*wheels/mass,.3,1.16);
  const max=throttle<0?14:38;
  let motor=throttle*(speed*throttle<0?28:(n.moto?24:17*drive)*clamp(1-(speed/max)**2,0,1));
  if(!throttle&&!car.boost)motor=-speed*.11;
  // Load sensitivity and combined slip: lateral capacity left after braking.
  const gripLoad=GRAVITY*Math.pow(n.loadRatio,.86);
  const driveLimit=gripLoad*((n.moto?1.85:1.5)-.36*Math.abs(car.steer));
  const corner=throttle>0&&speed>=0?1-.32*Math.abs(car.steer):1;
  const demand=motor*corner*(speed*throttle<0?1:clamp(.45+.55*n.loadRatio,.45,1.65));
  const longitudinal=clamp(demand,-driveLimit,driveLimit)*grip;
  const usage=gripLoad?longitudinal/((n.moto?1.85:1.5)*gripLoad*grip):0;
  const limit=(n.moto?2.26:1.87)*gripLoad*Math.sqrt(Math.max(0,1-usage*usage));
  const lateral=clamp(-slip*(n.front?(n.moto?15:10):32),-limit,limit)*grip*(drifting?(n.front ? .9:.085):1);
  force.copy(normal).multiplyScalar(load).addScaledVector(tangent,longitudinal)
    .addScaledVector(side,lateral).multiplyScalar(sprung);
  rb.addForceAtPoint(force,point,true);
  if(!n.front)car.rearDrive+=longitudinal*(sprung/mass);
  if(car.moto&&car.narrow&&car.gyros){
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

export function suspension(car,throttle){
  car.rollTorque=0;car.rearDrive=0;
  for(const n of car.tires)sample(car,n,throttle);
  // Both ends of a bar use this step's measurements. No fictitious net lift.
  for(const [a,b] of car.pairs){
    if(!a.contact||!b.contact)continue;
    const transfer=clamp((a.compression-b.compression)*car.tune.bar,-a.load,b.load);
    a.load+=transfer;b.load-=transfer;
  }
  for(const n of car.tires)if(n.contact)apply(car,n,throttle);
  if(car.rollTorque)car.rb.addTorque(car.forward.clone().multiplyScalar(-car.rollTorque),true);
  if(car.contacts)car.surface.normalize();
}
