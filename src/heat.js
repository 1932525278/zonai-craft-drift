// One Rapier world per race. Only the room owner advances game rules.
import {Vector3 as V,Quaternion as Q} from '../vendor/three.module.min.js';
import {Race} from './race.js';
import {Vehicle,simulate,STEP} from './physics.js';
import {fleet,COAST_FINISH} from './ai.js';
import {PRESETS} from './presets.js';
import RAPIER from '../vendor/rapier.mjs';
import {coastRings} from './world.js';
import {roadX,sampleWorldHeight} from './coast.js';
import * as highland from './highland.js';
import {autoFireOrders} from './weapons.js';

const round=x=>Math.round(x*1000)/1000;
const xyz=v=>[round(v.x),round(v.y),round(v.z)];
const quat=q=>[...xyz(q),round(q.w)];
const vec=a=>new V().fromArray(a);
const clamp=x=>Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;
function grid(run,d,i){
 const c=d.car;
 const xs=run.trials?[0,-3.2,3.2]:run.park?[0,-7,7,-14,14]:[0,-7,7];
 const z=(run.trials?[0,-6.1,6.1]:run.park?[0,-9,9]:[0,-9,-18]);
 const n=i%(xs.length*z.length),x=xs[n%xs.length],s=z[Math.floor(n/xs.length)];
 const p=c.origin.clone();
 // AI constructors use their own grid. Re-center on the starting line.
 const start=run.arena.start(0);
 const above=c.origin.y-(run.map==='coast'?sampleWorldHeight(c.origin.x,c.origin.z).height:start.pos.y);
 p.copy(start.pos).addScaledVector(c.right,x).addScaledVector(c.forward,s);
 p.y=(run.map==='coast'?sampleWorldHeight(p.x,p.z).height:start.pos.y)+above;
 if(run.highland)p.copy(highland.point(s,x,Math.max(.7,Math.min(1.5,above))));
 c.rb.setTranslation(p,true);c.read();d.s=c.s=run.park?Math.max(0,s):s;
 d.launchS=d.best=d.s;
 if(i!==n){d.waitGrid=1.6*Math.floor(i/(xs.length*z.length));d.delay=1;c.rb.setEnabled(false)}
}

function actor(c,user,index){
 return {car:c,id:100+index,uid:user.id,name:user.name,human:true,model:PRESETS[user.car]?.name||'自制赛车',
   s:0,pos:c.origin,q:c.q,delay:0,rank:1,cp:0,score:0,faults:0,distance:0,jump:0,combo:0,comboEnd:0,
   collected:new Set(),lastInput:0,input:{},seq:-1};
}
export function makeHeat(room,seed,self){
 const local=room.players.find(p=>p.id===self);
 const r=new Race(local.plan||PRESETS[local.car].parts,room.map,true,'balanced',false,seed,0,room.difficulty);
 r.online=true;r.authority=room.owner===self;r.netTick=0;r.netEvents=[];r.lastFrame=-1;
 r.humans=room.players.map((p,i)=>actor(p.id===self?r.car:new Vehicle(p.plan||PRESETS[p.car].parts,r.arena),p,i));
 r.player=r.humans.find(p=>p.uid===self);
 r.ai=fleet(r,seed,room.bots);r.ai.forEach(b=>{b.name='AI·'+b.name});
 r.all=[...r.humans,...r.ai];
 r.bots=r.all.filter(b=>b!==r.player);
 r.all.forEach((d,i)=>grid(r,d,i));
 r.standings=r.all.slice();r.rank();
 r.arena.drivers=r.all.filter(d=>!d.delay).map(d=>d.car);
 r.props=[...new Set([...r.arena.extras,...r.arena.destructibles])];
 r.rings=new Set();
 r.onAIEvent=(d,t,v)=>capture(r,d,t,v);
 if(!r.authority){
  r.arena.replica=true;
  for(const d of r.all)d.car.rb.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
  for(const b of r.arena.balls)b.rb.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
 }
 r.started=false;r.countdown=3;
 return r;
}
export function command(c,seq,actions){
 return {k:'i',seq,gas:c.throttle,turn:c.turn,pitch:c.pitch,boost:c.boost,drift:c.drift,fire:!!c.fire,auto:!!c.auto,...actions};
}
export function receiveInput(r,id,m){
 const d=r.humans.find(p=>p.uid===id);
 if(!d||!Number.isSafeInteger(m.seq)||m.seq<=d.seq||d.out)return;
 d.lastInput=performance.now();d.seq=m.seq;
 d.input={turn:clamp(m.turn),throttle:clamp(m.gas),boost:!!m.boost,drift:!!m.drift,
   pitch:m.pitch==null?undefined:clamp(m.pitch),fire:!!m.fire,auto:!!m.auto,
   float:typeof m.float==='boolean'?m.float:undefined};
 for(const key of ['spring','reset','shot']){
   if(Number.isSafeInteger(m[key])&&m[key]>(d[key+'No']||0)){
     d[key+'No']=m[key];d[key+'Next']=true;
   }
 }
}
const scoreKeys=['score','faults','jump','distance','combo','comboEnd','collected'];
function syncOwn(r){
 const d=r.player;
 for(const key of scoreKeys)r[key]=d[key];
 r.checkpoint=d.cp;r.rescue=d.delay;
}
function resetCar(r,d){
 const c=d.car;c.reset(d.cp);d.delay=0;d.resetAt=r.time;
 const offset=r.humans.indexOf(d);
 if(r.all.some(p=>p!==d&&!p.delay&&p.car.origin.distanceTo(c.origin)<6)){
   const lane=(offset%2?1:-1)*(r.trials?2.6:5);
   c.rb.setTranslation(c.origin.clone().addScaledVector(c.right,lane).addScaledVector(c.forward,-(offset%3)*2),true);
   c.read();
 }
 d.s=c.s;
}
const events=new Set(['explosion','muzzle','driver_ko','hit','break','spring','checkpoint','water','gate','item','land','respawn','fall','destroy','cell','depleted','restored','low_energy','battery_break','frozen','shield_hit','lock','cannon','missile','pad','nitro','bounce','ring','box']);
const highPriority=new Set(['driver_ko','checkpoint','respawn','gate','battery_break','break','destroy','depleted','restored']);
const positionEvents=new Set(['frozen','shield_hit','cannon','missile','ring','box']);
function capture(r,d,type,data){
 if(!events.has(type)||type==='hit'&&!data.critical&&!data.broken&&!data.ko&&(!d.human||r.netEvents.length>4))return;
 if(r.netEvents.length>=20){
   if(!highPriority.has(type))return;
   const at=r.netEvents.findIndex(e=>!highPriority.has(e[1]));
   if(at>=0)r.netEvents.splice(at,1);else if(r.netEvents.length>=36)return;
 }
 if(positionEvents.has(type)&&data?.isVector3){
   r.netEvents.push([r.all.indexOf(d),type,xyz(data)]);return;
 }
 {
   const info={};
   if(data&&typeof data==='object'){
     for(const key of ['kind','part','target','radius','ko','broken','score','critical','damage','color','charge','contact','frozen','cost','maxEnergy'])
       if(['string','number','boolean'].includes(typeof data[key]))info[key]=data[key];
     if(data.pos)info.pos=xyz(data.pos);
     if(data.dir)info.dir=xyz(data.dir);
   }
   r.netEvents.push([r.all.indexOf(d),type,typeof data==='object'?info:data]);
 }
}
function notify(r,d,type,data,emit){
 capture(r,d,type,data);
 if(d===r.player){if(type!=='finish')emit(type,data)}
 else r.onRivalEvent?.(d,type,data);
}
function trackPlayer(r,d,emit){
 const c=d.car;
 const view=Object.create(r);
 Object.assign(view,{car:c,player:d,checkpoint:d.cp,rescue:0});
 for(const key of scoreKeys)view[key]=d[key];
 Race.prototype.updatePlayer.call(view,emit);
 for(const key of scoreKeys)d[key]=view[key];
 d.cp=view.checkpoint;d.delay=view.rescue;d.s=Math.max(0,c.s);
 if(r.map==='coast'){
  if(-c.pos.z>=COAST_FINISH)d.time=r.time;
  coastRings.forEach(([s,x=0,y=2.16],i)=>{
   if(r.rings.has(i)||Math.abs(c.pos.z+s)>3)return;
   x+=roadX(s);
   const pos=new V(x,sampleWorldHeight(x,-s).height+y,-s);
   if(c.pos.distanceToSquared(pos)<6.76){r.rings.add(i);d.score+=200;c.recharge(.25);emit('ring',pos)}
  });
 }
 if(d.time!=null)c.rb.setEnabled(false);
}
export function ownerStep(r,emit){
 r.time+=STEP;r.netTick++;
 const drivers=[];
 for(const b of r.ai){
  if(b.waitGrid){
    if(r.time<b.waitGrid||r.all.some(o=>o!==b&&!o.delay&&o.car.origin.distanceTo(b.car.origin)<5))continue;
    b.waitGrid=0;b.delay=0;b.car.rb.setEnabled(true);
  }
  // Stagger respawns sharing one narrow bay rather than launching overlapping bodies.
  if(b.delay===1&&(r.highland||r.trials)){
   const origin=r.arena.start(b.cp).pos;
   if(r.all.some(p=>p!==b&&!p.delay&&p.time==null&&p.car.origin.distanceTo(origin)<11)){
    b.blocked=(b.blocked||0)+STEP;
    if(b.blocked<2)continue;
   }
  }
  const respawning=b.delay===1;
  b.before(r,drivers);
  if(respawning&&!b.delay){
    b.blocked=0;
    if(r.all.some(p=>p!==b&&!p.delay&&p.time==null&&p.car.origin.distanceTo(b.car.origin)<4.8)){
     b.delay=24;b.car.rb.setEnabled(false);
    }
  }
 }
 for(const d of r.humans){
  if(d.time!=null||d.out)continue;
  const c=d.car;
  const effect=d.emit=(type,data)=>{
   if(type==='item'&&data==='coins')d.score+=500;
   if(type==='hit'&&data.broken&&data.target!=='car')d.score+=data.score||0;
   if(type==='destroy')d.score+=100;
   if(type==='land'){d.jump=Math.max(d.jump,data);d.score+=Math.round(data*5)}
   if(type==='box')d.score+=50;
   notify(r,d,type,data,emit);
  };
  if(d.delay){
   if(!--d.delay){resetCar(r,d);effect('respawn')}
   continue;
  }
  if(d.resetNext){
   d.resetNext=false;
   if(r.time-(d.resetAt??-1)>.8){d.faults++;resetCar(r,d);effect('respawn')}
  }
  const input=performance.now()-d.lastInput>450?{}:{...d.input};
  input.spring=!!d.springNext;d.springNext=false;
  if(d.shotNext)input.fire=true;d.shotNext=false;
  if(input.auto&&!input.fire)input.fire=autoFireOrders(c,d.orders??=new Map(),false);
  drivers.push({car:c,input,emit:effect});
 }
 simulate(r.arena,drivers);
 for(const b of r.ai){
  if(b.waitGrid)continue;
  if(!b.delay&&b.car.driverDead){
   const killer=r.humans.find(p=>p.car===b.car.driverKiller);
   if(killer)killer.score+=250;
   b.car.rb.setEnabled(false);b.delay=96;
  }
  else b.after(r);
 }
 for(const d of r.humans){
  if(d.out||d.delay||d.time!=null)continue;
  if(d.car.driverDead){
   const killer=r.humans.find(p=>p.car===d.car.driverKiller);
   if(killer&&killer!==d)killer.score+=250;
   d.car.rb.setEnabled(false);d.delay=75;d.faults++;
  }else trackPlayer(r,d,d.emit);
 }
 syncOwn(r);r.rank();
 if(r.humans.some(d=>d.time!=null))r.cutoff??=r.time+45;
 r.finished=r.humans.every(d=>d.time!=null||d.out)||r.time>=r.cutoff;
}
function encode(d,r){
 const c=d.car;
 const flags=(c.boost?1:0)|(c.firing?2:0)|(c.float?4:0)|(c.grounded?8:0)|(c.depleted?16:0)|(c.shield?32:0)|(d.far?64:0)|(c.driverDead?128:0);
 const damage=c.nodes.filter(n=>n.hp<n.maxHp).map(n=>[n.index,round(n.hp)]);
 const guns=c.guns.map(n=>[round(n.aimYaw),round(n.aimPitch),n.stream?.end?[...xyz(n.stream.p),...xyz(n.stream.end),+n.stream.hit]:null]);
 const heads=c.heads.map(n=>{
  const l=n.lock;
  return [round(n.aimYaw),round(n.aimPitch),l?.car?r.all.findIndex(k=>k.car===l.car):-1,l?.node?.index??-1,l?.prop?r.props.indexOf(l.prop):-1];
 });
 return [xyz(d.pos),quat(d.q),xyz(c.vel),round(d.s),d.cp,d.rank,d.delay||0,d.time??null,flags,round(c.energy),
   round(c.driverHp),round(c.steer),round(c.frostTime),c.debris.map(e=>e.n.index),damage,guns,d.score||0,d.faults||0,
   c.powers,round(c.cooldown),round(c.powerW),round(d.distance||0),round(d.jump||0),heads];
}
export function snapshot(r){
 const a=r.arena;
 const shots=(a.projectiles||[]).slice(0,40).map(o=>[o.kind,xyz(o.p),xyz(o.v)]);
 const props=[];
 r.props.forEach((p,i)=>{if(p.until||p.maxHp&&p.hp<=0)props.push([i,round(p.until||0)])});
 const moving=[];
 for(const [i,o] of a.objects.entries())if(o.active&&o.rb.isDynamic())
  moving.push([i,xyz(o.rb.translation()),quat(o.rb.rotation()),xyz(o.rb.linvel())]);
 const frame={k:'s',rings:[...r.rings],n:r.netTick,t:round(r.time),done:r.finished,left:r.cutoff?Math.ceil(r.cutoff-r.time):null,
  cars:r.all.map(d=>encode(d,r)),shots,props,moving,events:r.netEvents.splice(0)};
 // Keep the result deliverable even for elaborate custom builds.
 if(JSON.stringify(frame).length>46000){
  frame.events=frame.events.filter(e=>highPriority.has(e[1]));
  frame.moving.sort((a,b)=>nearest(r,a[1])-nearest(r,b[1]));
  while(frame.moving.length&&JSON.stringify(frame).length>46000)frame.moving.splice(-10);
  if(JSON.stringify(frame).length>46000){
   frame.shots=[];for(const state of frame.cars)state[15]=[];
  }
 }
 return frame;
}
function nearest(r,p){
 const v=vec(p);return Math.min(...r.humans.map(d=>d.pos.distanceToSquared(v)));
}
function health(c,removed,damage,cp){
 if(c.debris.some(b=>!removed.includes(b.n.index)))c.reset(cp);
 for(const n of c.nodes.slice()){
  if(removed.includes(n.index)){n.hp=0;c.breakPart(n);continue}
  const hp=damage.find(p=>p[0]===n.index)?.[1]??n.maxHp;
  if(hp<n.hp)n.hitFlash=1;
  n.hp=hp;n.damage=1-hp/n.maxHp;
 }
 c.updateHealth();
}
function validFrame(r,m){
 const num=n=>Number.isFinite(n)&&Math.abs(n)<1e8;
 const vector=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(num);
 return Array.isArray(m.rings)&&m.rings.every(num)&&num(m.t)&&typeof m.done==='boolean'&&Array.isArray(m.cars)&&m.cars.length===r.all.length&&m.cars.every((x,i)=>
  Array.isArray(x)&&x.length===24&&vector(x[0])&&vector(x[1],4)&&vector(x[2])&&x.slice(3,7).every(num)&&
  Number.isInteger(x[4])&&x[4]>=0&&x[4]<=(r.map==='coast'?1000:r.total)&&(x[7]===null||num(x[7]))&&
  x.slice(8,13).every(num)&&Array.isArray(x[13])&&x[13].every(j=>Number.isInteger(j)&&r.all[i].car.plan[j]&&r.all[i].car.plan[j].type!=='seat')&&
  Array.isArray(x[14])&&x[14].every(v=>vector(v,2))&&Array.isArray(x[15])&&x[15].every(g=>Array.isArray(g)&&num(g[0])&&num(g[1])&&(!g[2]||vector(g[2],7)))&&
  num(x[16])&&num(x[17])&&x[18]&&typeof x[18]==='object'&&Object.values(x[18]).every(num)&&x.slice(19,23).every(num)&&Array.isArray(x[23])&&x[23].every(h=>vector(h,5)))&&
  Array.isArray(m.shots)&&m.shots.every(s=>s&&['missile','cannon'].includes(s[0])&&vector(s[1])&&vector(s[2]))&&
  Array.isArray(m.props)&&m.props.every(x=>vector(x,2))&&Array.isArray(m.moving)&&m.moving.every(o=>o&&num(o[0])&&vector(o[1])&&vector(o[2],4)&&vector(o[3]))&&
  Array.isArray(m.events)&&m.events.every(e=>Array.isArray(e)&&e.length===3&&Number.isInteger(e[0])&&r.all[e[0]]&&events.has(e[1]));
}
export function receiveFrame(r,m,emit){
 if(m.k!=='s'||!Number.isSafeInteger(m.n)||m.n<=r.lastFrame||!validFrame(r,m))return;
 r.rings=new Set(m.rings);r.lastFrame=m.n;r.lastArrival=performance.now();r.time=m.t;r.countdown=0;
 r.cutoff=m.left==null?null:m.t+m.left;r.arena.time=m.t;
 r.all.forEach((d,i)=>{
  const [p,q,v,s,cp,rank,delay,time,b,energy,hp,steer,frost,removed,damage,guns,score,faults,powers,cooldown,powerW,distance,jump]=m.cars[i];
  const c=d.car;
  health(c,removed,damage,cp);
  if(c.rb.isDynamic())c.rb.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
  if(hp<c.driverHp)c.driverHitFlash=1;
  Object.assign(d,{s,cp,rank,delay,time,score,faults,distance,jump,far:!!(b&64),dest:vec(p),rot:new Q().fromArray(q).normalize(),velocity:vec(v)});
  Object.assign(c,{s,cp,steer,energy,driverHp:hp,frostTime:frost,boost:!!(b&1),firing:!!(b&2),float:!!(b&4),grounded:!!(b&8),depleted:!!(b&16),
   shield:!!(b&32),driverDead:!!(b&128),powers,cooldown,powerW});
  c.contacts=c.grounded?c.tires.length:0;c.surface.copy(c.up);
  c.rb.setEnabled(!delay&&!d.far&&time==null);
  c.guns.forEach((n,j)=>{
    const [yaw,pitch,ray]=guns[j]||[0,0,null];n.aimYaw=yaw;n.aimPitch=pitch;n.stream=null;
    if(ray){
     const p=vec(ray),end=vec(ray.slice(3));
     n.stream={p,end,dir:end.clone().sub(p).normalize(),hit:!!ray[6],kind:n.p.type};
    }
  });
 });
 const a=r.arena;
 const local=r.car, sensorData=m.cars[r.all.indexOf(r.player)][23];
 local.lock=null;
 local.heads.forEach((head,i)=>{
   const [yaw,pitch,vehicle,part,object]=sensorData[i]||[0,0,-1,-1,-1];
   head.aimYaw=yaw;head.aimPitch=pitch;
   const car=r.all[vehicle]?.car,node=car?.nodes.find(n=>n.index===part),prop=r.props[object];
   const point=node?.world||((prop?.rb||prop?.col)&&new V().copy((prop.rb??prop.col).translation()));
   head.lock=point?{head,car,node,prop,point,distance:point.distanceTo(head.world)}:null;
   if(head.lock)local.lock=head.lock;
   for(const gun of head.guns){gun.lock=head.lock;gun.firing=!!gun.stream}
 });
 a.drivers=r.all.filter(d=>d.car.rb.isEnabled()).map(d=>d.car);
 a.projectiles=m.shots.map(([kind,p,v])=>({kind,p:vec(p),v:vec(v)}));
 const off=new Map(m.props);
 r.props.forEach((p,i)=>{
  p.until=off.get(i)||0;
  if(p.maxHp){
   const gone=off.has(i);p.hp=gone?0:p.maxHp;p.col.setEnabled(!gone);
   if(p.kind==='box'){
    if(!gone&&p.hit&&p.home){p.rb.setTranslation(p.home,false);p.rb.setRotation(p.q,false)}
    p.hit=gone;p.rb.setEnabled(!gone);
   }
   if(p.kind==='boulder'){
    p.active=!gone&&a.drivers.some(c=>c.pos.distanceToSquared(p.center)<360**2);
    p.rb?.setEnabled(p.active);
   }
  }
 });
 for(const [i,p,q,v] of m.moving){
  const o=a.objects[i];if(!o)continue;
  if(o.until)continue;
  const pos=vec(p);
  if(o.slope){o.center.copy(pos);o.velocity=vec(v);o.active=true;o.rb.setEnabled(true)}
  o.rb.setTranslation(pos,true);o.rb.setRotation(new Q().fromArray(q),true);
  if(o.rb.isDynamic())o.rb.setLinvel(vec(v),true);
 }
 syncOwn(r);r.standings.sort((x,y)=>x.rank-y.rank);
 for(let [i,type,data] of m.events){
  if(positionEvents.has(type)){if(!Array.isArray(data))continue;data=vec(data)}
  if(['muzzle','explosion','hit','destroy','driver_ko','break'].includes(type)&&!Array.isArray(data?.pos))continue;
  if(['muzzle','explosion'].includes(type)&&!['missile','cannon'].includes(data.kind))continue;
  if(type==='muzzle'&&!Array.isArray(data.dir))continue;
  if(type==='hit'&&!['beam','flame','frost','missile','cannon','impact'].includes(data.kind))continue;
  if(data?.pos)data.pos=vec(data.pos);
  if(data?.dir)data.dir=vec(data.dir);
  const d=r.all[i];
  if(d===r.player)emit(type,data);
  else r.onRivalEvent?.(d,type,data);
 }
 r.finished=!!m.done;
}
export function drawReplica(r,dt,control){
 if(r.lastFrame<0)return;
 const a=r.arena,age=Math.min(.13,(performance.now()-r.lastArrival)/1000);
 // Advance environmental motion locally. Scores, contacts and damage come only from the host.
 r.remainder=(r.remainder||0)+dt;
 while(r.remainder>=STEP){
  a.beforeStep(a.drivers);a.world.step(a.queue);a.queue.drainContactForceEvents(()=>{});r.remainder-=STEP;
 }
 for(const d of r.all){
  if(!d.dest)continue;
  const c=d.car,own=d===r.player;
  const target=d.dest.clone().addScaledVector(d.velocity,age+(own?.04:0));
  const snap=c.origin.distanceToSquared(target)>36||d.delay||r.finished;
  const blend=snap?1:1-Math.exp(-dt*(own?32:21));
  c.origin.lerp(target,blend);c.q.slerp(d.rot,blend);
  c.rb.setTranslation(c.origin,true);c.rb.setRotation(c.q,true);c.read();
  // A position-driven Rapier body reports its solver velocity, not the host speed.
  c.vel.copy(d.velocity);c.speed=c.vel.length();
  for(const n of c.tires){n.spin-=c.speed*dt/n.wheelSpec.radius;n.steer=n.front?-(own?control.turn:c.steer)*.35:0}
  c.driverHitFlash=Math.max(0,c.driverHitFlash-3.5*dt);
  for(const n of c.nodes)n.hitFlash=Math.max(0,n.hitFlash-5*dt);
 }
 for(const shot of a.projectiles??[])shot.p.addScaledVector(shot.v,dt);
}
