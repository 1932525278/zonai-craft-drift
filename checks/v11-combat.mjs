// V11 acceptance uses the production Rapier solver, sensors, 3D models and race loop.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion as Q,Scene,PerspectiveCamera} from '../vendor/three.module.min.js';
import {Arena,STEP,GRAVITY} from '../src/arena.js';
import {Vehicle,simulate} from '../src/physics.js';
import {Race} from '../src/race.js';
import {AI_DIFFICULTIES,pacing,tacticalFire} from '../src/ai.js';
import {part,PRESETS} from '../src/presets.js';
import {PARTS,Y,makeCar,disposeTree} from '../src/parts.js';
import {Particles} from '../src/particles.js';
import {Builder} from '../src/builder.js';
import {acquire} from '../src/weapons.js';

const near=(x,y,eps=1e-5)=>assert.ok(Math.abs(x-y)<eps,x+' vs '+y);
const ordered=values=>values.forEach((v,i)=>assert.ok(v>(values[i-1]??0),values.join(' < ')));
const seat=part('seat',0,0,0),gun=type=>[part('seat',0,1,0),part(type,0,0,0)];
const origin=new V(0,100,0),at=(x,y,z)=>origin.clone().add(new V(x,y,z));
function place(c,p,fixed=true,q=new Q()){
  c.rb.setGravityScale(0,true);
  c.rb.setTranslation(p,true);c.rb.setRotation(q,true);
  c.rb.lockTranslations(fixed,true);c.rb.lockRotations(fixed,true);c.read();
}
const arena=new Arena('coast'),drivers=[],events=[];
function add(plan,pos=origin,fixed=true){
  const car=new Vehicle(plan,arena);
  place(car,pos,fixed);
  drivers.push({car,emit:(type,data)=>{
    assert.notEqual(type,'invalid');events.push({type,data,car});
  }});
  return car;
}
function step(count=1,fire=false){
  drivers[0].input={fire};
  for(let i=0;i<count;i++)simulate(arena,drivers);
}
function clear(){
  for(const {car} of drivers)car.dispose();
  drivers.length=events.length=0;
}
const seen=type=>events.filter(e=>e.type===type);

const expected={
  beam:{dps:34,range:120,recoil:12,shockwave:.25,watts:36},
  frost:{dps:16,range:34,halfRad:18*Math.PI/180,freeze:3,grip:.36,recoil:18,shockwave:.45,watts:28},
  flame:{dps:64,range:24,halfRad:20*Math.PI/180,recoil:48,shockwave:.7,watts:34},
  missile:{damage:105,splash:62,radius:3.6,range:110,speed:52,turnRate:2.5,recoil:210,shockwave:1.35,blast:260,cost:54,cooldown:1.8},
  cannon:{damage:195,splash:110,radius:5.8,range:92,speed:54,recoil:460,shockwave:2.4,blast:540,cost:34,cooldown:1.75}
};
for(const [type,stats] of Object.entries(expected))
  for(const [key,value] of Object.entries(stats))assert.equal(PARTS[type][key],value,type+'.'+key);
for(const field of ['splash','radius','blast'])assert.equal(PARTS.beam[field]??0,0);
assert.equal(Object.keys(PARTS).length,22);
assert.equal(PARTS.seat.hp,999);assert.equal(PARTS.seat.driverHp,150);

try{
  const speeds=[],fx=new Particles(new Scene()),camera=new PerspectiveCamera();
  for(const type of Object.keys(expected)){
    clear();fx.clear();
    const c=add(gun(type),origin,false),s=PARTS[type];
    add([seat],at(0,0,-9));
    step(1,true);
    speeds.push(c.vel.z);
    near(c.mass*c.vel.z,s.recoil*(s.dps?STEP:1),s.dps?.001:.3);
    assert.ok(Math.abs(c.omega.x)>0,'off-centre kick');
    if(s.speed){
      assert.equal(seen('muzzle').length,1);
      const shot=arena.projectiles[0];
      near(shot.v.z,-s.speed);near(shot.v.y,type==='cannon'?-GRAVITY*STEP:0);
      fx.muzzle(seen('muzzle')[0].data);
    }
    fx.combat({arena,car:c},camera,STEP);
    assert.equal(fx.combatMeshes.wave.count,1);
    assert.ok(fx.waves[0].axis.z<-.99);
    if(!s.speed){
      step(25,true);fx.combat({arena,car:c},camera,STEP);
      assert.ok(fx.waves.length>1,'periodic stream ripples');
    }
  }
  ordered(speeds);
  console.log('One-tick recoil m/s, beam → frost → flame → missile → cannon',speeds.map(v=>v.toFixed(4)));

  clear();
  const laser=add(gun('beam')),victim=add([seat],at(0,0,-119)),neighbor=add([seat],at(1.3,0,-119),false);
  step(60,true);
  near(victim.driverHp,133);near(neighbor.driverHp,150);near(neighbor.speed,0);
  assert.ok(laser.guns[0].stream.hit&&neighbor.lastCombatHit===-Infinity);
  place(victim,at(0,0,-122));step();step(1,true);
  assert.ok(!laser.guns[0].stream.hit);
  const pushes=[];
  for(const type of ['missile','cannon']){
    clear();fx.clear();
    const c=add(gun(type)),target=add([seat],at(0,0,-9));
    const close=add([seat],at(2,0,-9),false),outer=add([seat],at(4,0,-9),false);
    const outside=add([seat],at(6.5,0,-9),false);
    const crate=arena.crates[0].rb;
    crate.setTranslation(at(-2,0,-9),true);crate.setLinvel(new V(),true);crate.setGravityScale(0,true);
    const spare=add([seat,part('frame',0,1,0)],at(20,0,-9));
    spare.applyWeaponDamage(spare.nodes[1],200,null,null,'beam');
    const loose=spare.debris[0].rb;
    loose.setTranslation(at(0,2,-9),true);loose.setGravityScale(0,true);loose.setLinvel(new V(),true);
    step(1,true);
    for(let i=0;i<40&&!seen('explosion').length;i++)step();
    const blast=seen('explosion')[0].data;
    assert.equal(blast.radius,PARTS[type].radius);
    assert.equal(target.driverHp,0);assert.ok(target.driverDead);
    assert.equal(seen('driver_ko').length,1);assert.equal(seen('driver_ko')[0].data.killer,c);
    assert.ok(close.vel.x>5&&close.vel.y>0&&close.driverHp<150&&close.lastCombatHit===arena.time);
    assert.ok(crate.linvel().x< -3&&loose.linvel().y>3);
    pushes.push(close.vel.x);
    if(type==='cannon')assert.ok(outer.vel.x>5&&outer.vel.x<close.vel.x&&outer.driverHp>close.driverHp&&outer.driverHp<150);
    else near(outer.speed,0);
    near(outside.speed,0);near(outside.driverHp,150);
    fx.explosion(blast);fx.combat({arena,car:c},camera,STEP);
    assert.equal(fx.combatMeshes.wave.count,type==='cannon'?3:2);
    assert.ok(fx.waves[0].axis.angleTo(fx.waves[1].axis)>.5);
    fx.combat({arena,car:c},camera,1);
    assert.equal(fx.waves.length,0);
    crate.setTranslation(at(-30,0,0),true);
  }
  ordered(pushes);
  console.log('Blast Δvx at 2 m, missile / cannon',pushes.map(v=>v.toFixed(2)),'· loose debris, crate and 3D rings OK');

  // Guarding from the side leaves the optical path clear, isolating mitigation.
  function beamLoss(guards){
    clear();add(gun('beam'));
    const t=add([seat,...guards],at(0,0,-12));
    step(120,true);
    assert.ok(t.driverHitFlash>0);assert.equal(t.nodes[0].hp,999);
    return t.driverMaxHp-t.driverHp;
  }
  const frame=part('frame',1,0,0),bumper=part('bumper',-1,0,0);
  const losses=[[],[frame],[bumper],[frame,bumper]].map(beamLoss);
  near(losses[0],34);ordered([...losses].reverse());
  assert.ok(losses[2]<losses[0]*.6);
  clear();
  const guided=add([part('seat',0,1,0),part('fire_30',0,0,0),part('beam',0,0,1)]);
  const covered=add([seat,part('frame',0,0,1),part('battery',1,0,0)],at(0,0,-14));
  step();step(30,true);near(covered.driverHp,150);
  assert.equal(guided.lock.node.p.type,'frame');
  covered.applyWeaponDamage(covered.nodes[1],200,null,null,'cannon');
  step();step(30,true);
  assert.equal(guided.lock.node.p.type,'seat');assert.ok(covered.driverHp<150);
  const prior=covered.driverHp;covered.fragile=false;step(8,true);near(covered.driverHp,prior);
  covered.fragile=true;covered.powers.shield=arena.time+1;step(8,true);near(covered.driverHp,prior);
  for(const kind of ['flame','frost']){
    clear();add(gun(kind));
    const t=add([seat],at(0,0,-10));step(30,true);
    assert.ok(t.driverHp<150);
    if(kind==='frost'){
      near(t.frostTime,3);step(359);assert.ok(t.frostTime>0);step();near(t.frostTime,0);
    }
  }
  console.log('Driver damage per second, bare / frame / bumper / both',losses.map(v=>v.toFixed(2)));
  clear();add(gun('flame'));
  const group=[-3,-1,1,3].map(x=>add([seat],at(x,0,-12)));
  step(1,true);
  assert.equal(group.filter(c=>c.driverHp<150).length,3,'one flame, three parts across the entire cone');

  const levels=Object.keys(AI_DIFFICULTIES);
  assert.deepEqual(levels,['easy','normal','hard']);
  assert.deepEqual(Object.values(AI_DIFFICULTIES).map(l=>[l.name,l.speed,l.chase,l.range,l.reserve,...l.burst,...l.cooldown]),[
    ['休闲',.86,.85,72,.35,.9,1.35,1.5,2.2],
    ['标准',.95,1,88,.26,1.25,1.85,.85,1.45],
    ['狂暴',1.03,1.18,108,.16,1.7,2.5,.35,.75]
  ]);
  const pace=difficulty=>pacing({s:4750,park:true,pace:38,id:2},{car:{s:4820},time:0,difficulty});
  assert.deepEqual(pace(),pace('normal'));
  ordered(levels.map(k=>pace(k).speed));ordered(levels.map(k=>pace(k).chase));
  clear();
  const botCar=add([part('seat',0,1,0),part('fire_30',0,0,0),part('beam',0,0,1)]);
  const foe=add([seat],at(0,0,-75));foe.fragile=false;step();
  const triggers=(difficulty,energy=1)=>{
    botCar.energy=energy;
    const bot={id:0,car:botCar};
    return tacticalFire(bot,{time:1,seed:42,car:foe,bots:[bot],difficulty});
  };
  assert.deepEqual(levels.map(k=>triggers(k)),[false,true,true]);
  assert.ok(triggers(undefined,.30)&&!triggers('normal',.26)&&triggers('hard',.20));
  place(foe,at(0,0,-92));step();
  assert.deepEqual(levels.map(k=>triggers(k)),[false,false,true]);
  place(foe,at(0,0,-28));step();
  const counts=[],durations=[];
  // A hard burst can span two easy ones. Aggregate matching race seeds so
  // a single burst straddling the finish doesn't decide the frequency test.
  for(const difficulty of levels){
    let count=0,seconds=0;
    for(let seed=0;seed<8;seed++){
      const bot={id:0,car:botCar},race={time:0,seed,car:foe,bots:[bot],difficulty};
      botCar.powers.energy=arena.time+61;botCar.energy=1;
      let prev=false;
      for(let i=0;i<60/STEP;i++){
        race.time=i*STEP;
        const fire=tacticalFire(bot,race);
        step(1,fire&&bot.locks);
        const firing=!!botCar.guns[0].stream?.hit;
        if(firing){seconds+=STEP;if(!prev)count++;}
        prev=firing;
      }
    }
    counts.push(count);durations.push(seconds);
  }
  ordered(counts);ordered(durations);assert.ok(durations[1]>240);
  console.log('8 × 60 s encounters, bursts',counts,'on-target seconds',durations.map(v=>v.toFixed(2)));

  clear();
  const b=new Builder(new Scene(),null,new EventTarget(),[seat],()=>{},()=>{});
  b.car=makeCar([seat]);b.root.visible=true;
  const forward=new V(0,0,-1);
  const look=o=>forward.clone().applyQuaternion(o.getWorldQuaternion(new Q()));
  const heads=['fire_30','fire_90','fire_180'];
  for(const type of [...heads,...Object.keys(expected),'thruster','seat','bumper','fin']){
    b.action('part',type);
    for(const rot of [2,0,3,1]){
      b.action('direction',String(rot));
      const dir=new V(...[[0,0,-1],[1,0,0],[0,0,1],[-1,0,0]][rot]);
      assert.equal(b.placement().rot,rot);
      assert.ok(b.ghost.visible&&b.cursor.visible);
      near(look(b.ghost.userData.barrel??b.ghost).distanceTo(dir),0);
      near(Y.clone().applyQuaternion(b.cursor.quaternion).distanceTo(dir),0);
      if(PARTS[type].fcs){
        assert.ok(b.cone.visible);near(look(b.cone).distanceTo(dir),0);
        b.action('pitch');
        const pitched=dir.clone().add(Y).normalize();
        near(look(b.cone).distanceTo(pitched),0);near(look(b.ghost.userData.barrel).distanceTo(pitched),0);
        near(Y.clone().applyQuaternion(b.cursor.quaternion).distanceTo(pitched),0);
        for(let i=0;i<3;i++)b.action('pitch');
        clear();
        const c=add([part('seat',0,1,0),b.placement(),part('beam',0,0,1,rot)]);
        const inFront=add([seat],origin.clone().addScaledVector(dir,22));
        add([seat],origin.clone().addScaledVector(dir,-8));
        step();assert.equal(acquire(c,c.heads[0])?.car,inFront);
        step(15,true);
        assert.ok(inFront.driverHp<150&&c.guns[0].direction.dot(dir)>.99);
        inFront.rb.setEnabled(false);assert.equal(acquire(c,c.heads[0]),null);
      }else if(PARTS[type].weapon){
        assert.ok(b.cone.visible);near(look(b.cone).distanceTo(dir),0);
      }else assert.ok(!b.cone?.visible);
    }
    b.action('left');assert.equal(b.rot,0);b.action('right');assert.equal(b.rot,1);
  }
  b.leave();disposeTree(b.root);clear();
  console.log('Workshop 12 directional modules × 4 headings, pitch, ghost, arrow, FCS and live fire OK');
}finally{arena.free();}

// A blast beside a brick wall must actually dislodge it even without a direct hit.
{
  const a=new Arena('parkour');
  try{
    const wall=a.extras.find(o=>o.kind==='brick');
    const p=new V().copy(wall.col.translation()).addScaledVector(wall.r,4);
    const shooter=new Vehicle(gun('cannon'),a),target=new Vehicle([seat],a);
    place(shooter,p.clone().addScaledVector(wall.f,-9),true,wall.q);
    place(target,p);
    for(let i=0;i<32&&!wall.blocks.length;i++)
      simulate(a,[{car:shooter,input:{fire:i===0}},{car:target}]);
    assert.ok(target.driverDead&&!wall.col.isEnabled());
    assert.equal(wall.blocks.length,12);
    assert.ok(wall.blocks.some(rb=>wall.r.dot(rb.linvel())< -10),'blocks thrown away from detonation');
  }finally{a.free();}
}

// Low speed cockpit bump and a severe direct cockpit crash. Both are
// actual CCD contacts on the same wall, away from road traffic.
{
  const race=new Race([seat],'coast',true,'balanced',false,451,100);
  const {car:c,arena:a}=race,events=[];
  const tick=()=>race.tick({},(t,d)=>events.push({t,d}));
  try{
    assert.equal(race.difficulty,'normal');assert.equal(c.driverMaxHp,150);assert.equal(c.driverHp,150);
    a.world.createCollider(R.ColliderDesc.cuboid(6,4,.25).setTranslation(0,100,-104));
    for(const speed of [8,48]){
      place(c,at(0,0,-100),false);
      c.rb.setLinvel(new V(0,0,-speed),true);c.read();c.energy=.2;
      for(let i=0;i<.6/STEP&&!race.rescue;i++)tick();
      if(speed===8)assert.ok(c.driverHp===150&&!race.faults);
    }
    assert.ok(events.some(e=>e.t==='impact'&&e.d.vClose<10));
    assert.equal(events.filter(e=>e.t==='driver_ko').length,1);
    assert.ok(c.driverDead&&c.driverHp===0&&!c.rb.isEnabled());
    assert.equal(c.nodes[0].hp,999);
    assert.equal(race.rescue,54);assert.equal(race.faults,1);
    const pos=c.pos.clone();
    for(let i=0;i<53;i++)tick();
    near(c.pos.distanceTo(pos),0);assert.ok(c.driverDead);
    tick();
    assert.ok(!race.rescue&&!c.driverDead&&c.rb.isEnabled());
    assert.equal(c.cp,100);assert.ok(c.pos.distanceTo(a.start(100).pos)<1);
    assert.equal(c.driverHp,150);assert.equal(c.energy,1);assert.equal(c.driverHitFlash,0);
    assert.equal(events.filter(e=>e.t==='respawn').length,1);assert.equal(race.faults,1);
  }finally{race.free();}
  const drive=new Race(PRESETS[0].parts,'parkour',true,'balanced',false,91);
  try{
    for(let i=0;i<3/STEP;i++)drive.tick({throttle:1});
    assert.ok(drive.car.s>15&&drive.car.driverHp===150&&!drive.faults);
  }finally{drive.free();}
  console.log('Flat driving, safe bump, severe cockpit KO, single fault, 0.45 s checkpoint recovery OK');
}

// Isolate a real Rival controller with an exposed seat, so no part bonuses
// can be mistaken for a driver KO. Start both drivers at a nonzero gate.
{
  const r=new Race(gun('cannon'),'coast',true,'balanced',true,231,100,'hard');
  try{
    for(const b of r.bots.splice(1))b.dispose();
    const b=r.bots[0],c=b.car,events=[];
    c.plan=[seat];b.spawn(r);const restarts=b.restarts;
    place(c,at(0,0,-119));c.energy=.15;
    place(r.car,at(0,0,-110));
    r.onRivalEvent=(bot,type,d)=>{if(type==='driver_ko')events.push({type,d});};
    const tick=fire=>r.tick({fire},(type,d)=>events.push({type,d}));
    for(let i=0;i<40&&!b.delay;i++)tick(i===0);
    assert.equal(events.filter(e=>e.type==='driver_ko').length,1);
    assert.equal(events.find(e=>e.type==='driver_ko').d.killer,r.car);
    assert.equal(events.find(e=>e.type==='rival_ko').d.name,b.name);
    assert.ok(c.driverDead&&!c.rb.isEnabled());assert.equal(b.delay,96);
    assert.equal(r.score,250);
    for(let i=0;i<95;i++)tick(false);
    assert.ok(c.driverDead&&b.delay===1);
    tick(false);
    assert.equal(b.restarts,restarts+1);
    assert.ok(c.rb.isEnabled()&&!c.driverDead&&c.driverHp===150&&c.energy===1);
    assert.equal(c.cp,100);assert.ok(c.pos.distanceTo(r.arena.start(100).pos)<10);
    assert.equal(c.lastCombatHit,-Infinity);assert.equal(r.score,250);assert.equal(r.faults,0);
    c.applyWeaponDamage(c.nodes[0],200,null,null,'cannon');
    tick(false);assert.equal(r.score,250,'uncredited KO must not award points');
    console.log('Rival KO +250 once, 0.8 s delay, own checkpoint and reset state OK');
  }finally{r.free();}
}

// Immobilise a physical car. Frost and then a non-freezing hit keep both
// recovery clocks paused. With no more combat the crawl clock runs out.
{
  const r=new Race([seat],'coast',true,'balanced',true,22);
  try{
    for(const b of r.bots.splice(1))b.dispose();
    const b=r.bots[0],c=b.car;
    place(c,at(0,0,-10));place(r.car,origin);
    for(let i=0;i<5/STEP;i++){
      if(i%240===0)c.applyWeaponDamage(c.nodes[0],1,null,null,'frost');
      r.tick({});
    }
    assert.ok(!b.delay&&!b.restarts&&c.rb.isEnabled()&&c.frostTime>0);
    near(b.stuck,0);near(b.crawl,0);
    while(c.frostTime>0)r.tick({});
    const {stuck,crawl}=b;
    c.applyWeaponDamage(c.nodes[0],1,null,null,'beam');
    for(let i=0;i<299;i++)r.tick({});
    near(b.stuck,stuck);near(b.crawl,crawl);
    for(let i=0;i<910&&!b.delay;i++)r.tick({});
    near(b.crawl,7.5);assert.equal(b.delay,30);assert.ok(!c.rb.isEnabled());
  }finally{r.free();}
}
for(const [map,seconds] of [['parkour',9],['trials',8.5],['highland',10]]){
  const r=new Race(PRESETS[0].parts,map,true,'balanced',true,117);
  try{
    const b=r.bots[0],c=b.car;
    // A spinning car can exceed the crawl threshold without gaining ground.
    b.wait=0;c.speed=6;c.frostTime=1;
    for(let i=0;i<5/STEP;i++)b.after(r);
    near(b.stuck,0);assert.equal(b.delay,0);
    c.frostTime=0;
    for(let i=0;i<seconds/STEP-1;i++)b.after(r);
    assert.ok(!b.delay&&c.rb.isEnabled());
    b.after(r);near(b.stuck,seconds);
    assert.ok(b.delay&&!c.rb.isEnabled());
    const falling=r.bots[1];
    falling.wait=0;falling.car.pos.y-=100;falling.car.frostTime=3;
    falling.after(r);
    assert.ok(falling.delay&&!falling.car.rb.isEnabled(),map+' true fall');
  }finally{r.free();}
}
console.log('Frozen and recent-hit grace, crawl 7.5 s, stuck 9 / 8.5 / 10 s, immediate falls OK');

