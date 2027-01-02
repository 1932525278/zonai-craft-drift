// Node 24, the production Rapier arena and fixed-step driver. No renderer,
// substituted collision results, timers or synthetic damage callbacks.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion as Q,Scene,Box3} from '../vendor/three.module.min.js';
import {Arena,STEP,GRAVITY} from '../src/arena.js';
import {Vehicle,simulate,measure} from '../src/physics.js';
import {PARTS,PART_KEYS,makeCar,disposeTree,validPlan,Y,aimForward,AIM_PITCH,PITCH,facingText} from '../src/parts.js';
import {part,PRESETS} from '../src/presets.js';
import {randomCar,connected,roadworthy} from '../src/randomizer.js';
import {Builder} from '../src/builder.js';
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
  // answers here. The diagonal reaches the yaw stop at tan(a) / √2 = tan(yaw).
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
    const diagonal=Math.atan(Math.SQRT2*Math.tan(half*Math.PI/180))*180/Math.PI;
    for(const [axis,limit] of [[Y,half],[new V(1,0,0),[45,70,85][i]],[new V(1,1,0).normalize(),diagonal]])for(const sign of [-1,1]){
      check(sign*(limit-.05),axis,34,true);
      check(sign*(limit+.05),axis,34,false);
    }
    check(0,Y,range-.02,true);check(0,Y,range+.02,false);check(0,Y,2,false);
    check(half*.7,Y,30,true);
    assert.ok(Math.abs(c.heads[0].aimYaw)<=PARTS[key].turnRate*STEP+1e-5);
    t.far=true;fired();assert.equal(c.lock,null);
    t.far=false;t.rb.setEnabled(false);fired();assert.equal(c.lock,null);
    step(45);near(c.heads[0].aimYaw,0);near(c.heads[0].aimPitch,0);
  }
  console.log('3D FCS ±15/45/90° · yaw, elevation, bank, diagonal, range, inactive targets OK');

  // Independent reference axes, so the model, cone and physics cannot all
  // pass by sharing the same sign or rotation-order mistake.
  const forward=new V(0,0,-1);
  function axis(rot,pitch){
    const [x,z]=[[0,-1],[1,0],[0,1],[-1,0]][rot];
    return pitch===2?Y.clone():new V(x,[0,1,0,-1][pitch],z).normalize();
  }
  const along=(actual,expected)=>near(actual.distanceTo(expected),0,2e-5);
  const look=o=>forward.clone().applyQuaternion(o.getWorldQuaternion(new Q()));
  const pose=(car,n,model)=>{
    car.sync(model,STEP);
    const {barrel,muzzle}=model.children[n.index].userData;
    along(look(barrel),n.direction);
    along(muzzle.getWorldPosition(new V()),n.tip);
  };
  assert.deepEqual(AIM_PITCH,['水平平射','斜上 45°','垂直朝上','斜下 45°']);
  assert.deepEqual(PITCH,['水平后喷','垂直下喷','斜下 45°','向前倒喷']);
  const workshop=new Builder(new Scene(),null,new EventTarget(),[seat],()=>{},()=>{});
  workshop.root.visible=true;workshop.car=makeCar([seat]);
  workshop.action('pitch');
  assert.equal(workshop.type,'thruster');assert.equal(workshop.pitch,1);
  for(const type of [...heads,...guns]){
    workshop.action('part',type);
    for(let rot=0;rot<4;rot++){
      for(let pitch=0;pitch<4;pitch++){
        const p=workshop.placement(),dir=axis(rot,pitch);
        assert.deepEqual(p,part(type,0,0,0,rot,pitch));
        assert.equal(facingText(p),['前','右','后','左'][rot]+' · '+AIM_PITCH[pitch]);
        along(aimForward(p),dir);along(look(workshop.ghost.userData.barrel),dir);
        along(Y.clone().applyQuaternion(workshop.cursor.quaternion),dir);
        assert.ok(workshop.cursor.visible);
        assert.ok(workshop.cone.visible);
        along(look(workshop.cone),dir);
        workshop.action('pitch');
      }
      workshop.action('right');
    }
  }
  workshop.action('part','frame');
  workshop.coverage(part('fire_90',1,1,-2,3,3));
  along(look(workshop.cone),axis(3,3));
  along(Y.clone().applyQuaternion(workshop.cursor.quaternion),axis(3,3));
  workshop.action('part','thruster');
  assert.equal(workshop.placement().pitch,1);
  workshop.leave();disposeTree(workshop.root);
  console.log('Workshop · 8 attachments × 16 orientations, hover and independent thruster state OK');

  for(const type of heads)for(let rot=0;rot<4;rot++)for(let pitch=0;pitch<4;pitch++){
    clear();
    const c=add([seat,part(type,0,0,0,rot,pitch)],new V(),false,bank);
    const dir=axis(rot,pitch).applyQuaternion(bank);
    const wrong=add([part('seat',0,0,0)],dir.clone().multiplyScalar(-8));
    const t=add([part('seat',0,0,0)],dir.clone().multiplyScalar(25));
    step();fired();
    assert.ok(c.lock?.car===t,type+' '+rot+'/'+pitch);
    t.far=true;fired();
    assert.equal(c.lock,null);
    // A nearer horizontal contact outside a tilted cone must not be used.
    if(type!=='fire_180'){
      const outside=pitch?axis(rot,0).applyAxisAngle(Y,Math.PI/3):axis((rot+1)%4,0);
      wrong.rb.setTranslation(outside.applyQuaternion(bank).multiplyScalar(17).add(origin),true);
      wrong.read();step();fired();assert.equal(c.lock,null);
    }
  }
  // Centerline and distinct off-axis contacts, with the entire car banked.
  for(const [rot,pitch] of [[2,0],[1,1],[3,2],[0,3]]){
    clear();
    const c=add([seat,part('fire_30',0,0,0,rot,pitch),part('beam',1,0,0,rot,pitch)],new V(),false,bank);
    const dir=axis(rot,pitch).applyQuaternion(bank);
    const offset=new V(2,0,0).applyAxisAngle(Y,-rot*Math.PI/2).applyQuaternion(bank);
    const t=add([part('seat',0,0,0)],dir.multiplyScalar(20).add(offset));
    step();fired(40);
    const rig=makeCar(c.plan),n=c.guns[0];
    assert.ok(n.lock?.car===t&&n.stream.hit);
    pose(c,n,rig);
    along(look(rig.children[1].userData.barrel),t.origin.clone().sub(c.heads[0].world).normalize());
    along(n.direction,t.origin.clone().sub(n.tip).normalize());
    disposeTree(rig);
  }
  console.log('48 banked search cones, rear, flanks, elevated and downward tracking OK');

  for(const type of guns)for(const [rot,pitch] of [[2,0],[2,1],[1,2],[3,3]]){
    clear();
    const c=add([seat,part(type,0,0,0,rot,pitch)],new V(),false,bank);
    const rig=makeCar(c.plan),n=c.guns[0],dir=axis(rot,pitch).applyQuaternion(bank);
    step();fired();
    assert.ok(!n.mount&&!n.lock&&n.firing);
    along(n.direction,dir);pose(c,n,rig);
    if(n.stream){
      along(n.stream.dir,dir);along(n.stream.p,n.tip);
    }else{
      const shot=arena.projectiles.find(s=>s.owner===c);
      assert.equal(shot.kind,type);
      along(shot.p.clone().addScaledVector(shot.v,-STEP),n.tip);
      const launch=shot.v.clone();
      if(type==='cannon')launch.y+=GRAVITY*STEP;
      along(launch,dir.multiplyScalar(PARTS[type].speed));
      if(type==='missile'){
        const port=n.port;
        fired(Math.round(PARTS.missile.cooldown/STEP));
        assert.equal(n.port,-port);pose(c,n,rig);
      }
    }
    disposeTree(rig);
  }
  console.log('All five fixed trajectories, recoil, both launcher ports and muzzle transforms OK');

  clear();
  const dual=add([seat,part('battery',0,0,0),part('fire_30',0,0,-1),part('fire_90',0,0,1,2),
    part('beam',-1,0,-1,1),part('beam',1,0,1,2),part('beam',-2,0,-1),
    part('beam',2,0,1,2)]);
  const fore=add(target,new V(1,0,-23)),aft=add(target,new V(-1,0,14));
  step();fired(48);
  const [bow,stern]=dual.heads;
  const [bowGun,sternGun,leftGun,rightGun]=dual.guns;
  assert.ok(bow.lock?.car===fore&&stern.lock?.car===aft&&dual.lock.car===aft);
  assert.ok(bowGun.mount===bow&&sternGun.mount===stern&&!leftGun.mount&&!rightGun.mount);
  assert.ok(fore.integrity<1&&aft.integrity<1);
  assert.ok(!bowGun.lock&&!bowGun.firing&&!bowGun.stream); // mounted sideways, outside ±45°
  assert.ok(leftGun.lock===bow.lock&&leftGun.stream.hit&&leftGun.direction.z<-.9);
  for(const n of [sternGun,rightGun])assert.ok(n.lock===stern.lock&&n.stream.hit&&n.direction.z>.9);
  fore.far=true;fired(40);
  assert.ok(!bow.lock&&!bowGun.lock&&!leftGun.lock&&rightGun.lock?.car===aft);
  along(bowGun.direction,axis(1,0));along(leftGun.direction,axis(0,0));
  dual.applyWeaponDamage(bow,bow.hp,null,null,'beam');fired();
  for(const n of [leftGun,bowGun]){
    assert.deepEqual(n.controllers,[stern]);
    assert.ok(!n.lock&&!n.firing&&!n.stream);
  }
  dual.applyWeaponDamage(stern,stern.hp,null,null,'beam');fired();
  for(const n of dual.guns){assert.ok(!n.lock);along(n.direction,axis(n.p.rot,n.p.pitch));}

  clear();
  const reversed=add([seat,part('fire_30',0,0,0,2),part('missile',1,0,0)]);
  const behind=add(target,new V(0,0,22));
  step();fired();
  assert.ok(reversed.heads[0].lock?.car===behind&&!reversed.guns[0].lock&&!reversed.guns[0].firing);
  fired(55);
  assert.equal(seen('missile',reversed).length,0);
  assert.ok(!arena.projectiles.some(s=>s.owner===reversed));
  along(reversed.guns[0].direction,axis(0,0));

  clear();
  const vertical=add([seat,part('fire_30',0,0,-1,0,1),part('fire_30',0,0,1,0,3),
    part('beam',2,0,0,0,1),part('beam',-2,0,0,0,3)]);
  const above=add(target,new V(0,17,-18)),below=add([part('seat',1,0,0),target[1]],new V(0,-12,-11));
  step();fired(24);
  assert.ok(vertical.guns[0].lock?.car===above&&vertical.guns[1].lock?.car===below);
  assert.ok(above.integrity<1&&below.integrity<1);
  console.log('Simultaneous front/rear and up/down locks, adjacent priority, sensor loss and relinking OK');

  for(const [i,key] of [...heads,...guns].entries()){
    clear();
    const c=add([seat,part(key,0,0,0)]);
    step(120);near(c.charge,120);assert.equal(c.powerW,0);assert.equal(c.weaponW,0);
    const watts=[12,28,52,36,0,34,28,0][i],cost=[0,0,0,0,34,0,0,54][i];
    fired(60);near(c.charge,120-watts*.5-cost);near(c.powerW,-watts);
    if(cost){
      const ticks=Math.round(PARTS[key].cooldown/STEP);
      fired(ticks-60);assert.equal(seen(key).length,1);
      fired();assert.equal(seen(key).length,2);near(c.charge,120-2*cost);
      if(key==='cannon'){
        fired(ticks);assert.equal(seen(key).length,3);near(c.charge,120-3*cost);
      }
      fired(ticks+120);assert.equal(seen('low_energy').length,1);
    }
    step();near(c.weaponW,0);near(c.powerW,0);
  }
  const twin=[seat,part('fire_90',0,0,0),part('beam',-1,0,0),part('beam',1,0,0)];
  const packs=[part('battery',0,0,1),part('battery',0,0,2)];
  for(const extra of [[],packs]){
    clear();const car=add([...twin,...extra]);
    // An enduring contact keeps both gated beams at their rated draw.
    add(target,new V(0,0,-18)).fragile=false;step();
    const seconds=car.maxEnergy/100;
    near(car.fireSeconds,seconds);
    fired(Math.ceil(seconds/STEP)-1);assert.ok(car.powered);
    fired();assert.ok(car.depleted);assert.equal(seen('depleted').length,1);
    fired(239);assert.ok(car.depleted&&!car.firing&&!car.lock);
    fired();near(car.energy,.25);assert.ok(car.powered);
    fired();near(car.powerW,-100);
  }
  clear();
  const infinite=add([...gun('cannon','fire_180'),part('beam',1,0,0),part('missile',-1,0,0)]);
  add(target,new V(0,0,-18)).fragile=false;step();
  infinite.powers.energy=arena.time+10;
  fired(600);near(infinite.charge,120);near(infinite.powerW,0);
  assert.equal(seen('cannon').length,3);assert.equal(seen('missile').length,3);
  console.log('8 standby loads, exact W and Wh, burst intervals, brownout + 2 s restart, unlimited power OK');

  clear();
  const laser=add(gun('beam')),victim=add(target,new V(0,0,-18));
  fired();near(victim.nodes[1].hp,160-34*STEP);
  fired(59);near(victim.nodes[1].hp,143);
  const wall=arena.world.createCollider(R.ColliderDesc.cuboid(3,3,.1).setTranslation(0,100,-9));
  fired(60);near(victim.nodes[1].hp,143);near(laser.guns[0].stream.end.z,-8.9);
  arena.world.removeCollider(wall,true);
  victim.powers.shield=arena.time+1;fired(30);near(victim.nodes[1].hp,143);
  assert.ok(seen('shield_hit').length>0);

  clear();
  const linked=add([seat,part('fire_30',0,0,-1),part('fire_90',1,0,0),part('beam',0,0,1)]);
  const flank=add(target,new V(-8,4,-16));
  step();fired(120);
  assert.ok(!linked.guns[0].mount&&!linked.heads[0].lock);
  assert.equal(linked.lock.angle,90);assert.ok(flank.integrity<.9);
  assert.equal(seen('lock',linked).length,1);
  step(30);near(linked.guns[0].aimPitch,0);near(linked.guns[0].aimYaw,0);

  clear();
  const aligned=add(gun('cannon','fire_90'));
  const crossing=add(target,new V(9,3,-24),true);
  crossing.rb.setLinvel(new V(5,0,0),true);
  step();fired(90);
  assert.equal(seen('cannon',aligned).length,1);
  assert.ok(crossing.debris.length===1&&crossing.vel.z<-10,'ballistic lead and pitch compensation');

  clear();
  const cannon=add(gun('cannon'),new V(),true);
  // Keep the unassisted 54 m/s shell inside the frame's .32 m half-height.
  const block=add([...target,part('frame',1,0,0)],new V(0,0,-10),true);
  fired();assert.ok(cannon.vel.z>10);near(cannon.mass*cannon.vel.z,460,.3); // one tick of quadratic drag
  const shell=arena.projectiles[0];near(shell.v.z,-54);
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
  near(cluster.nodes[1].hp,160-64/2);near(distant.nodes[1].hp,160);near(burner.charge,103);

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
      fired();near(c.frostTime,3);assert.equal(seen('frozen').length,1);
      assert.equal(c.integrity,1);
    }
    c.rb.setLinvel(new V(8,0,0),true);c.read();step(18);
    near(c.tires[0].grip,grip*(freeze?.36:1));
    const sliding=c.vel.x;
    step(341);if(freeze)assert.ok(c.frostTime>0);
    step();near(c.frostTime,0);near(c.tires[0].grip,grip);
    return sliding;
  }
  const dry=slide(false),icy=slide(true);
  assert.ok(icy>dry+1.5,`frost ${icy} vs dry ${dry}`);
  arena.world.removeCollider(slab,true);
  console.log('Beam obstruction, shield, ballistic recoil + splash, flame cap, frost 3 s · dry/ice lateral m/s',dry.toFixed(2),icy.toFixed(2));

  clear();
  const launcher=add(gun('missile','fire_90'));
  const moving=add(target,new V(4,0,-27),true);
  moving.rb.setLinvel(new V(5,0,0),true);moving.read();
  step();fired();assert.equal(launcher.lock.car,moving);
  const rocket=arena.projectiles[0],initial=rocket.v.clone();
  near(initial.length(),52);step(12);
  assert.ok(rocket.v.x>initial.x+4);assert.ok(initial.angleTo(rocket.v)<=12*STEP*2.5+1e-6);
  step(60);assert.equal(seen('explosion').length,1);
  assert.ok(moving.integrity<.5&&moving.vel.z<-5);
  console.log('Missile bent toward moving target, limited to 2.5 rad/s, detonated OK');

  clear();
  // 135 HP now takes almost four seconds, longer than a stock 120 Wh seat.
  const shooter=add([...gun('beam'),packs[0]]);
  const cells=add([seat,part('battery',0,0,0)],new V(0,0,-14));
  fired(480);assert.equal(cells.maxEnergy,120);assert.equal(seen('battery_break',cells).length,1);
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
  fired(588);assert.equal(turret.heads.length,0);assert.equal(turret.lock,null);
  assert.equal(turret.guns.length,1);near(turret.guns[0].direction.z,-1);
  near(turret.guns[0].aimYaw,0);near(turret.guns[0].aimPitch,0);
  assert.equal(seen('destroy',sniper).length,1);
  sniper.rb.setTranslation(origin.clone().add(new V(1,0,0)),true);sniper.read();
  fired(480);assert.equal(turret.weapons,0);assert.equal(turret.guns.length,0);
  assert.equal(turret.firing,false);assert.equal(seen('destroy',sniper).length,2);
  clear();
  const armour=add([...target,part('bumper',1,0,0)]);
  armour.applyWeaponDamage(armour.nodes[1],100,null,null,'beam');
  near(armour.nodes[1].hp,102);near(armour.nodes[2].hp,280);
  armour.applyWeaponDamage(armour.nodes[2],100,null,null,'cannon');near(armour.nodes[2].hp,228);
  console.log('Battery loss, destroyed FCS → fixed fire, armour split OK');

  assert.equal(PRESETS.length,7);
  const expected=[
    [['fire_30','beam'],0,0],
    [['fire_90','frost'],2,0],
    [['fire_90','flame','cannon'],0,0],
    [['fire_90','missile'],0,3],
    [['fire_30','beam'],0,0],
    [['fire_30','beam'],0,0],
    [['fire_90','beam','cannon'],0,0]
  ];
  const arsenal=new Set();
  for(const [i,{name,parts}] of PRESETS.entries()){
    const stats=measure(parts),[types,rot,pitch]=expected[i];
    assert.ok(validPlan(parts)&&connected(parts),name);
    assert.ok(Math.abs(stats.center.x)<.05&&Math.abs(stats.frontWeightRatio-.5)<.1&&!stats.highPower,name);
    assert.equal(stats.batteries,[2,1,2,1,1,1,3][i]);
    if(i===3)assert.ok(stats.lift>stats.mass*GRAVITY&&stats.lift===900);
    else assert.ok(roadworthy(parts),name);
    assert.ok(stats.fireSeconds>3&&stats.cruiseSeconds>14);
    const arms=parts.filter(p=>PARTS[p.type].fcs||PARTS[p.type].weapon);
    const layout=types.map(t=>[t,rot,pitch]);
    if(i===6)layout.push(['fire_180',2,0],['missile',2,0]);
    assert.deepEqual(arms.map(p=>[p.type,p.rot,p.pitch]).sort(),layout.sort(),name);
    for(const p of arms)arsenal.add(p.type);
    clear();
    const c=add(parts);
    for(const n of c.guns){
      assert.equal(n.controllers.length,1);
      along(aimForward(n.controllers[0].p),aimForward(n.p));
    }
  }
  assert.deepEqual(arsenal,new Set([...heads,...guns]));
  assert.equal(Math.max(...PRESETS.map(p=>measure(p.parts).mass)),measure(PRESETS[2].parts).mass);
  console.log('7 connected presets · exact loadouts, balance, battery life, lift and sensor assignment OK');

  const model=PRESETS[6],m=measure(model.parts);
  assert.equal(model.name,'左纳乌武装战车');
  assert.ok(validPlan(model.parts)&&connected(model.parts)&&roadworthy(model.parts));
  assert.ok(Math.abs(m.frontWeightRatio-.5)<.05&&Math.abs(m.center.x)<.05&&m.cruiseSeconds>30);
  assert.deepEqual([m.fireWatts,m.pulseCost,m.maxEnergy,m.weapons],[116,88,600,3]);near(m.fireSeconds,3.63,.02);
  clear();
  const tank=add(model.parts);
  const dummy=add([...target,part('frame',1,0,0)],new V(0,1,-15));
  const pursuer=add(target,new V(0,1,21));
  const mesh=makeCar(model.parts);
  step();fired();
  assert.ok(node(tank,'missile').lock?.car===pursuer&&node(tank,'beam').lock?.car===dummy);
  assert.ok(arena.projectiles.some(s=>s.owner===tank&&s.kind==='missile'&&s.v.z>0));
  fired(59);tank.sync(mesh,STEP);
  assert.ok(pursuer.integrity<1);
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

let armed=0,pairs=0;
const types=new Set(),seenGuns=new Set(),sectors=new Set(),packsSeen=new Set(),seenHeads=new Set();
for(let i=0;i<1200;i++){
  const {parts,type}=randomCar(i);
  assert.ok(roadworthy(parts),'roadworthiness seed '+i);
  const m=measure(parts);
  assert.ok(Math.abs(m.center.x)<.05&&!m.weightAdvice&&m.loadRating!=='过载触底');
  if(!m.weapons)continue;
  armed++;types.add(type);packsSeen.add(m.batteries);
  const sensors=parts.filter(p=>PARTS[p.type].fcs),load=parts.filter(p=>PARTS[p.type].weapon);
  assert.ok(sensors.length&&m.batteries>=2&&m.batteries<=3);
  for(const h of sensors){
    seenHeads.add(h.type);sectors.add(h.rot+'/'+h.pitch);
    if(h.pitch===3)assert.ok(type===3||type===5);
    if(h.rot===2)assert.ok(h.z>0&&h.type==='fire_90');
    if(h.type==='fire_180')assert.ok(h.y>=2);
  }
  for(const p of load){
    seenGuns.add(p.type);
    assert.ok(sensors.some(h=>h.rot===p.rot&&h.pitch===p.pitch&&
      Math.abs(h.x-p.x)+Math.abs(h.y-p.y)+Math.abs(h.z-p.z)===1));
  }
  if(m.weapons===2){
    const [a,b]=load;
    assert.ok(a.x!==0&&a.x===-b.x&&a.z===b.z&&a.y===b.y&&a.type===b.type);
    assert.equal(m.batteries,3);
    if(a.rot===0){assert.equal(sensors[0].x,0);pairs++;}
    else assert.deepEqual([a.rot,b.rot],[3,1]);
  }
}
assert.ok(armed>=720&&armed<=840,`armed ${armed}/1200`);
assert.equal(types.size,6);assert.deepEqual(seenGuns,new Set(guns));assert.deepEqual(seenHeads,new Set(heads));
assert.deepEqual(packsSeen,new Set([2,3]));
assert.ok(pairs>0);
for(const direction of ['0/0','2/0','1/0','3/0','0/3'])assert.ok(sectors.has(direction));
console.log('Armed random cars',armed,'/1200, all six chassis, five weapons, five directions, paired forward guns',pairs);

// Longer runs exercise the standard fallback and include the glider and
// tower seeds that exhausted the old generator's rejection budget.
let armedTotal=armed;
for(let seed=1200;seed<20000;seed++){
  const {parts}=randomCar(seed),m=measure(parts);
  assert.ok(roadworthy(parts)&&!m.weightAdvice&&m.loadRating!=='过载触底','seed '+seed);
  if(m.weapons)armedTotal++;
  if(seed%100===0)assert.deepEqual(randomCar(seed).parts,parts);
}
assert.ok(armedTotal>=12000&&armedTotal<=14000);
console.log('20,000 roadworthy layouts, no weight warnings, armed',armedTotal);

const race=new Race(PRESETS[6].parts,'coast',true,'balanced',true,231);
try{
  const bot=race.bots.find(b=>b.car.heads.some(h=>!h.p.rot&&!h.p.pitch)),c=bot.car,h=c.heads[0];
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
  position(0,-93);assert.equal(tacticalFire(bot,race),false);
  position(0,-16);assert.ok(acquire(c,h,[race.car]));
  c.energy=.26;assert.equal(tacticalFire(bot,race),false);c.energy=1;
  const cycles=[];let last=false;
  for(let i=0;i<700;i++){
    const trigger=tacticalFire(bot,race);
    if(trigger!==last){cycles.push(i*STEP);last=trigger;}
    race.time+=STEP;
    simulate(race.arena,[{car:c,input:{fire:trigger}},{car:race.car}]);
  }
  assert.ok(cycles.length>=3);
  assert.ok(cycles[1]>=1.25&&cycles[1]<=1.85+STEP);
  assert.ok(cycles[2]-cycles[1]>=.85&&cycles[2]-cycles[1]<=1.45+STEP);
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
// The AI must use the gun's actual controller and range, even when a
// different head has a longer-range gun and a stronger global HUD lock.
for(const [rot,pitch] of [[2,0],[1,0],[3,0],[0,3]]){
  const plan=[seat,part('battery',0,0,0),part('fire_90',0,0,1,rot,pitch),part('frost',1,0,1,rot,pitch),
    part('fire_30',0,0,-1,0,2),part('beam',1,0,-1,0,2)];
  const test=new Race(plan,'coast',true,'balanced',false,231);
  try{
    const c=test.car,enemy=new Vehicle([rot%2?seat:part('seat',1,0,0),target[1]],test.arena);
    const bot={car:c,id:0},match={time:5,bots:[bot],car:enemy,seed:231};
    for(const v of [c,enemy]){
      v.rb.lockTranslations(true,true);v.rb.lockRotations(true,true);
      v.rb.setRotation(new Q(),true);v.rb.setTranslation(origin,true);v.read();
    }
    const dir=aimForward(c.heads[0].p);
    function trigger(d){
      enemy.rb.setTranslation(c.heads[0].world.clone().addScaledVector(dir,d),true);
      enemy.read();simulate(test.arena,[{car:c},{car:enemy}]);
      return tacticalFire(bot,match);
    }
    assert.equal(trigger(-15),false);assert.equal(trigger(36),false);assert.equal(trigger(14),true,'AI sensor '+rot+'/'+pitch);
    simulate(test.arena,[{car:c,input:{fire:bot.locks}},{car:enemy}]);
    assert.ok(c.guns[0].lock?.car===enemy&&enemy.frostTime>0);
    assert.ok(!c.guns[1].lock&&!c.guns[1].firing);
    near(c.weaponW,PARTS.fire_90.watts+PARTS.frost.watts);
  }finally{test.free();}
}
console.log('V10.1 directional weapons and AI OK at 120 Hz');
