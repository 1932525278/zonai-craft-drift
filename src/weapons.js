import {Vector3 as V,Quaternion as Q,MathUtils} from '../vendor/three.module.min.js';
import R from '../vendor/rapier.mjs';
import {PARTS,Y,aimQuaternion,aimForward} from './parts.js';
import {GRAVITY,STEP} from './arena.js';
import {smash} from './interactions.js';

const {clamp}=MathUtils,front=new V(0,0,-1),right=new V(1,0,0);
const active=c=>!c.far&&!c.driverDead&&c.rb?.isEnabled();
const spec=n=>PARTS[n.p.type];
const baseRotation=(c,n)=>c.q.clone().multiply(aimQuaternion(n.p));
const swivel=n=>new Q().setFromAxisAngle(Y,n.aimYaw).multiply(new Q().setFromAxisAngle(right,n.aimPitch));

export function weaponStats(plan,capacity){
  let fireWatts=0,pulseCost=0,average=0,weapons=0;
  const angles=new Set();
  for(const p of plan){
    const s=PARTS[p.type];
    if(!s.weapon&&!s.fcs)continue;
    if(s.fcs)angles.add(s.angle);
    if(s.weapon)weapons++;
    fireWatts+=s.watts||0;
    if(s.cost){pulseCost+=s.cost;average+=s.cost/s.cooldown;}
  }
  return {weapons,angles:[...angles],fireWatts,pulseCost,fireSeconds:capacity/(fireWatts+average)};
}

// Rebuild after assembly or detachment. Never use the HUD's vehicle-wide
// best lock to steer a gun. Equally aligned sensors can share coverage.
export function linkMounts(car){
  car.heads=car.nodes.filter(n=>spec(n).fcs);
  car.guns=car.nodes.filter(n=>spec(n).weapon);
  for(const n of [...car.heads,...car.guns]){
    n.aimYaw??=0;n.aimPitch??=0;n.reload??=0;n.kick??=0;
  }
  for(const h of car.heads)h.axis=aimForward(h.p);
  for(const n of car.guns){
    const axis=aimForward(n.p);
    const adjacent=car.heads.filter(h=>h.base.distanceToSquared(n.base)===1);
    n.mount=adjacent.find(h=>h.base.y<n.base.y)??
      adjacent.sort((a,b)=>axis.dot(b.axis)-axis.dot(a.axis))[0];
    const best=car.heads.reduce((score,h)=>Math.max(score,axis.dot(h.axis)),-Infinity);
    n.controllers=n.mount?[n.mount]:car.heads.filter(h=>axis.dot(h.axis)>=best-1e-8);
    if(!n.controllers.includes(n.lock?.head))n.lock=null;
    if(!n.controllers.length)n.aimYaw=n.aimPitch=0;
  }
  if(!car.heads.includes(car.lock?.head))car.lock=null;
  if(!car.guns.length&&!car.heads.length){car.firing=false;car.weaponW=0;}
}

// Ignore free debris, sensors and the firing chassis. Protected cars still
// intercept rays, even though their collision mask excludes other cars.
function cast(c,p,dir,length){
  return c.world.castRay(new R.Ray(p,dir),length,true,R.QueryFilterFlags.EXCLUDE_SENSORS,0xfffffffd,undefined,c.rb);
}
function visible(c,p,point,car,node,prop){
  const dir=point.clone().sub(p),distance=dir.length();
  const hit=cast(c,p,dir.normalize(),distance);
  if(!hit)return true;
  return car?car.byHandle.get(hit.collider.handle)===node:c.arena.types.get(hit.collider.handle)===prop;
}
export function inCone(origin,fwd,point,s){
  const delta=point.clone().sub(origin),d=delta.length();
  return d>2.2&&d<=s.range+1e-6&&delta.dot(fwd)/d>=Math.cos(s.halfRad)-1e-8;
}
// Exactly one circular cone in the head's rest frame, including bank and
// pitch. A gimbal following a target must never drag its search volume along.
export function acquire(c,head,cars=c.arena.drivers,limit=Infinity,vehiclesOnly=false){
  const s=spec(head),origin=head.world,fwd=front.clone().applyQuaternion(baseRotation(c,head));
  const candidates=[];
  function offer(point,car,node,prop){
    if(!inCone(origin,fwd,point,s))return;
    const distance=origin.distanceTo(point);
    if(distance<limit)candidates.push({head,point,car,node,prop,distance,angle:s.angle});
  }
  for(const car of cars??[]){
    if(car===c||!active(car)||car.pos.distanceToSquared(origin)>(s.range+10)**2)continue;
    for(const n of car.nodes){
      // A closer plate beside the cockpit is the sensor's first contact.
      // From the open side (or after it breaks) track the driver directly.
      if(n.p.type==='seat'&&car.nodes.some(k=>
        (k.p.type==='frame'||k.p.type==='bumper')&&k.base.distanceToSquared(n.base)===1&&
        k.world.distanceToSquared(origin)<n.world.distanceToSquared(origin)))continue;
      offer(n.world,car,n,null);
    }
  }
  const first=()=>candidates.sort((a,b)=>a.distance-b.distance)
    .find(k=>visible(c,origin,k.point,k.car,k.node,k.prop));
  const target=first();
  if(target||vehiclesOnly)return target??null;
  candidates.length=0;
  for(const o of c.arena.extras??[])if(o.kind==='brick'&&!o.until&&o.col.isEnabled())
    offer(new V().copy(o.col.translation()),null,null,o);
  for(const o of c.arena.crates??[])if(!o.hit&&o.rb.isEnabled())
    offer(new V().copy(o.rb.translation()),null,null,o);
  return first()??null;
}

function slew(n,local,rate,limit){
  // Shortest arc in 3D keeps diagonal motion within the same speed budget.
  const current=front.clone().applyQuaternion(swivel(n));
  const angle=current.angleTo(local);
  if(angle>rate*STEP){
    const step=new Q().setFromUnitVectors(current,local);
    local.copy(current).applyQuaternion(new Q().slerp(step,rate*STEP/angle));
  }
  n.aimPitch=clamp(Math.asin(clamp(local.y,-1,1)),-limit,limit);
  n.aimYaw=clamp(Math.atan2(-local.x,-local.z),-limit,limit);
  return Math.max(0,angle-rate*STEP);
}
function mountPoint(c,n){
  const h=n.mount;
  if(!h)return n.world.clone();
  const base=baseRotation(c,h),turn=base.clone().multiply(swivel(h)).multiply(base.invert());
  return n.world.clone().sub(h.world).applyQuaternion(turn).add(h.world);
}
function better(a,b){
  if(!a)return b;
  if(!b)return a;
  if(!!a.car!==!!b.car)return a.car?a:b;
  return a.distance<=b.distance?a:b;
}
function aim(c,n){
  const s=spec(n),base=baseRotation(c,n),from=mountPoint(c,n);
  const lock=n.lock=n.controllers.reduce((key,h)=>better(key,h.lock),null);
  const dir=front.clone();
  if(lock){
    dir.copy(lock.point).sub(from);
    if(s.speed){
      // Start with distance / speed, then refine the travel time for a
      // moving target. Shell drop uses the same semi-implicit gravity step.
      const direct=dir.clone();
      for(let i=0;i<3;i++){
        const t=Math.max(0,dir.length()-s.muzzle)/s.speed;
        dir.copy(direct);
        if(lock.car)dir.addScaledVector(lock.car.vel,t);
        if(n.p.type==='cannon')dir.y+=GRAVITY*t*(t+STEP)/2;
      }
    }
    dir.normalize().applyQuaternion(base.clone().invert());
  }
  const head=lock?.head??n.controllers[0];
  const error=head?slew(n,dir,spec(head).turnRate,Math.PI):0;
  if(!head)n.aimYaw=n.aimPitch=0;
  const q=base.multiply(swivel(n));
  n.direction=front.clone().applyQuaternion(q);
  n.tip=from.addScaledVector(n.direction,s.muzzle);
  if(n.p.type==='missile'){
    n.port=n.side??-.235;
    n.tip.addScaledVector(right.clone().applyQuaternion(q),n.port);
  }
  return error;
}

// Reserve discrete discharges before the drivetrain and continuous emitters
// share this tick's remaining energy. No passive charging while firing.
export function prepareWeapons(c,fire,emit){
  const old=c.lock,orders=fire instanceof Map?fire:null;
  c.firing=!!(fire&&c.powered&&(c.guns.length||c.heads.length));
  c.lock=null;c.weaponW=0;
  for(const h of c.heads){
    const s=spec(h);
    h.lock=!c.firing?null:orders?orders.get(h)??null:acquire(c,h);
    if(c.firing&&(!orders||h.lock))c.weaponW+=s.watts;
    c.lock=better(c.lock,h.lock);
    const dir=h.lock?h.lock.point.clone().sub(h.world).normalize()
      .applyQuaternion(baseRotation(c,h).invert()):front.clone();
    slew(h,dir,s.turnRate,s.halfRad);
  }
  const now=c.arena.time;
  if(c.lock&&(old?.car!==c.lock.car||old?.prop!==c.lock.prop)&&now>=c.nextLock){
    emit('lock');c.nextLock=now+.42;
  }
  for(const n of c.guns){
    n.reload=Math.max(0,n.reload-STEP);n.kick=Math.max(0,n.kick-STEP*5);
    n.stream=null;n.firing=false;
    if(!c.firing&&!n.aimYaw&&!n.aimPitch){n.lock=null;continue;}
    const error=aim(c,n),s=spec(n),kind=n.p.type;
    if(!c.firing||orders&&!orders.has(n))continue;
    c.weaponW+=s.watts||0;
    // After losing a lock, park before resuming straight fire. This also
    // prevents a stray discharge during a turn back from a side target.
    if(error>1e-6){
      if(!n.lock)continue;
      // A mismatched mount may start a half-turn away from the sensor.
      // Keep rounds in the chamber until its bore enters the assigned cone.
      const h=n.lock.head,axis=h.axis.clone().applyQuaternion(c.q);
      if(n.direction.dot(axis)<Math.cos(spec(h).halfRad)-1e-8)continue;
    }
    if(!s.cost){n.firing=true;continue;}
    if(n.reload>1e-8)continue;
    // Avoid spending the whole first cannon round on the gimbal's sweep.
    // Unguided fixed fire and homing missiles launch immediately.
    if(kind==='cannon'&&n.lock&&error*n.lock.distance>.32)continue;
    if(!c.infinite&&c.charge<s.cost){
      if(now>=c.nextAmmo){emit('low_energy',{part:kind,cost:s.cost});c.nextAmmo=now+1.2;}
      continue;
    }
    if(!c.infinite)c.charge-=s.cost;
    n.reload=s.cooldown;n.kick=1;n.firing=true;
    c.rb.applyImpulseAtPoint(n.direction.clone().multiplyScalar(-s.recoil),n.tip,true);
    (c.arena.projectiles??=[]).push({owner:c,kind,p:n.tip.clone(),v:n.direction.clone().multiplyScalar(s.speed),
      remaining:s.range,lock:n.lock});
    if(kind==='missile')n.side=-(n.side??-.235);
    emit(kind,n.tip);
    emit('muzzle',{kind,pos:n.tip,dir:n.direction});
  }
}

export function sustain(c,power){
  for(const n of c.guns){
    const s=spec(n);
    if(!n.firing||!s.dps)continue;
    if(!power){n.firing=false;continue;}
    if(s.recoil)c.rb.addForceAtPoint(n.direction.clone().multiplyScalar(-s.recoil*power),n.tip,true);
    n.stream={kind:n.p.type,p:n.tip,dir:n.direction,range:s.range,damage:s.dps*power*STEP};
  }
}

function damage(owner,car,n,amount,point,kind){
  const before=car.debris.length;
  car.applyWeaponDamage(n,amount,null,point,kind,car.listener,owner);
  for(let i=before;i<car.debris.length;i++){
    const part=car.debris[i].n;
    owner.listener?.('destroy',{part:part.p.type,pos:part.world.clone()});
  }
}
function stream(c,ray){
  const {p,dir,kind,range}=ray,s=PARTS[kind];
  const hit=cast(c,p,dir,range);
  ray.end=p.clone().addScaledVector(dir,hit?.timeOfImpact??range);
  ray.hit=!!hit;
  if(kind==='beam'){
    if(!hit)return;
    const handle=hit.collider.handle,car=c.arena.types.get(handle)?.owner;
    const n=car?.byHandle.get(handle);
    if(n&&active(car))damage(c,car,n,ray.damage,ray.end,kind);
    return;
  }
  const contacts=[];
  for(const car of c.arena.drivers){
    if(car===c||!active(car)||car.pos.distanceToSquared(p)>(range+10)**2)continue;
    for(const n of car.nodes){
      const d=n.world.clone().sub(p),length=d.length();
      if(length<=range&&d.dot(dir)>=length*Math.cos(s.halfRad))contacts.push({car,n,length});
    }
  }
  // A single flame jet can burn three exposed surfaces in total, even when
  // several cars share the cone. Frost coats each vehicle once per tick.
  contacts.sort((a,b)=>a.length-b.length||Number(a.n.p.type==='seat')-Number(b.n.p.type==='seat'));
  const frozen=kind==='frost'?new Set():null;
  let count=0;
  for(const {car,n,length} of contacts){
    if(frozen?.has(car)||!visible(c,p,n.world,car,n))continue;
    const falloff=n.p.type==='seat'?1-.5*length/range:1;
    damage(c,car,n,ray.damage*falloff,n.world,kind);
    if(frozen)frozen.add(car);
    else if(++count===3)break;
  }
}

function blastImpulse(p,center,force){
  const dir=center.clone().sub(p).normalize();
  dir.y=Math.max(0,dir.y)*.45+.28;
  return dir.normalize().multiplyScalar(force);
}
function explode(shot,hit){
  const {owner:c,p,kind}=shot,{arena}=c,s=PARTS[kind];
  const handle=hit.collider.handle,object=arena.types.get(handle);
  const falloff=point=>Math.max(0,1-point.distanceTo(p)/s.radius);
  // A single pressure front hits each body once. Scale the effective area
  // of light fragments so sub-kilogram blocks don't leave at shell speed.
  function pushLoose(rb){
    if(!rb.isEnabled())return;
    const center=new V().copy(rb.worldCom()),strength=falloff(center);
    if(strength)rb.applyImpulse(blastImpulse(p,center,s.blast*strength*Math.min(1,rb.mass()/14)),true);
  }
  for(const wall of arena.extras??[])if(wall.kind==='brick'){
    if(!wall.until&&wall.col.isEnabled()&&(wall===object||
        falloff(new V().copy(wall.col.projectPoint(p,true).point))>0))
      smash(arena,wall,c,c.listener,true);
    for(const rb of wall.blocks)pushLoose(rb);
  }
  for(const box of arena.crates??[]){
    pushLoose(box.rb);
    if(box===object&&!box.hit){
      box.hit=true;box.rb.setEnabled(false);c.listener?.('box',p.clone());
    }
  }
  for(const car of arena.drivers){
    if(!active(car))continue;
    const direct=car.byHandle.get(handle);
    const nearby=car.nodes.filter(n=>direct===n||n.world.distanceToSquared(p)<s.radius**2)
      .sort((a,b)=>a.world.distanceToSquared(p)-b.world.distanceToSquared(p));
    const first=direct??nearby[0];
    if(first){
      const kick=blastImpulse(p,car.pos,s.blast*(direct?1:falloff(first.world)));
      // Preserve friendly splash immunity, but a point-blank blast still
      // throws the firing chassis. Check shields before applying momentum.
      car.applyWeaponDamage(first,0,kick,direct?p:first.world,kind,car.listener,c);
      if(car!==c){
        // Assess cover before this same blast can detach it. Finish resolving
        // the original damage footprint even if the occupant is knocked out.
        const hitPart=n=>damage(c,car,n,s.splash*falloff(n.world)+(direct===n?s.damage:0),p,kind);
        for(const n of nearby)if(n.p.type==='seat')hitPart(n);
        for(const n of nearby)if(n.p.type!=='seat')hitPart(n);
      }
    }
    for(const d of car.debris)pushLoose(d.rb);
  }
  c.listener?.('explosion',{pos:p.clone(),kind,radius:s.radius});
}
function advance(shot){
  const {owner:c,kind,p,v,lock}=shot,s=PARTS[kind];
  if(!c.rb)return false;
  if(kind==='missile'&&lock){
    const target=lock.car;
    if(target?active(target)&&target.nodes.includes(lock.node):lock.prop.kind==='box'?!lock.prop.hit:!lock.prop.until){
      const to=lock.point.clone().sub(p);
      if(target)to.addScaledVector(target.vel,to.length()/s.speed);
      const q=new Q().setFromUnitVectors(v.clone().normalize(),to.normalize());
      v.applyQuaternion(new Q().rotateTowards(q,s.turnRate*STEP));
    }
  }
  if(kind==='cannon')v.y-=GRAVITY*STEP;
  const step=Math.min(shot.remaining,v.length()*STEP),dir=v.clone().normalize();
  const hit=cast(c,p,dir,step);
  p.addScaledVector(dir,hit?.timeOfImpact??step);
  if(hit){explode(shot,hit);return false;}
  shot.remaining-=step;
  return shot.remaining>1e-6;
}

// Queries run after Rapier has published new colliders and drained contacts.
// Sweeping each ballistic segment prevents tunnelling through thin panels.
export function resolveWeapons(arena,drivers){
  for(const {car} of drivers)if(!car.driverDead)for(const n of car.guns)if(n.stream)stream(car,n.stream);
  if(arena.projectiles?.length)arena.projectiles=arena.projectiles.filter(advance);
}

export function syncMount(c,n,o){
  const {turret,barrel,core,breech,muzzle}=o.userData;
  if(n.mount)o.position.copy(mountPoint(c,n)).sub(c.origin).applyQuaternion(c.q.clone().invert());
  turret.rotation.y=n.aimYaw;barrel.rotation.x=n.aimPitch;
  if(breech)breech.position.z=n.kick*.15;
  if(n.p.type==='missile')muzzle.position.x=n.port??-.235;
  core.material.emissiveIntensity=n.firing?2.5:n.reload>.001?.05:n.lock?2:.74;
}
