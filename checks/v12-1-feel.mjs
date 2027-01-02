// V12.1 acceptance. Real Rapier queries, impacts, mounts and Race scoring at 120 Hz.
import assert from 'node:assert/strict';
import {Vector3 as V,Quaternion as Q,Scene} from '../vendor/three.module.min.js';
import {Arena,STEP} from '../src/arena.js';
import {Race} from '../src/race.js';
import {Vehicle,simulate} from '../src/physics.js';
import {tacticalFire} from '../src/ai.js';
import {PARTS,aimForward,makeCar,disposeTree,Y} from '../src/parts.js';
import {part,PRESETS} from '../src/presets.js';
import {Builder} from '../src/builder.js';
import {Particles} from '../src/particles.js';
import {section,at,SLOPES,LOOPS,WALLS,JUMPS,BEAMS} from '../src/track.js';
import {width} from '../src/trials.js';

const angles={beam:90,cannon:120,flame:150,frost:150,missile:180};
const guns=Object.keys(angles),origin=new V(0,100,0),front=new V(0,0,-1);
const seat=part('seat',0,1,0),dummy=[part('seat',0,0,0)];
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,a+' vs '+b);
const close=(a,b)=>near(a.distanceTo(b),0,2e-5);
const aimDir=(n,c)=>aimForward(n.p).applyQuaternion(c.q);
const fixed=(c,p,q=new Q(),locked=true)=>{
  c.rb.setGravityScale(0,true);c.rb.setTranslation(p,true);c.rb.setRotation(q,true);
  c.rb.lockTranslations(locked,true);c.rb.lockRotations(true,true);c.read();
};
assert.equal(STEP,1/120);
assert.deepEqual(Object.keys(PARTS).filter(t=>PARTS[t].weapon),guns);
assert.equal(PARTS.cannon.cost,34);assert.equal(PARTS.cannon.cooldown,1.75);
const b=new Builder(new Scene(),null,new EventTarget(),[seat],()=>{},()=>{});
b.root.visible=true;b.car=makeCar([seat]);
for(const type of guns){
  const s=PARTS[type];
  assert.equal(s.aimAngle,angles[type]);near(s.aimHalfRad,angles[type]*Math.PI/360);
  assert.ok(s.aimAngle<=180&&s.aimHalfRad<=Math.PI/2);
  b.action('part',type);
  const cap=b.cone.children[0];
  assert.ok(b.cone.visible&&cap.material.transparent&&!cap.material.depthWrite&&cap.material.opacity<.5);
  assert.equal(cap.material.color.getHex(),0xffa214);
  near(cap.geometry.parameters.thetaLength,s.aimHalfRad);
  for(const key of ['pitch','right','pitch','left']){
    b.action(key);close(front.clone().applyQuaternion(b.cone.quaternion),aimForward(b.placement()));
  }
}
b.action('part','frame');b.coverage(part('cannon',0,1,1,2,1));
assert.ok(b.cone.visible);close(front.clone().applyQuaternion(b.cone.quaternion),new V(0,1,1).normalize());
b.action('part','fire_180');assert.equal(b.cone.children[0].material.color.getHex(),0x19ffd1);
b.leave();disposeTree(b.root);
console.log('Five ≤180° spherical sectors, live heading/elevation, hover, jade FCS, cannon 34 Wh OK');

const a=new Arena('coast'),drivers=[],events=[];
function add(plan,p=origin,q){
  const car=new Vehicle(plan,a);fixed(car,p,q);
  drivers.push({car,emit:(type,data)=>events.push({car,type,data})});return car;
}
function tick(fire=false,count=1){
  drivers[0].input={fire};for(let i=0;i<count;i++)simulate(a,drivers);
}
function clear(){
  for(const {car} of drivers)car.dispose();
  events.length=drivers.length=0;
}
const hits=c=>events.filter(e=>e.car===c&&e.type==='hit').map(e=>e.data);
try{
  const c=add(PRESETS[6].parts),rear=add(dummy,origin.clone().add(new V(0,1,18)));
  const [beam,cannon,missile]=c.guns;
  tick();const start=c.charge;tick(true,20);
  assert.equal(c.heads[0].lock,null);assert.ok(c.heads[1].lock?.car===rear);
  for(const n of [beam,cannon]){
    assert.ok(n.controllers.length&&!n.lock&&!n.firing&&!n.stream);
    assert.equal(n.reload,0);assert.equal(n.kick,0);
  }
  assert.ok(missile.lock?.car===rear);
  assert.deepEqual(a.projectiles.map(p=>p.kind),['missile']);
  assert.ok(a.projectiles[0].v.z>51);
  const scan=PARTS.fire_90.watts+PARTS.fire_180.watts;
  near(c.weaponW,scan);near(start-c.charge,54+scan*STEP*20);
  assert.equal(events.filter(e=>e.type==='cannon').length,0);
  rear.far=true;tick(true);
  assert.ok(!c.lock&&c.guns.every(n=>!n.firing));near(c.weaponW,scan);
  fixed(rear,origin.clone().add(new V(0,1,-18)));rear.far=false;
  tick();tick(true,16);
  assert.ok(beam.stream.hit&&beam.lock?.car===rear&&cannon.reload>0);
  near(c.weaponW,scan+36);assert.equal(events.filter(e=>e.type==='cannon').length,1);
  clear();

  for(const type of guns){
    const car=add([seat,part('fire_180',0,0,0,2),part(type,1,0,0)]);
    const enemy=add(dummy,origin.clone().add(new V(0,0,15)));
    tick();tick(true,60);
    const n=car.guns[0],h=car.heads[0],bot={car,id:0};
    assert.ok(h.lock?.car===enemy&&!n.lock&&!n.firing&&!n.stream);
    close(n.direction,front);near(car.weaponW,52);near(car.charge,120-52*.5);
    assert.equal(tacticalFire(bot,{time:5,car:enemy,bots:[bot],seed:8}),false);
    assert.ok(!a.projectiles.length);
    car.applyWeaponDamage(h,h.hp,null,null,'beam');tick(true);
    assert.ok(!n.controllers.length&&n.firing&&!n.lock);close(n.direction,front);
    clear();
    const q=new Q().setFromAxisAngle(new V(1,1,1).normalize(),.54);
    const manual=add([seat,part(type,0,0,0,3,1)],origin,q);
    tick(true);const gun=manual.guns[0];
    assert.ok(gun.firing&&!gun.lock);close(gun.direction,aimDir(gun,manual));
    if(PARTS[type].speed){
      const rig=makeCar(manual.plan);manual.sync(rig,STEP);
      const {breech,muzzle}=rig.children[gun.index].userData;
      assert.ok(breech.position.z>.2);close(muzzle.getWorldPosition(new V()),gun.tip);
      tick(false,26);manual.sync(rig,STEP);near(breech.position.z,0);
      disposeTree(rig);
    }
    clear();
  }
  // A broad sensor can still see an out-of-range short jet, or a target
  // outside a narrower gun's 3D rim. Sweep both sides of a banked diagonal.
  for(const type of guns){
    const bank=new Q().setFromAxisAngle(new V(1,2,3).normalize(),.46);
    const car=add([seat,part(type,0,0,0),part('fire_180',0,0,1)],origin,bank);
    const enemy=add(dummy),n=car.guns[0],s=PARTS[type];
    enemy.fragile=false;
    const place=(angle,d)=>{
      // Sweep actual azimuth on a banked chassis, with a small elevation as well.
      const tilted=front.clone().applyAxisAngle(new V(1,0,0),5*Math.PI/180);
      fixed(enemy,tilted.applyAxisAngle(Y,angle).multiplyScalar(d).applyQuaternion(bank).add(origin));
      tick();tick(true);
    };
    place(s.aimHalfRad+.01,18);
    assert.ok(car.heads[0].lock&&!n.lock&&!n.firing,type+' outside diagonal');
    if(s.range<70){
      place(0,s.range+.5);assert.ok(car.heads[0].lock&&!n.lock&&!n.stream);
    }
    place(s.aimHalfRad-.01,18);
    for(let i=0;i<47;i++){
      assert.ok(n.lock?.car===enemy);
      assert.ok(n.direction.angleTo(aimDir(n,car))<=s.aimHalfRad+1e-6,type+' slew');
      tick(true);
    }
    assert.ok(n.firing||n.reload>0);
    place(s.aimHalfRad+.01,18);
    assert.ok(!n.lock&&!n.firing&&!n.stream);near(car.weaponW,52);
    clear();
  }
  console.log('Front silent/rear live, no stray W or Wh, immediate reacquisition, AI, banked cone, no-FCS and recoil OK');

  // The sensor is in range, but the flame socket is two cells farther back.
  const short=add([seat,part('fire_90',0,0,-1),part('flame',0,0,1)]);
  const foe=add(dummy,origin.clone().add(new V(0,0,-24)));
  tick();tick(true);
  assert.ok(short.heads[0].lock.distance<24&&!short.guns[0].firing&&!short.lock);
  assert.equal(tacticalFire({car:short,id:0},{time:5,bots:[],car:foe,seed:1}),false);
  near(short.weaponW,28);
  clear();

  const shooter=add([seat,part('frost',0,0,0)]);
  add(dummy,origin.clone().add(new V(0,0,-10)));
  tick(true,3);
  assert.equal(hits(shooter).filter(e=>e.frozen).length,1);
  assert.ok(hits(shooter).every(e=>!e.critical&&e.damage>0&&e.target==='car'));
  clear();
  const tank=add([seat,part('cannon',0,0,0)]);
  add([part('seat',1,0,0),part('frame',0,0,0)],origin.clone().add(new V(0,0,-9)));
  tick(true);tick(false,28);
  const armour=hits(tank).find(e=>e.broken);
  assert.ok(armour?.critical&&armour.damage>=195&&armour.score===100&&armour.part==='frame');
  clear();
  const gunner=add([seat,part('cannon',0,0,0)]);add(dummy,origin.clone().add(new V(0,0,-9)));
  tick(true);tick(false,26);
  const ko=hits(gunner).filter(e=>e.ko);
  assert.ok(ko.length===1&&ko[0].critical&&ko[0].score===250&&ko[0].pos.z< -8);
  const fx=new Particles(new Scene());
  fx.explosion(events.find(e=>e.type==='explosion').data);
  fx.combat({arena:a,car:gunner},{position:origin},STEP);
  assert.ok(fx.combatMeshes.flash.count&&fx.combatMeshes.fireball.count&&fx.combatMeshes.wave.count>=2);
  assert.ok(fx.pool.some(p=>p.kind==='soot')&&fx.pool.some(p=>p.kind==='ember'));
  clear();
  console.log('Regular hits, frost onset, armour break, KO, explosion core, flame, smoke and expanding waves OK');
}finally{a.free();}

// A visible rival takes priority over a nearer supply crate in the same cone.
{
  const arena=new Arena('coast');
  try{
    const box=arena.crates.find(o=>o.energy),q=box.q,dir=front.clone().applyQuaternion(q);
    const c=new Vehicle([seat,part('fire_90',0,0,0),part('beam',0,0,1)],arena);
    const t=new Vehicle(dummy,arena);
    fixed(c,new V().copy(box.rb.translation()).addScaledVector(dir,-12),q);
    fixed(t,c.origin.clone().addScaledVector(dir,20).addScaledVector(Y,5));
    simulate(arena,[{car:c},{car:t}]);
    simulate(arena,[{car:c,input:{fire:true}},{car:t}]);
    assert.ok(c.lock?.car===t);
    t.far=true;simulate(arena,[{car:c,input:{fire:true}},{car:t}]);
    assert.ok(c.lock?.prop===box);
  }finally{arena.free();}
}

// Real map colliders, including the original wood stacks and the new supplies.
for(const map of ['parkour','coast','highland','trials']){
  const arena=new Arena(map);
  try{
    const walls=arena.extras.filter(o=>o.kind==='brick'),crates=arena.crates.filter(o=>o.energy);
    assert.ok(walls.length&&crates.length);
    for(const o of arena.destructibles){
      assert.ok(o.maxHp>0&&o.hp===o.maxHp);
      assert.equal(arena.types.get(o.col.handle),o);
    }
    if(map==='parkour'){
      assert.ok(walls.length>=14&&crates.length>=16);
      assert.equal(arena.balls.length,42);assert.equal(arena.pins.length,15);
      assert.ok(arena.pins.every(o=>o.hp===60));
      for(const slope of SLOPES){
        const balls=arena.balls.filter(o=>o.slope===slope);
        assert.equal(balls.length,slope.count);
        assert.ok(balls.every(o=>o.kind==='boulder'&&o.hp===42&&o.color));
      }
      for(const o of [...walls,...crates]){
        const {s}=o;
        assert.ok(![...LOOPS,...WALLS].some(k=>s>k.s&&s<k.end));
        assert.ok(![...JUMPS,...BEAMS].some(([a,b])=>s>a&&s<b));
        assert.ok(Math.abs((o.p??o.home).clone().sub(section(s).c).dot(section(s).r))>=7-1e-9);
      }
    }else if(map==='highland')assert.ok(walls.length+crates.length>=10);
    else if(map==='trials'){
      assert.equal(walls.length,3);assert.equal(crates.length,3);
      for(const c of crates)assert.ok(width(c.s)>=10);
    }else assert.ok(arena.crates.length>78&&walls.length>1);
    console.log(map,walls.length,'walls',crates.length,'energy crates',arena.balls.length,'balls',arena.pins.length,'pins');
  }finally{arena.free();}
}
const plan=type=>[seat,part(type,0,0,0),part('fire_30',0,0,1),part('battery',0,0,2),part('battery',0,0,3)];
const center=o=>new V().copy((o.rb??o.col).translation());
function engage(r,o,type,count=1){
  const {car:c,arena}=r,events=[],spec=PARTS[type];
  const emit=(t,d)=>{
    if(t==='hit'||t===type)events.push({t,d});
    assert.ok(!['invalid','depleted','fall'].includes(t));
  };
  c.energy=.65;r.tick({},emit);
  const initial=c.charge,score=r.score;
  let power=0,frames=0;
  do{
    r.tick({fire:true},emit);
    if(!frames)assert.ok(c.guns[0].lock?.prop===o,r.map+' '+type+' lock on '+o.kind);
    power+=c.powerW*STEP;frames++;
  }while(o.hp>0&&frames<700);
  const hits=events.filter(e=>e.t==='hit').map(e=>e.d);
  assert.ok(!o.hp&&!o.col.isEnabled()&&(!o.rb||!o.rb.isEnabled()),r.map+' '+type+' failed to break '+o.kind);
  // The first coastal barricade has a supply crate just behind its right end.
  const combo=r.map==='coast'&&o.kind==='brick'&&!!spec.speed;
  for(const h of hits){
    assert.ok(h.damage>0&&h.pos.isVector3&&h.pos.toArray().every(Number.isFinite));
    assert.ok(h.target===o.kind||combo&&h.target==='box');assert.equal(h.kind,type);
    assert.equal(h.critical,h.broken||type==='cannon');
  }
  if(combo)assert.equal(hits.filter(h=>h.target==='box'&&h.broken&&h.score===80&&h.charge===.08).length,1);
  const finished=hits.filter(h=>h.broken&&h.target===o.kind),points={brick:150,box:80,pin:120,boulder:100}[o.kind];
  assert.equal(finished.length,count,type+' '+o.kind+' breaks');
  assert.ok(finished.every(h=>h.critical&&h.score===points));
  assert.equal(r.score-score,points*count+(combo?80:0));
  const reward=o.kind==='box'?.08:o.kind==='boulder'||r.highland?.04:0;
  near(c.charge,initial+power-(spec.cost??0)+(reward*count+(combo?.08:0))*c.maxEnergy,1e-4);
  if(spec.dps){
    const ticks=Math.ceil(o.maxHp/spec.dps/STEP);
    assert.ok(frames>=ticks&&frames<=ticks+2,type+' '+o.kind+' took '+frames+' vs '+ticks);
    assert.ok(hits.some(e=>!e.critical&&!e.broken));
  }else assert.equal(events.filter(e=>e.t===type).length,1);
  near(o.until-arena.time,o.kind==='boulder'?4:20);
  return finished;
}

// Move real rolling bodies into a controlled cluster above the slope. Keep
// them translating and spinning during acquisition and projectile flight.
function cluster(r,count){
  const {arena,car}=r,slope=SLOPES[r.checkpoint===10?0:1],s=slope.s+120,row=section(s);
  const balls=arena.balls.filter(o=>o.slope===slope).slice(0,count);
  const p=at(row,0,17);
  for(const [i,o] of balls.entries()){
    o.station=s;
    o.center.copy(p).addScaledVector(row.r,[0,4.26,-4.26][i]);
    o.rb.setTranslation(o.center,true);o.rb.setGravityScale(0,true);
    o.rb.setLinvel(row.f.clone().negate(),true);
  }
  fixed(car,p.addScaledVector(row.f,-12),new Q().setFromUnitVectors(front,row.f));car.s=s-12;
  return balls;
}
for(const [i,type] of guns.entries()){
  const r=new Race(plan(type),'parkour',true,'balanced',false,91,i%2?22:10);
  try{
    const {arena,car}=r,balls=cluster(r,PARTS[type].speed?3:1);
    const pops=engage(r,balls[0],type,balls.length);
    const fx=new Particles(new Scene());fx.shatter(pops[0]);
    assert.ok(fx.waves.length>=2);
    assert.ok(fx.pool.filter(p=>p.kind==='shard'&&p.c.getHex()===pops[0].color).length>=24);
    const stop=arena.time;
    for(const o of balls){
      assert.ok(!o.active&&!o.rb.isEnabled()&&o.hp===0);
      o.rb.setGravityScale(1,false);
    }
    for(let i=0;i<479;i++)r.tick({});
    assert.ok(balls.every(o=>!o.active&&!o.rb.isEnabled()&&!o.col.isEnabled()));
    r.tick({});near(arena.time-stop,4);
    for(const o of balls){
      assert.ok(o.active&&o.col.isEnabled()&&o.rb.isEnabled()&&o.hp===42&&!o.until);
      assert.ok(o.slope.end-o.station<20&&o.station<o.slope.end);
      assert.ok(section(o.station).f.dot(o.rb.linvel())< -10);
      assert.ok(center(o).distanceTo(car.pos)>50);
    }
  }finally{r.free();}
}
console.log('Both slopes · five live weapons, cluster splash, exact score and energy, fragments, 480-tick recycle OK');

for(const map of ['parkour','trials','coast','highland']){
  for(const kind of (map==='parkour'?['brick','box','pin']:['brick','box']))for(const type of guns){
    const start=map==='parkour'?(kind==='pin'?10:kind==='brick'?2:1):map==='trials'?(kind==='brick'?2:1):0;
    const r=new Race(plan(type),map,true,'balanced',false,43,start);
    try{
      const {arena:a,car:c}=r;
      const o=a.destructibles.find(o=>o.kind===kind&&(kind!=='box'||o.energy));
      // Aim down at a pin so a ball cannot roll between it and the muzzle.
      const q=o.q?.clone()??new Q().setFromUnitVectors(front,Y.clone().negate());
      // On banked shoulders, a ray at box-centre height can hit the crest.
      if(kind==='box')q.multiply(new Q().setFromAxisAngle(new V(1,0,0),-.3));
      const f=front.clone().applyQuaternion(q);
      fixed(c,center(o).addScaledVector(f,-9),q);
      c.s=kind==='pin'?o.h.s:o.s-9;
      engage(r,o,type);
      if(kind==='brick')assert.equal(o.blocks.length,12);
      if(kind==='pin'&&type==='cannon'){
        for(let i=0;i<2399;i++)a.beforeStep([]);
        assert.ok(!o.col.isEnabled());
        a.beforeStep([]);assert.ok(o.col.isEnabled()&&o.hp===60&&!o.until);
      }
    }finally{r.free();}
  }
  console.log(map,'FCS → all 5 weapons × each prop type, score and energy OK');
}

// Drive directly into intact targets. Contact events can arrive for several
// colliders in one tick, but there is only one break, score and recharge.
for(const [kind,cp,points,charge] of [['boulder',10,100,.04],['pin',10,120,0],['brick',2,150,0],['box',1,80,.08]]){
  const r=new Race([part('seat',0,0,0),part('bumper',0,0,-1)],'parkour',false,'balanced',false,81,cp);
  try{
    const {arena:a,car:c}=r;
    const o=kind==='boulder'?cluster(r,1)[0]:a.destructibles.find(o=>o.kind===kind);
    const f=kind==='pin'?Y.clone().negate():kind==='boulder'?section(o.station).f:o.f??new V(0,-.3,-1).normalize().applyQuaternion(o.q);
    const q=new Q().setFromUnitVectors(front,f);
    fixed(c,center(o).addScaledVector(f,-8),q,false);
    if(kind!=='boulder')c.s=kind==='pin'?o.h.s:o.s-8;
    c.rb.setLinvel(f.clone().multiplyScalar(26),true);c.read();
    c.energy=.5;const breaks=[];
    for(let i=0;i<48;i++)r.tick({},(t,d)=>{if(t==='hit')breaks.push(d)});
    assert.equal(breaks.length,1,kind+' contact count');
    const [hit]=breaks;
    assert.ok(hit.target===kind&&hit.kind==='impact'&&hit.broken&&hit.critical);
    assert.ok(!o.col.isEnabled());assert.equal(r.score,points);near(c.energy,.5+charge);
  }finally{r.free();}
}
console.log('Live CCD impacts · ball, pin, wall, supply crate · one reward per break OK');
console.log('V12.1 feel OK at 120 Hz');
