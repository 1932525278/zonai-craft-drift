import {Vector3 as V,Quaternion as Q,MathUtils} from '../vendor/three.module.min.js';
import R from '../vendor/rapier.mjs';
import {PARTS,Y,aimQuaternion,aimForward} from './parts.js';
import {GRAVITY,STEP} from './arena.js';
import {hurtProp,intact,propCenter} from './interactions.js';

const {clamp}=MathUtils,front=new V(0,0,-1),right=new V(1,0,0);
const active=c=>!c.far&&!c.driverDead&&c.rb?.isEnabled();
const spec=n=>PARTS[n.p.type];
const baseRotation=(c,n)=>c.q.clone().multiply(n.socketRotation??aimQuaternion(n.p));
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
  car.radarLocks=[];
  car.heads=car.nodes.filter(n=>spec(n).fcs);
  car.guns=car.nodes.filter(n=>spec(n).weapon);
  for(const n of [...car.heads,...car.guns]){
    n.socketRotation=aimQuaternion(n.p);
    n.aimYaw??=0;n.aimPitch??=0;n.reload??=0;n.kick??=0;
  }
  for(const h of car.heads){h.axis=aimForward(h.p);h.guns=[];}
  for(const n of car.guns){
    const axis=aimForward(n.p);
    const adjacent=car.heads.filter(h=>h.base.distanceToSquared(n.base)===1);
    n.mount=adjacent.find(h=>h.base.y<n.base.y)??
      adjacent.sort((a,b)=>axis.dot(b.axis)-axis.dot(a.axis))[0];
    const best=car.heads.reduce((score,h)=>Math.max(score,axis.dot(h.axis)),-Infinity);
    n.controllers=n.mount?[n.mount]:car.heads.filter(h=>axis.dot(h.axis)>=best-1e-8);
    for(const head of n.controllers)head.guns.push(n);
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
// The socket's rest frame includes the chassis bank and installation pitch.
// A tracking gimbal never drags this volume along with it.
function inArc({x,y,z},hLimit,vLimit){
  if(z>0||Math.abs(Math.asin(clamp(y,-1,1)))>vLimit+1e-8)return false;
  return Math.hypot(x,z)<=1e-4||Math.abs(Math.atan2(-x,-z))<=hLimit+1e-8;
}
function inSensor(local,d,inv,s){
  if(d<=2.2||d>s.range+1e-6)return false;
  return inArc(local.divideScalar(d).applyQuaternion(inv),s.halfRad,s.vHalfRad);
}
export function inCone(origin,fwd,point,s){
  const delta=point.clone().sub(origin);
  const inv=fwd.isQuaternion?fwd.clone().invert():new Q().setFromUnitVectors(fwd,front);
  return inSensor(delta,delta.length(),inv,s);
}
export function acquire(c,head,cars=c.arena.drivers,limit=Infinity,vehiclesOnly=false,reachableOnly=false){
  const s=spec(head),origin=head.world,inv=baseRotation(c,head).invert(),local=new V();
  const candidates=[];
  function offer(point,car,node,prop){
    const distance=local.subVectors(point,origin).length();
    if(distance<limit&&inSensor(local,distance,inv,s))
      candidates.push({head,point,car,node,prop,distance,angle:s.angle});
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
  // A nearer blind contact must not mask a reachable rival. The powered
  // head can still track a sensor-only contact if no gun can use it.
  let fallback=null;
  function first(){
    candidates.sort((a,b)=>a.distance-b.distance);
    for(const k of candidates){
      const usable=!head.guns.length||head.guns.some(n=>canEngage(c,n,k));
      if(!usable&&(reachableOnly||fallback))continue;
      if(!visible(c,origin,k.point,k.car,k.node,k.prop))continue;
      if(usable)return k;
      fallback=k;
    }
  }
  const target=first();
  if(target||vehiclesOnly)return target??fallback;
  candidates.length=0;
  for(const o of c.arena.destructibles??[])if(intact(o))offer(propCenter(o),null,null,o);
  return first()??fallback;
}

// Sensor distance and gun socket distance can differ by several grid cells.
// Keep the cone centred on the installed axis, even on a moving turret.
export function canEngage(c,n,lock){
  const s=spec(n);
  if(!lock||lock.distance>s.range)return false;
  if(lock.car?!active(lock.car)||!lock.car.nodes.includes(lock.node):!intact(lock.prop))return false;
  const d=lock.point.clone().sub(n.world),length=d.length();
  return length>0&&length<=s.range&&inArc(d.divideScalar(length).applyQuaternion(baseRotation(c,n).invert()),
    s.aimHalfRad,s.aimVHalfRad);
}

// Run only for the player, once per display frame. Standby never assigns a
// powered lock, slews a mount, reserves a shot or touches the battery.
export function scanRadar(c,camera){
  const locks=c.radarLocks;
  locks.length=0;
  if(!c.guns.length||!c.heads.length||!active(c))return locks;
  camera?.updateMatrixWorld();
  for(const head of c.heads){
    if(!head.guns.length)continue;
    const lock=c.firing?head.lock:acquire(c,head,c.arena.drivers,Infinity,false,true);
    if(!lock)continue;
    if(c.firing&&!inCone(head.world,baseRotation(c,head),lock.point,spec(head)))continue;
    let covered=false,ready=false,activeFiring=false;
    for(const n of head.guns){
      if(!canEngage(c,n,lock))continue;
      covered=true;
      const powered=c.powered&&(c.infinite||c.charge>=(spec(n).cost??0));
      if(powered&&n.reload<=1e-8)ready=true;
      // Keep a launched salvo in combat state through the reload while
      // the trigger is held, even if only the first round was affordable.
      if(c.firing&&c.powered&&n.lock===lock&&(n.firing||powered||n.reload>0))activeFiring=true;
    }
    if(!covered)continue;
    const {point,car,prop}=lock,to=point.clone().sub(c.pos).normalize();
    const side=to.dot(c.right),up=to.dot(c.up);
    const screen=camera?point.clone().applyMatrix4(camera.matrixWorldInverse):null;
    const behind=!!screen&&screen.z>=0;
    if(screen&&!behind)screen.applyMatrix4(camera.projectionMatrix);
    const isOffscreen=behind||!!screen&&(Math.abs(screen.x)>1||Math.abs(screen.y)>1||Math.abs(screen.z)>1);
    const isRear=behind||head.axis.dot(c.localFront)<-.15||to.dot(c.forward)<-.15;
    const directionLabel=isRear?'后方':Math.abs(up)>.42&&Math.abs(up)>Math.abs(side)?(up>0?'空中':'下方'):
      Math.abs(side)>.35?(side<0?'左侧':'右侧'):'前方';
    locks.push({head,car,targetCar:car,prop,point,distance:head.world.distanceTo(point),
      directionLabel,isRear,isOffscreen,screen,ready,activeFiring});
  }
  return locks;
}

function slew(n,local,rate,hLimit,vLimit){
  // Clip ballistic lead per axis, retaining the original 3D turn budget.
  const yaw=Math.hypot(local.x,local.z)>1e-4?Math.atan2(-local.x,-local.z):n.aimYaw;
  const pitch=Math.asin(clamp(local.y,-1,1));
  if(Math.abs(yaw)>hLimit||Math.abs(pitch)>vLimit){
    local.copy(front).applyAxisAngle(right,clamp(pitch,-vLimit,vLimit)).applyAxisAngle(Y,clamp(yaw,-hLimit,hLimit));
  }
  const current=front.clone().applyQuaternion(swivel(n));
  const angle=current.angleTo(local);
  if(angle>rate*STEP){
    const step=new Q().setFromUnitVectors(current,local);
    local.copy(current).applyQuaternion(new Q().slerp(step,rate*STEP/angle));
  }
  n.aimPitch=clamp(Math.asin(clamp(local.y,-1,1)),-vLimit,vLimit);
  n.aimYaw=clamp(Math.atan2(-local.x,-local.z),-hLimit,hLimit);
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
function aim(c,n,orders){
  const s=spec(n),base=baseRotation(c,n),from=mountPoint(c,n);
  const lock=n.lock=n.controllers.reduce((key,h)=>
    (!orders||orders.get(n)===h.lock)&&canEngage(c,n,h.lock)?better(key,h.lock):key,null);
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
        else if(lock.prop.rb)dir.addScaledVector(lock.prop.rb.linvel(),t);
        if(n.p.type==='cannon')dir.y+=GRAVITY*t*(t+STEP)/2;
      }
    }
    dir.normalize().applyQuaternion(base.clone().invert());
  }
  const head=lock?.head??n.controllers[0];
  const error=head?slew(n,dir,spec(head).turnRate,s.aimHalfRad,s.aimVHalfRad):0;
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
// Holding manual fire powers every sensor, even without a target. Automatic
// orders only power the mounts with a reachable, affordable shot this tick.
export function autoFireOrders(body,orders,rescue){
  orders.clear();
  if(!body.powered||body.driverDead||rescue)return false;
  for(const head of body.heads){
    if(!head.guns.length)continue;
    const lock=acquire(body,head,body.arena.drivers,Infinity,false,true);
    if(!lock)continue;
    for(const gun of head.guns){
      if(!body.infinite&&body.charge<(PARTS[gun.p.type].cost??0))continue;
      if(!canEngage(body,gun,lock))continue;
      // Equally aligned sensors can share a gun. Prefer a rival over scenery,
      // then use the nearest contact as in manual tracking.
      const prev=orders.get(gun);
      if(prev?.car&&!lock.car)continue;
      if(prev&&!!prev.car===!!lock.car&&prev.distance<=lock.distance)continue;
      orders.set(gun,lock);
    }
  }
  if(!orders.size)return false;
  for(const gun of body.guns){
    const lock=orders.get(gun);
    if(lock)orders.set(lock.head,lock);
  }
  return orders;
}
export function prepareWeapons(c,fire,emit){
  const old=c.lock,orders=fire instanceof Map?fire:null;
  c.firing=!!(fire&&c.powered&&(c.guns.length||c.heads.length));
  c.lock=null;c.weaponW=0;
  for(const h of c.heads){
    const s=spec(h);
    h.lock=!c.firing?null:orders?orders.get(h)??null:acquire(c,h);
    if(c.firing&&(!orders||h.lock))c.weaponW+=s.watts;
    if(!c.guns.length)c.lock=better(c.lock,h.lock);
    const dir=h.lock?h.lock.point.clone().sub(h.world).normalize()
      .applyQuaternion(baseRotation(c,h).invert()):front.clone();
    slew(h,dir,s.turnRate,s.halfRad,s.vHalfRad);
  }
  const now=c.arena.time;
  for(const n of c.guns){
    n.reload=Math.max(0,n.reload-STEP);n.kick=Math.max(0,n.kick-STEP*5);
    n.stream=null;n.firing=false;
    if(!c.firing&&!n.aimYaw&&!n.aimPitch){n.lock=null;continue;}
    const error=aim(c,n,orders),s=spec(n),kind=n.p.type;
    if(!c.firing||orders&&!orders.has(n)||n.controllers.length&&!n.lock)continue;
    c.lock=better(c.lock,n.lock);
    if(error>1e-6){
      // Keep rounds in the chamber until its bore enters the assigned cone.
      const h=n.lock.head,hs=spec(h);
      if(!inArc(n.direction.clone().applyQuaternion(baseRotation(c,h).invert()),hs.halfRad,hs.vHalfRad))continue;
    }
    if(!s.cost){n.firing=true;c.weaponW+=s.watts;continue;}
    if(n.reload>1e-8)continue;
    // Wait for the cannon bore to settle. A missile can launch sooner,
    // once the contact is outside its minimum turning circle. For a turn
    // of radius R, the chord to a target at bearing a is 2 R sin(a).
    if(kind==='cannon'&&n.lock&&error*n.lock.distance>.32)continue;
    // AI and scripted salvos issue their own timed launch orders.
    if(kind==='missile'&&!orders&&n.lock&&error>1e-6&&
      n.tip.distanceTo(n.lock.point)<2*s.speed/s.turnRate*Math.sin(Math.min(error,Math.PI/2)))continue;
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
  if(c.lock&&(old?.car!==c.lock.car||old?.prop!==c.lock.prop)&&now>=c.nextLock){
    emit('lock');c.nextLock=now+.42;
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
  const before=car.debris.length,driver=n.p.type==='seat',hp=driver?car.driverHp:n.hp,ice=car.frostTime;
  car.applyWeaponDamage(n,amount,null,point,kind,car.listener,owner);
  const frozen=!ice&&car.frostTime>0,ko=driver&&hp>0&&car.driverDead;
  const broken=car.debris.length>before;
  if(frozen||broken||hp>(driver?car.driverHp:n.hp)){
    owner.listener?.('hit',{kind,target:'car',part:n.p.type,contact:n.col.handle,pos:point.clone(),damage:amount,
      critical:kind==='cannon'||broken||ko,broken,ko,frozen,score:ko?250:(car.debris.length-before)*100});
  }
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
    const handle=hit.collider.handle,object=c.arena.types.get(handle),car=object?.owner;
    const n=car?.byHandle.get(handle);
    if(n&&active(car))damage(c,car,n,ray.damage,ray.end,kind);
    else if(object?.maxHp)hurtProp(c.arena,object,c,ray.damage,kind,ray.end);
    return;
  }
  const contacts=[];
  for(const car of c.arena.drivers){
    if(car===c||!active(car)||car.pos.distanceToSquared(p)>(range+10)**2)continue;
    for(const n of car.nodes){
      const d=n.world.clone().sub(p),length=d.length();
      if(length<=range&&d.dot(dir)>=length*Math.cos(s.halfRad))contacts.push({car,n,length,point:n.world});
    }
  }
  for(const prop of c.arena.destructibles??[])if(intact(prop)){
    const point=propCenter(prop),d=point.clone().sub(p),length=d.length();
    if(length<=range&&d.dot(dir)>=length*Math.cos(s.halfRad))contacts.push({prop,length,point});
  }
  // A single flame jet can burn three exposed surfaces in total, even when
  // several cars share the cone. Frost coats each vehicle once per tick.
  contacts.sort((a,b)=>a.length-b.length||Number(a.n?.p.type==='seat')-Number(b.n?.p.type==='seat'));
  const frozen=kind==='frost'?new Set():null;
  let count=0;
  for(const {car,n,prop,length,point} of contacts){
    if(frozen?.has(car)||!visible(c,p,point,car,n,prop))continue;
    if(prop)hurtProp(c.arena,prop,c,ray.damage,kind,point);
    else{
      const falloff=n.p.type==='seat'?1-.5*length/range:1;
      damage(c,car,n,ray.damage*falloff,point,kind);
      frozen?.add(car);
    }
    if(!frozen&&++count===3)break;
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
  for(const o of arena.destructibles??[]){
    // Loose coastal stacks tumble under blast pressure. Test the nearest
    // surface for clustered balls, wide barricades and supply crates.
    if(o.kind==='box'&&!o.energy&&o!==object)pushLoose(o.rb);
    else if(intact(o)&&(o===object||propCenter(o).distanceToSquared(p)<(s.radius+4)**2&&
        falloff(new V().copy(o.col.projectPoint(p,true).point))>0)){
      hurtProp(arena,o,c,o===object?s.damage:Math.max(s.splash,o.maxHp),kind,p);
    }
    if(o.blocks)for(const rb of o.blocks)pushLoose(rb);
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
    if(target?active(target)&&target.nodes.includes(lock.node):intact(lock.prop)){
      const to=(target?lock.point.clone():propCenter(lock.prop)).sub(p);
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
  if(breech)breech.position.z=n.kick*(n.p.type==='cannon'?.34:.24);
  if(n.p.type==='missile')muzzle.position.x=n.port??-.235;
  core.material.emissiveIntensity=n.firing?2.5:n.reload>.001?.05:n.lock?2:.74;
}
