// Node 24, the production Rapier arena and fixed-step driver. No renderer,
// substituted collision results, timers or synthetic damage callbacks.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion as Q,Scene,Box3} from '../vendor/three.module.min.js';
import {Arena,STEP,GRAVITY} from '../src/arena.js';
import {Vehicle,simulate,measure} from '../src/physics.js';
import {PARTS,PART_KEYS,makeCar,disposeTree,validPlan,Y} from '../src/parts.js';
import {part,PRESETS} from '../src/presets.js';
import {randomCar,connected,roadworthy} from '../src/randomizer.js';
import {Race} from '../src/race.js';
import {tacticalFire} from '../src/ai.js';
import {acquire} from '../src/weapons.js';

const heads=['fire_30','fire_90','fire_180'],guns=['beam','cannon','flame','frost','missile'];
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<=e,`${a} vs ${b} ± ${e}`);
const node=(c,type)=>c.nodes.find(n=>n.p.type===type);
const seat=part('seat',0,1,0),target=[seat,part('frame',0,0,0)];
const gun=(kind,head)=>[seat,part(kind,0,0,0),...(head?[part(head,0,0,1)]:[])];
assert.equal(STEP,1/120);
assert.deepEqual(Object.keys(PARTS).slice(14),[...heads,...guns]);
assert.equal(new Set(PART_KEYS).size,22);
const origin=new V(0,100,0),arena=new Arena('coast');
near(arena.world.timestep,STEP);
let drivers=[],events=[];
function add(plan,offset=new V(),free=false,q=new Q()){
  const car=new Vehicle(plan,arena);
  car.rb.setGravityScale(0,true);
  car.rb.setRotation(q,true);
  car.rb.setTranslation(offset.clone().add(origin),true);
  car.rb.lockTranslations(!free,true);car.rb.lockRotations(!free,true);
  car.read();
  drivers.push({car,emit:(kind,data)=>{
    assert.notEqual(kind,'invalid');
    events.push({kind,data,car,t:arena.time});
  }});
  return car;
}
function clear(){
  for(const d of drivers)d.car.dispose();
  drivers=[];events=[];
}
function step(count=1,input={}){
  for(let i=0;i<count;i++){
    drivers[0].input=input;
    simulate(arena,drivers);
  }
}
const fired=(count=1)=>step(count,{fire:true});
const seen=(type,car)=>events.filter(e=>e.kind===type&&(!car||car===e.car));
try{
  // Roll and pitch the entire fixture: world-up projections give wrong
  // answers here, including at the diagonal just outside the circular rim.
  const bank=new Q().setFromAxisAngle(new V(1,1,1).normalize(),.65);
  for(const [i,key] of heads.entries()){
    const half=[15,45,90][i],range=[95,80,70][i];
    clear();
    const c=add([seat,part(key,0,0,0)],new V(),false,bank);
    const t=add([part('seat',0,0,-1),target[1]],new V(),false,bank);
    const check=(angle,axis,d,expected)=>{
      const v=new V(0,0,-d).applyAxisAngle(axis,angle*Math.PI/180).applyQuaternion(bank);
      t.rb.setTranslation(v.add(origin),true);t.read();
      step();fired();
      assert.equal(!!c.lock,expected,`${key} ${angle}° d=${d} axis=${axis.toArray()}`);
      if(expected)assert.equal(c.lock.node,t.nodes[1]);
    };
    for(const axis of [Y,new V(1,0,0),new V(1,1,0).normalize()])for(const sign of [-1,1]){
      check(sign*(half-.05),axis,34,true);
      check(sign*(half+.05),axis,34,false);
    }
    check(0,Y,range-.02,true);check(0,Y,range+.02,false);check(0,Y,2,false);
    check(half*.7,Y,30,true);
    assert.ok(Math.abs(c.heads[0].aimYaw)<=PARTS[key].turnRate*STEP+1e-5);
    t.far=true;fired();assert.equal(c.lock,null);
    t.far=false;t.rb.setEnabled(false);fired();assert.equal(c.lock,null);
    step(45);near(c.heads[0].aimYaw,0);near(c.heads[0].aimPitch,0);
  }
  console.log('3D FCS ±15/45/90° · yaw, elevation, bank, diagonal, range, inactive targets OK');

  for(const [i,key] of [...heads,...guns].entries()){
    clear();
    const c=add([seat,part(key,0,0,0)]);
    step(120);near(c.charge,120);assert.equal(c.powerW,0);assert.equal(c.weaponW,0);
    const watts=[12,28,52,42,0,32,30,0][i],cost=[0,0,0,0,48,0,0,56][i];
    fired(60);near(c.charge,120-watts*.5-cost);near(c.powerW,-watts);
    if(cost){
      const ticks=Math.round(PARTS[key].cooldown/STEP);
      fired(ticks-60);assert.equal(seen(key).length,1);
      fired();assert.equal(seen(key).length,2);near(c.charge,120-2*cost);
      fired(ticks+120);assert.equal(seen('low_energy').length,1);
    }
    step();near(c.weaponW,0);near(c.powerW,0);
  }
  const twin=[seat,part('fire_90',0,0,0),part('beam',-1,0,0),part('beam',1,0,0)];
  const packs=[part('battery',0,0,1),part('battery',0,0,2)];
  for(const extra of [[],packs]){
    clear();const car=add([...twin,...extra]);
    const seconds=car.maxEnergy/112;
    near(car.fireSeconds,seconds);
    fired(Math.ceil(seconds/STEP)-1);assert.ok(car.powered);
    fired();assert.ok(car.depleted);assert.equal(seen('depleted').length,1);
    fired(239);assert.ok(car.depleted&&!car.firing&&!car.lock);
    fired();near(car.energy,.25);assert.ok(car.powered);
    fired();near(car.powerW,-112);
  }
  clear();
  const infinite=add([...gun('cannon','fire_180'),part('beam',1,0,0),part('missile',-1,0,0)]);
  infinite.powers.energy=arena.time+10;
  fired(600);near(infinite.charge,120);near(infinite.powerW,0);
  assert.equal(seen('cannon').length,4);assert.equal(seen('missile').length,3);
  console.log('8 standby loads, exact W and Wh, burst intervals, brownout + 2 s restart, unlimited power OK');

  clear();
  const laser=add(gun('beam')),victim=add(target,new V(0,0,-18));
  fired();near(victim.nodes[1].hp,160-68*STEP);
  fired(59);near(victim.nodes[1].hp,126);
  const wall=arena.world.createCollider(R.ColliderDesc.cuboid(3,3,.1).setTranslation(0,100,-9));
  fired(60);near(victim.nodes[1].hp,126);near(laser.guns[0].stream.end.z,-8.9);
  arena.world.removeCollider(wall,true);
  victim.powers.shield=arena.time+1;fired(30);near(victim.nodes[1].hp,126);
  assert.ok(seen('shield_hit').length>0);

  clear();
  const linked=add([seat,part('fire_30',0,0,-1),part('fire_90',1,0,0),part('beam',0,0,1)]);
  const flank=add(target,new V(-8,4,-16));
  step();fired(60);
  assert.ok(!linked.guns[0].mount&&!linked.heads[0].lock);
  assert.equal(linked.lock.angle,90);assert.ok(flank.integrity<.9);
  assert.equal(seen('lock',linked).length,1);
  step(30);near(linked.guns[0].aimPitch,0);near(linked.guns[0].aimYaw,0);

  clear();
  const aligned=add(gun('cannon','fire_90'));
  const crossing=add(target,new V(9,3,-24),true);
  crossing.rb.setLinvel(new V(5,0,0),true);
  step();fired(60);
  assert.equal(seen('cannon',aligned).length,1);
  assert.ok(crossing.debris.length===1&&crossing.vel.z<-10,'ballistic lead and pitch compensation');

  clear();
  const cannon=add(gun('cannon'),new V(),true);
  const block=add([...target,part('frame',1,0,0)],new V(0,0,-12),true);
  fired();assert.ok(cannon.vel.z>10);near(cannon.mass*cannon.vel.z,240,.1);
  const shell=arena.projectiles[0];near(shell.v.z,-78);
  step(7);assert.ok(shell.p.y<100&&shell.v.y<0);near(shell.v.y,-8*STEP*GRAVITY);
  step(14);
  assert.equal(seen('explosion').length,1);assert.equal(block.debris.length,1);
  assert.ok(block.nodes[1].hp<120&&block.vel.z<-10&&block.vel.y>1);
  assert.equal(seen('destroy').length,1);

  clear();
  const burner=add(gun('flame'));
  const cluster=add([...target,part('frame',-1,0,0),part('frame',1,0,0),part('frame',2,0,0)],new V(0,0,-14));
  const distant=add(target,new V(5,0,-28));
  fired(60);
  assert.equal(cluster.nodes.filter(n=>n.damage>0).length,3);
  near(cluster.nodes[1].hp,160-55/2);near(distant.nodes[1].hp,160);near(burner.charge,104);

  // Equal horizontal momentum on the same hard surface. Measure lateral
  // velocity, not just the coefficient reported by the wheel.
  const slab=arena.world.createCollider(R.ColliderDesc.cuboid(45,1,45).setTranslation(0,98,0));
  function slide(freeze){
    clear();
    add(gun('frost'),new V(0,0,14));
    const c=add(PRESETS[0].parts,new V(),true);
    c.rb.setGravityScale(1,true);c.fragile=false;
    step(100);
    const grip=c.tires[0].grip;
    if(freeze){
      fired();near(c.frostTime,2.5);assert.equal(seen('frozen').length,1);
      assert.equal(c.integrity,1);
    }
    c.rb.setLinvel(new V(8,0,0),true);c.read();step(18);
    near(c.tires[0].grip,grip*(freeze?.38:1));
    const sliding=c.vel.x;
    step(281);if(freeze)assert.ok(c.frostTime>0);
    step();near(c.frostTime,0);near(c.tires[0].grip,grip);
    return sliding;
  }
  const dry=slide(false),icy=slide(true);
  assert.ok(icy>dry+1.5,`frost ${icy} vs dry ${dry}`);
  arena.world.removeCollider(slab,true);
  console.log('Beam obstruction, shield, ballistic recoil + splash, flame cap, frost 2.5 s · dry/ice lateral m/s',dry.toFixed(2),icy.toFixed(2));

  clear();
  const launcher=add(gun('missile','fire_90'));
  const moving=add(target,new V(4,0,-27),true);
  moving.rb.setLinvel(new V(5,0,0),true);moving.read();
  step();fired();assert.equal(launcher.lock.car,moving);
  const rocket=arena.projectiles[0],initial=rocket.v.clone();
  near(initial.length(),58);step(12);
  assert.ok(rocket.v.x>initial.x+4);assert.ok(initial.angleTo(rocket.v)<=12*STEP*2.4+1e-6);
  step(60);assert.equal(seen('explosion').length,1);
  assert.ok(moving.integrity<.5&&moving.vel.z<-5);
  console.log('Missile bent toward moving target, limited to 2.4 rad/s, detonated OK');

  clear();
  const shooter=add(gun('beam'));
  const cells=add([seat,part('battery',0,0,0)],new V(0,0,-14));
  fired(240);assert.equal(cells.maxEnergy,120);assert.equal(seen('battery_break',cells).length,1);
  assert.equal(seen('destroy',shooter).length,1);
  clear();
  const sniper=add([...gun('beam'),...packs]);
  const turret=add([seat,part('fire_90',0,0,0),part('beam',1,0,0)],new V(0,0,-15));
  const offAxis=add(target,new V(7,4,-32));
  drivers[1].input={fire:true};
  step(20);assert.equal(turret.lock.car,offAxis);
  assert.ok(Math.abs(turret.guns[0].aimYaw)>.1&&turret.guns[0].aimPitch>.1);
  const joint=makeCar(turret.plan);
  turret.sync(joint,STEP);
  assert.ok(joint.children[2].position.distanceTo(turret.guns[0].base)>.1);
  near(joint.children[2].userData.muzzle.getWorldPosition(new V()).distanceTo(turret.guns[0].tip),0);
  disposeTree(joint);
  turret.powers.energy=arena.time+5;
  fired(294);assert.equal(turret.heads.length,0);assert.equal(turret.lock,null);
  assert.equal(turret.guns.length,1);near(turret.guns[0].direction.z,-1);
  near(turret.guns[0].aimYaw,0);near(turret.guns[0].aimPitch,0);
  assert.equal(seen('destroy',sniper).length,1);
  sniper.rb.setTranslation(origin.clone().add(new V(1,0,0)),true);sniper.read();
  fired(240);assert.equal(turret.weapons,0);assert.equal(turret.guns.length,0);
  assert.equal(turret.firing,false);assert.equal(seen('destroy',sniper).length,2);
  clear();
  const armour=add([...target,part('bumper',1,0,0)]);
  armour.applyWeaponDamage(armour.nodes[1],100,null,null,'beam');
  near(armour.nodes[1].hp,102);near(armour.nodes[2].hp,280);
  armour.applyWeaponDamage(armour.nodes[2],100,null,null,'cannon');near(armour.nodes[2].hp,228);
  console.log('Battery loss, destroyed FCS → fixed fire, armour split OK');

  const model=PRESETS[6],m=measure(model.parts);
  assert.equal(model.name,'左纳乌武装战车');
  assert.ok(validPlan(model.parts)&&connected(model.parts)&&roadworthy(model.parts));
  assert.ok(Math.abs(m.frontWeightRatio-.5)<.05&&Math.abs(m.center.x)<.05&&m.cruiseSeconds>30);
  assert.deepEqual([m.fireWatts,m.pulseCost,m.maxEnergy,m.weapons],[70,48,440,2]);near(m.fireSeconds,4.22,.02);
  clear();
  const tank=add(model.parts);
  const dummy=add([...target,part('frame',1,0,0)],new V(0,1,-15));
  const mesh=makeCar(model.parts);
  step();fired(60);tank.sync(mesh,STEP);
  assert.ok(dummy.debris.length&&seen('destroy',tank).length);
  disposeTree(mesh);
  clear();
  const display=[seat,...[...heads,...guns].map((type,i)=>part(type,i%4-2,0,-Math.floor(i/4)))];
  const arms=add(display),rig=makeCar(display);
  new Scene().add(rig);fired();arms.sync(rig,STEP);
  for(const n of [...arms.heads,...arms.guns]){
    const o=rig.children[n.index],a=o.userData;
    assert.ok(a.turret&&a.barrel&&a.muzzle&&a.core);
    assert.ok(Number.isFinite(new Box3().setFromObject(o).getSize(new V()).length()));
  }
  disposeTree(rig);clear();
}finally{arena.free();}

// Shoot actual course objects, including the normal race scoring path.
for(const map of ['coast','parkour','trials']){
  const race=new Race(gun('cannon','fire_90'),map,true,'balanced',false,34);
  try{
    const {arena:a,car:c}=race,box=map==='coast';
    const prop=box?a.crates[0]:a.extras.find(o=>o.kind==='brick');
    const p=new V().copy(box?prop.rb.translation():prop.col.translation());
    const axis=box?new V(0,0,-1):prop.f;
    c.rb.setTranslation(p.clone().addScaledVector(axis,-7),true);
    c.rb.setRotation(new Q().setFromUnitVectors(new V(0,0,-1),axis),true);
    c.rb.lockTranslations(true,true);c.rb.lockRotations(true,true);c.read();
    race.tick({});race.tick({fire:true});
    assert.equal(c.lock?.prop===prop,true,map+' prop lock');
    for(let i=0;i<20;i++)race.tick({});
    if(box)assert.ok(prop.hit&&!prop.rb.isEnabled()&&race.score===50);
    else assert.ok(prop.blocks.length===12&&!prop.col.isEnabled()&&race.score===150);
  }finally{race.free();}
}
console.log('Weapon preset, Three.js makeCar/sync, live crate and both brick courses with scores OK');

// Shoot a real rival's rearmost attachment with a fixed gun. Results must
// reach the race scoreboard exactly once per piece of flying debris.
{
  const scored=new Race(gun('cannon'),'coast',true,'balanced',true,231);
  try{
    const opponent=scored.bots[0].car;
    const rear=opponent.nodes.filter(n=>n.p.type==='thruster').sort((a,b)=>b.base.z-a.base.z)[0];
    for(const c of [scored.car,opponent]){
      c.rb.lockTranslations(true,true);c.rb.lockRotations(true,true);
      c.rb.setRotation(new Q(),true);c.rb.setTranslation(c===scored.car?origin:
        origin.clone().add(new V(0,0,-11)).sub(rear.base),true);c.read();
    }
    scored.tick({fire:true});
    for(let i=0;i<24;i++)scored.tick({});
    assert.ok(opponent.debris.length>0);
    assert.equal(scored.score,100*opponent.debris.length);
    console.log('Rival parts destroyed / score',opponent.debris.length,scored.score);
  }finally{scored.free();}
}

let armed=0;
const types=new Set(),seenGuns=new Set();
for(let i=0;i<1200;i++){
  const {parts,type}=randomCar(i);
  assert.ok(roadworthy(parts));
  const m=measure(parts);
  if(!m.weapons)continue;
  armed++;types.add(type);seenGuns.add(parts.find(p=>PARTS[p.type].weapon).type);
  assert.deepEqual([m.batteries,m.angles.length,m.weapons],[2,1,1]);
}
assert.ok(armed>=360&&armed<=420,`armed ${armed}/1200`);
assert.equal(types.size,6);assert.equal(seenGuns.size,5);
console.log('Armed random cars',armed,'/1200, all six chassis and five weapons');

const race=new Race(PRESETS[6].parts,'coast',true,'balanced',true,231);
try{
  const bot=race.bots.find(b=>b.car.weapons),c=bot.car,h=c.heads[0];
  for(const b of race.bots)if(b!==bot)b.car.rb.setEnabled(false);
  for(const car of [race.car,c]){
    car.rb.lockTranslations(true,true);car.rb.lockRotations(true,true);
    car.rb.setRotation(new Q(),true);car.rb.setTranslation(origin,true);car.read();
  }
  const position=(x,z)=>{
    race.car.rb.setTranslation(h.world.clone().add(new V(x,0,z)),true);
    simulate(race.arena,[{car:c},{car:race.car}]);
  };
  race.time=5;
  position(12,8);assert.equal(tacticalFire(bot,race),false);
  position(0,-70);assert.equal(tacticalFire(bot,race),false);
  position(0,-16);assert.ok(acquire(c,h,[race.car]));
  c.energy=.45;assert.equal(tacticalFire(bot,race),false);c.energy=1;
  const cycles=[];let last=false;
  for(let i=0;i<700;i++){
    const trigger=tacticalFire(bot,race);
    if(trigger!==last){cycles.push(i*STEP);last=trigger;}
    race.time+=STEP;
    simulate(race.arena,[{car:c,input:{fire:trigger}},{car:race.car}]);
  }
  assert.ok(cycles.length>=3);
  assert.ok(cycles[1]>=.7&&cycles[1]<=1.1+STEP);
  assert.ok(cycles[2]-cycles[1]>=2.4&&cycles[2]-cycles[1]<=3.6+STEP);
  const rival=race.bots.find(b=>b!==bot).car;
  race.car.rb.setEnabled(false);rival.rb.setEnabled(true);
  rival.rb.setTranslation(h.world.clone().add(new V(0,0,-18)),true);rival.read();
  c.energy=1;race.time+=4;
  simulate(race.arena,[{car:c},{car:rival}]);
  assert.ok(tacticalFire(bot,race));
  simulate(race.arena,[{car:c,input:{fire:true}},{car:rival}]);
  assert.ok(c.lock?.car===rival,'AI can engage another active rival');
  console.log('AI range, cone, reserve and burst transitions',cycles.map(x=>x.toFixed(2)));
}finally{race.free();}
console.log('V10 weapons OK at 120 Hz');
