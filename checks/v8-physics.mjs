// Run with the vendored Rapier solver, fixed 120 Hz step and production car.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion,Scene,Box3} from '../vendor/three.module.min.js';
import {Vehicle,measure,STEP,GRAVITY} from '../src/physics.js';
import {Arena} from '../src/arena.js';
import {PARTS,isWheel,validPlan,makeCar,displayCar,moveWheel,disposeTree} from '../src/parts.js';
import {SUSPENSION} from '../src/suspension.js';
import {part,PRESETS} from '../src/presets.js';
import {connected,workshopRolls,roadworthy} from '../src/randomizer.js';
import {Race} from '../src/race.js';
import {layout,updateExtras} from '../src/interactions.js';
import {gates,pads,section,COINS,coinHeight,at} from '../src/track.js';
import * as tower from '../src/trials.js';
import {roadX,sampleWorldHeight} from '../src/coast.js';
import {festival} from '../src/festival.js';
import {Particles} from '../src/particles.js';

const round=n=>+n.toFixed(3);
function near(actual,expected,epsilon=1e-5){
  assert.ok(Math.abs(actual-expected)<=epsilon,actual+' vs '+expected+' ± '+epsilon);
}
const pair=(type,z,y=0,x=1)=>[-x,x].map(i=>part(type,i,y,z));
const packs=[...pair('battery',-1,1),...pair('battery',1,1)];
const platform=[...[-1,0,1].map(z=>part('frame',0,0,z)),...pair('frame',0),
  part('seat',0,1,0),...pair('wheel',-1),...pair('wheel',1)];
function bench(plan,test){
  assert.ok(validPlan(plan));
  const world=new R.World(new V(0,-GRAVITY,0)),queue=new R.EventQueue(true);
  try{
    world.timestep=STEP;world.numSolverIterations=6;world.maxCcdSubsteps=4;
    world.createCollider(R.ColliderDesc.cuboid(3000,1,3000).setTranslation(0,-1,0));world.step();
    const arena={map:'bench',world,queue,time:0,types:new Map(),objects:[],extras:[],
      start:()=>({pos:new V(),angle:0}),beforeStep(cars){this.time+=STEP;this.drivers=cars;updateExtras(this,cars);}};
    const car=new Vehicle(plan,arena);
    const drive=(ticks,input={},emit=()=>{})=>{
      for(let i=0;i<ticks;i++)car.step(input,(kind,data)=>{
        assert.notEqual(kind,'invalid');emit(kind,data);
      });
    };
    near(car.mass,measure(plan).mass,.0001);
    return test(car,drive,arena);
  }finally{queue.free();world.free();}
}

assert.deepEqual(Object.values(PARTS).map(p=>[p.mass,p.hp]),[
  [2.4,160],[3.2,999],[3.8,215],[3,140],[.95,75],[3.2,310],
  [3.3,175],[2.4,165],[1.5,95],[1.1,105],[2.2,165],[5.2,135],[1.9,145],[8.2,320],
  [3,150],[4,165],[5.2,185],[3.2,130],[4.8,175],[2.8,125],[2.8,125],[4.4,155]]);
for(const [index,{parts}] of PRESETS.entries()){
  assert.ok(connected(parts)&&validPlan(parts));
  const m=measure(parts);
  const tires=parts.filter(isWheel);
  assert.deepEqual(tires.map(p=>p.type),Array([4,4,4,3,4,2,4][index]).fill(
    ['wheel','small_wheel','monster_wheel','small_wheel','small_wheel','moto_wheel','wheel'][index]));
  assert.deepEqual([m.thrust/295,m.gyros,m.springs,m.batteries,m.wings,m.fins,m.lift/225],[
    [2,1,1,2,0,0,0],[3,1,1,1,0,1,0],[3,1,1,2,0,0,0],
    [2,1,0,1,0,0,4],[2,1,1,1,2,1,0],[1,1,1,1,0,0,0],[3,1,0,3,0,0,0]][index]);
  if(index===2){
    assert.ok(tires.every(p=>Math.abs(p.x)===2&&Math.abs(p.z)===2));
    assert.deepEqual(parts.filter(p=>p.type==='battery').map(p=>[p.x,p.y,p.z]),[[-1,0,0],[1,0,0]]);
    assert.ok(m.bumpers>0);
  }
  assert.ok(Math.abs(m.frontWeightRatio-.5)<.12);
  assert.notEqual(m.loadRating,'过载触底');
  assert.equal(m.totalHp,parts.reduce((s,p)=>s+PARTS[p.type].hp,0));
  assert.equal(m.maxEnergy,[440,280,440,280,280,280,600][index]);
  if(index!==2){
    assert.ok(parts.some(p=>p.type==='battery'&&!p.x&&!p.y&&!p.z));
  }
  assert.ok(m.cruiseSeconds>=14&&m.boostSeconds>=2.5&&!m.highPower);
  console.log(PRESETS[index].name,'kg / Wh / cruise W, s / full W, s',
    [m.mass,m.maxEnergy,m.cruiseW,m.cruiseSeconds,m.fullW,m.boostSeconds].map(round));
}
const rolls=Array.from({length:50},workshopRolls(0)).map(m=>measure(m.parts));
assert.ok(rolls.every(m=>!m.highPower&&m.batteries>=(m.weapons?2:1)&&m.batteries<=(m.weapons?3:2)));
assert.ok(rolls.every(m=>m.wheels<6&&m.thrust<885&&m.lift<450||m.batteries>=2));
console.log('50 random cars, single / dual / triple packs, minimum cruise / full s',
  ...[1,2,3].map(n=>rolls.filter(m=>m.batteries===n).length),
  ...['cruiseSeconds','boostSeconds'].map(key=>round(Math.min(...rolls.map(m=>m[key])))));

// 1. Replace the two jets with equal-mass timber. All wheel-only runs use
// exactly the same gearing and all four start from rest on the same floor.
const base=PRESETS[0].parts.map(p=>p.type==='thruster'?{...p,type:'frame'}:p);
const moto=PRESETS[5].parts;
const loadedMoto=[...moto,...[-2,-1,0,1].map(z=>part('battery',0,2,z))];
for(const plan of [base,[...base,...packs],moto,loadedMoto]){
  bench(plan,(c,drive)=>{
    drive(240);drive(1,{throttle:1});
    const rear=c.tires.filter(n=>!n.front);
    for(const n of c.tires)near(n.force.dot(n.tangent),n.moto?235:198,.1);
    near(c.rearDrive,rear.reduce((sum,n)=>sum+n.force.dot(n.tangent),0)/c.mass);
    if(c.moto){
      c.reset();drive(120,{throttle:1,pitch:1});
      const pitch=Math.atan2(c.forward.y,c.up.y)*180/Math.PI;
      console.log('motorcycle kg / 1 s pitch / contacts',round(c.mass),round(pitch),c.contacts);
      assert.ok(plan===loadedMoto?pitch<10&&c.contacts===2:pitch>15&&c.contacts===1);
    }
  });
}
const results=[[],packs,[...packs,...pair('wheel',0,0,2)],[...packs,...pair('thruster',3)]]
  .map(extra=>bench([...base,...extra],(c,drive)=>{
    drive(240);
    const sag=c.tires.reduce((s,n)=>s+n.compression,0)/c.wheels;
    const start=c.pos.z;
    drive(360,{throttle:1,boost:!!c.thrust});
    assert.equal(c.debris.length,0);
    return {kg:c.mass,speed:c.speed,distance:start-c.pos.z,sag};
  }));
const [light,heavy,six,jet]=results;
near(heavy.kg-light.kg,4*PARTS.battery.mass,.0001);
for(const key of ['speed','distance']){
  assert.ok(heavy[key]<=light[key]*.82);
  assert.ok(six[key]>heavy[key]*1.1&&jet[key]>heavy[key]*1.25);
}
assert.ok(heavy.sag>light.sag&&six.sag<heavy.sag);
console.log('3 s · kg / m/s / m / static sag m',results.map(r=>Object.values(r).map(round)),
  'speed & distance loss %',[1-heavy.speed/light.speed,1-heavy.distance/light.distance].map(x=>round(x*100)));
const glide=[[],packs].map(extra=>bench([...PRESETS[4].parts,...extra],(c,drive)=>{
  c.rb.setTranslation(new V(0,45,0),true);c.rb.setLinvel(new V(0,0,-36),true);
  c.read();c.air=.5;drive(1);
  assert.ok(!c.contacts&&c.liftRatio>0);
  return {kg:c.mass,N:c.aeroLift,ratio:c.liftRatio};
}));
near(glide[0].N,glide[1].N);
near(glide[0].ratio/glide[1].ratio,glide[1].kg/glide[0].kg);
assert.ok(glide[0].ratio>glide[1].ratio);
console.log('36 m/s · wing kg / lift N / lift:weight',glide.map(r=>Object.values(r).map(round)));

// 2. Only the longitudinal station of the same three cells changes.
const axlePlan=[...platform,...[-2,2].flatMap(z=>[part('frame',0,0,z),part('stabilizer',0,1,z)])];
const weighted=z=>[...axlePlan,...[-1,0,1].map(x=>part('battery',x,2,z))];
const distribution=[-2,0,2].map(z=>{
  const plan=weighted(z);
  assert.ok(connected(plan));
  return bench(plan,(c,drive)=>{
    drive(240);
    const mean=(front,key)=>c.tires.filter(n=>n.front===front).reduce((s,n)=>s+n[key],0)/2;
    const pitch=Math.atan2(c.forward.y,c.up.y)*180/Math.PI;
    const front=mean(true,'compression'),rear=mean(false,'compression');
    const f=mean(true,'normalLoad'),r=mean(false,'normalLoad');
    near(2*(f+r),c.mass*GRAVITY,1);
    for(const n of c.tires)near(n.loadRatio,n.normalLoad/(PARTS.wheel.ratedKg*GRAVITY));
    const ratio=c.frontWeightRatio;
    if(z)assert.match(c.weightAdvice,z<0?/车头偏重/:/车尾偏重/);
    c.rb.setLinvel(new V(0,0,-24),true);c.read();
    drive(56,{turn:.6,throttle:1});
    return {ratio,front,rear,pitch,f,r,yaw:Math.abs(c.omega.y)};
  });
});
const [nose,mid,tail]=distribution;
assert.ok(nose.front-nose.rear>=.08&&nose.pitch< -2&&nose.ratio>.6);
assert.ok(tail.rear-tail.front>=.08&&tail.pitch>2&&tail.ratio<.4);
near(mid.front,mid.rear,.001);near(mid.pitch,0,.1);near(mid.ratio,.5);
assert.ok(nose.yaw<mid.yaw*.85);
console.log('front share / sag front & rear m / pitch deg / wheel loads N / turn rad/s',
  distribution.map(r=>Object.values(r).map(round)));
const ramp=new Arena();
try{
  const pitches=[-2,0,2].map(z=>{
    const c=new Vehicle(weighted(z),ramp);
    for(let i=0;i<1200&&c.s<78;i++)c.step({throttle:1});
    assert.ok(c.s>=78&&c.air>0&&!c.contacts&&!c.debris.length);
    const pitch=Math.atan2(c.forward.y,c.up.y)*180/Math.PI;
    c.dispose();return pitch;
  });
  assert.ok(pitches[0]+1<pitches[1]&&pitches[1]+1<pitches[2]);
  console.log('first ramp · pitch at 78 m, front / centre / aft',pitches.map(round));
}finally{ramp.free();}

// 3. Real barriers, contact events and CCD. A narrow fixture isolates the
// centre part. Keep mass equal by moving the same guard to the opposite end.
const crashBase=[...platform,part('stabilizer',0,1,1),part('frame',0,0,2)];
function wallTest(plan,test,kind='wall'){
  return bench(plan,(c,drive,a)=>{
    const wall=a.world.createCollider(R.ColliderDesc.cuboid(.39,4,.5).setTranslation(0,2,-4));
    a.types.set(wall.handle,{kind});
    const events=[];
    const strike=speed=>{
      c.rb.setRotation(new Quaternion(),true);c.rb.setTranslation(new V(0,1.06,0),true);
      c.rb.setAngvel(new V(),true);c.rb.setLinvel(new V(),true);c.read();drive(180);
      events.length=0;
      c.rb.setLinvel(new V(0,0,-speed),true);c.read();
      drive(36,{},(t,d)=>events.push({t,...d}));
      const collision=events.find(e=>e.t==='impact');
      assert.ok(collision,'missing contact event');
      return collision;
    };
    return test(c,strike,events,drive);
  });
}
const target=(type='frame',guard=false,...extra)=>[...crashBase,part('bumper',1,0,guard?-2:2),
  ...extra,part(type,0,0,-2)];
wallTest(target(),(c,strike)=>{
  strike(8);
  assert.ok(c.integrity===1&&c.nodes.every(n=>n.hp===n.maxHp)&&!c.debris.length);
  c.fragile=false;strike(43);
  assert.ok(c.integrity===1&&!c.debris.length);
});
// High tangential velocity alone must never turn a scrape into a heavy hit.
bench(target(),(c,drive,a)=>{
  drive(240);
  a.world.createCollider(R.ColliderDesc.cuboid(100,2,.5).setTranslation(0,2,-4));
  c.rb.setLinvel(new V(28,0,-8),true);c.read();
  let peak=0;
  drive(36,{},(t,d)=>{if(t==='impact')peak=Math.max(peak,d.vClose);});
  assert.ok(peak>7&&peak<9.5&&c.integrity===1&&!c.debris.length);
});
// Drop an unsprung frame so the floor, not a tyre, absorbs the impact.
for(const speed of [14,22]){
  bench([part('frame',0,0,0),part('seat',0,1,0)],(c,drive)=>{
    c.rb.setLinvel(new V(0,-speed,0),true);c.read();
    let contact;
    drive(12,{},(t,d)=>{if(t==='impact')contact??=d;});
    assert.equal(contact.kind,'ground');near(contact.vClose,speed,1);
    assert.equal(c.integrity<1,speed>16);
    assert.ok(c.nodes.every(n=>n.p.type!=='seat'||n.hp===999));
  });
}
const medium=55/3.6;
const crash=[target(),target('frame',false,...packs,...pair('battery',-1,2),...pair('battery',1,2)),
  target('frame',true),target('bumper')].map(plan=>wallTest(plan,(c,strike,events)=>{
    const n=c.nodes.at(-1),guard=c.nodes[crashBase.length];
    const {vClose,index}=strike(medium);
    assert.equal(index,n.index);near(vClose,medium,.45);
    assert.ok(n.hp>0&&n.hp<n.maxHp&&c.integrity<1&&!c.debris.length);
    assert.equal(events.filter(e=>e.t==='damage'&&e.index===index).length,1);
    assert.ok(c.nodes.every(k=>k===n||k===guard||k.hp===k.maxHp));
    assert.equal(c.worstPart.index,n.index);
    const loss=n.maxHp-n.hp,share=guard.maxHp-guard.hp;
    near(c.integrity,1-(loss+share)/c.initialHp);
    return {kg:c.mass,loss,share,vClose};
  }));
const [plain,loaded,guarded,bumper]=crash;
assert.ok(plain.loss>=30&&plain.loss<55&&loaded.loss>plain.loss*1.3);
near(guarded.loss/plain.loss,.58,.015);near(guarded.share/plain.loss,.30,.015);
near(bumper.loss/plain.loss,.52,.025);
console.log('wall 8 m/s, invulnerable 43 m/s: 0 HP · 55 km/h kg / local HP lost / guard HP lost / closing m/s',
  crash.map(r=>Object.values(r).map(round)));

// A moving hammer can damage a stationary car. Its pre-impact closing speed
// must survive the solver's restitution impulse. Verify the 5.5 m/s threshold.
for(const speed of [5,16]){
  bench(target(),(c,drive,a)=>{
    drive(240);
    const rb=a.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0,1,-4));
    const col=a.world.createCollider(R.ColliderDesc.cuboid(.38,2,.4),rb);
    a.types.set(col.handle,{rb,kind:'hammer'});
    let closing;
    for(let i=1;i<=60&&closing===undefined;i++){
      rb.setNextKinematicTranslation(new V(0,1,-4+speed*STEP*i));
      drive(1,{},(t,d)=>{if(t==='impact')closing=d.vClose;});
    }
    near(closing,speed,.1);
    assert.equal(c.integrity<1,speed>5.5);
  });
}
for(const type of ['frame','battery','wheel']){
  wallTest(target(type),(c,strike,events,drive)=>{
    const n=c.nodes.at(-1),mass=c.mass,center=c.center.clone(),inertia=c.inertia.clone();
    const wheels=c.wheels,capacity=c.maxEnergy,model=makeCar(c.plan);
    try{
      strike(medium);assert.ok(n.hp>0&&n.hp<n.maxHp&&!c.debris.length);
      strike(42);
      assert.equal(n.hp,0);assert.equal(c.debris.length,1);assert.equal(c.debris[0].n,n);
      assert.ok(c.debris[0].rb.isDynamic()&&c.debris[0].rb.linvel().z!==0);
      assert.ok(!c.nodes.includes(n)&&events.some(e=>e.t==='break'&&e.part===type));
      near(c.mass,mass-PARTS[type].mass,.0001);
      assert.ok(c.center.distanceTo(center)>.02&&c.inertia.distanceTo(inertia)>1);
      assert.equal(c.wheels,wheels-Number(type==='wheel'));assert.equal(c.tires.length,c.wheels);
      near(c.integrity,1-n.maxHp/c.initialHp);
      c.sync(model,STEP);
      if(type==='battery'){
        assert.equal(capacity,280);assert.equal(c.maxEnergy,120);assert.equal(c.rechargeRate,8);
        assert.equal(c.batteries,0);near(c.charge,120);near(c.energy,1);
        const broken=events.filter(e=>e.t==='battery_break');
        assert.equal(broken.length,1);assert.equal(broken[0].maxEnergy,120);
        assert.ok(model.children[n.index].userData.cells.every(o=>!o.material.emissiveIntensity));
        const fx=new Particles(new Scene());
        fx.batteryBreak(broken[0].pos);fx.update(STEP);
        assert.ok(fx.mesh.count>0&&fx.pool.some(a=>a.kind==='bolt'&&a.life>0));
        fx.clear();assert.equal(fx.mesh.count,0);
      }
      c.reset();c.sync(model,STEP);
      assert.ok(!c.debris.length&&c.integrity===1&&!c.worstPart&&c.nodes.every(o=>!o.damage&&o.hp===o.maxHp));
      near(c.mass,mass);assert.equal(c.maxEnergy,capacity);near(c.charge,capacity);
      console.log(type,'detached, recomputed, repaired · kg / Wh',round(mass),capacity);
    }finally{disposeTree(model);}
  });
}

// The hit flash, burn, smoke and reset operate on one assembly, without
// duplicating its mesh or modifying a second frame that uses the same finish.
wallTest(target(),(c,strike,events,drive)=>{
  const rig=makeCar(c.plan),fx=new Particles(new Scene());
  try{
    const n=c.nodes.at(-1),mesh=rig.children[n.index].children[0];
    const other=rig.children[0].children[0].material;
    const original=mesh.material.color.clone(),geometry=mesh.geometry;
    assert.notEqual(mesh.material,other);
    strike(23);assert.ok(n.damage>.55&&n.damage<1);
    c.sync(rig,STEP);assert.ok(mesh.material.color.g<original.g);
    assert.ok(other.color.equals(original)&&mesh.geometry===geometry);
    fx.trail(c);fx.update(STEP);assert.ok(fx.pool.some(a=>a.kind==='soot'&&a.life>0));
    c.reset();c.sync(rig,STEP);
    assert.ok(mesh.material.color.equals(original)&&mesh.material.emissive.r===0);
    const fresh=c.nodes.at(-1);
    c.rb.setLinvel(new V(0,0,-medium),true);c.read();
    for(let i=0;i<30&&!fresh.hitTimer;i++)drive(1);
    near(fresh.hitTimer,.14);c.sync(rig,STEP);
    assert.ok(mesh.material.emissive.r>1&&other.emissive.r===0);
    drive(30);c.sync(rig,STEP);near(mesh.material.emissive.r,0);
  }finally{disposeTree(rig);}
});
const bike=PRESETS[5].parts;
bench(bike,(c,drive)=>{
  const rig=makeCar(bike),pack=rig.children[bike.findIndex(p=>p.type==='battery')],cells=pack.userData.cells;
  try{
    assert.ok(pack.scale.x<1&&cells.length===4&&new Set(cells.map(o=>o.material)).size===4);
    for(const [ratio,count] of [[1,4],[.5,2],[.1,1],[0,0]]){
      c.energy=ratio;c.sync(rig,STEP);near(c.charge,ratio*280);
      assert.equal(cells.filter(o=>o.material.emissiveIntensity>0).length,count);
      const {r,g}=cells[0].material.emissive;
      if(ratio===1)assert.ok(g>r);
      if(ratio===.1)assert.ok(r>g);
    }
    c.reset();drive(1);c.sync(rig,STEP);assert.ok(cells.every(o=>o.material.emissiveIntensity>1));
  }finally{disposeTree(rig);}
});
console.log('Kinematic impact, per-part materials, flash, smoke, arcs, narrow battery and R reset OK');

// 4. Isolate jet load on the flat pad. The workshop's full-power estimate
// additionally assumes every tyre is driving, unlike a jet-only burn.
const weight=kg=>Math.min(2.8,Math.max(.75,.65+.35*kg/30));
function endurance(jets,batteries){
  const engines=jets===1?[part('thruster',0,0,2)]:[...pair('thruster',2),...pair('thruster',2,0,2)].slice(0,jets);
  const plan=[...platform,part('stabilizer',0,1,1),...engines,...pair('battery',0,1).slice(0,batteries)];
  return bench(plan,(c,drive)=>{
    const cap=120+160*batteries,rate=8+5*batteries,wf=weight(c.mass);
    const jet=295*jets*.044*(.75+.25*wf),aux=.8*(.8+.2*wf);
    assert.equal(c.maxEnergy,cap);assert.equal(c.rechargeRate,rate);
    drive(120,{boost:true});
    const used=cap-c.charge;near(used,jet+aux);near(c.powerW,-used);
    near(c.boostSeconds,cap/(used+4*1.62*wf));
    let ticks=120;
    while(!c.depleted&&ticks<3000){
      drive(1,{boost:true});ticks++;
      assert.equal(c.boost,!c.depleted);near(c.energy,c.charge/cap);
    }
    assert.equal(c.charge,0);near(ticks*STEP,cap/used,STEP);
    drive(120,{boost:true});near(c.energy,.125);assert.ok(!c.boost&&c.depleted);
    c.powers.energy=c.arena.time+1;drive(100,{boost:true});
    assert.ok(c.boost&&c.charge===cap&&c.energy===1&&!c.depleted&&c.powerW===0);
    return {jets,batteries,cap,used,seconds:ticks*STEP,rate};
  });
}
const power=[[1,0],[1,1],[2,0],[2,1],[4,0],[4,2]].map(args=>endurance(...args));
assert.ok(power[4].used>power[2].used&&power[2].used>power[0].used);
assert.ok(power[4].seconds>2.0&&power[4].seconds<2.3&&power[5].seconds>7.0);
assert.ok(power[1].seconds>2*power[0].seconds&&power[3].seconds>2*power[2].seconds);
const vertical=measure([...platform,part('thruster',0,0,2,0,1)]);
near(vertical.jetW,860*.044*(.75+.25*weight(vertical.mass)));
const hot=measure([...platform,...pair('thruster',2).map(p=>({...p,pitch:1}))]);
assert.ok(hot.cruiseSeconds>14&&hot.boostSeconds<2.5&&hot.highPower);
const heavyChassis=measure([...platform,...pair('wheel',0,0,2)]);
assert.ok(heavyChassis.cruiseSeconds<14&&heavyChassis.boostSeconds>2.5&&heavyChassis.highPower);
console.log('jets / packs / capacity / drain per s / seconds / regen per s',power.map(r=>Object.values(r).map(round)));

// 5. One paid motor per loaded contact. Match mass by replacing two
// 3.2 kg bumpers with tyres and subtract the measured auxiliary load.
assert.deepEqual([PARTS.seat.capacity,PARTS.seat.recharge,PARTS.battery.capacity,PARTS.battery.recharge],[120,8,160,5]);
near(measure([part('seat',0,0,0)]).weightFactor,.75);
const ballast=Array.from({length:49},(_,i)=>part('battery',i%7-3,2,Math.floor(i/7)-3));
near(measure([...platform,...ballast]).weightFactor,2.8);
const axleLoads=[platform,[...platform,...packs],[...platform,...pair('bumper',0,0,2)],
  [...platform,...pair('wheel',0,0,2)],moto].map(plan=>bench(plan,(c,drive)=>{
  drive(240);
  const start=c.charge,wf=weight(c.mass),slope=1+.45*Math.max(0,c.forward.y);
  const expected=c.wheels*(c.moto?1.18:1.62)*wf*slope;
  const gyro=c.gyros*.8*(.8+.2*wf);
  drive(1,{throttle:1});
  assert.equal(c.contacts,c.wheels);
  near(c.weightFactor,wf);near((start-c.charge)/STEP,expected+gyro);near(c.powerW,-expected-gyro);
  return [c.mass,c.wheels,-c.powerW-gyro];
}));
assert.ok(axleLoads[3][0]>axleLoads[2][0]&&axleLoads[3][2]/axleLoads[2][2]>1.5);
assert.ok(axleLoads[1][2]>axleLoads[0][2]*1.18);
console.log('drive only kg / wheels / W',axleLoads.map(row=>row.map(round)));
bench(platform,(c,drive,a)=>{
  drive(240);drive(60,{throttle:1});
  const used=c.maxEnergy-c.charge;
  assert.ok(used>2.5&&!c.boost);
  drive(1,{throttle:-1});
  assert.ok(c.tires.every(n=>n.brake<0&&!n.motor));near(c.powerW,0);
  drive(66);near(c.maxEnergy-c.charge,used);near(c.powerW,0);
  drive(1);near(c.powerW,8);near(c.maxEnergy-c.charge,used-8*STEP);
  drive(60);near(c.charge,c.maxEnergy);near(c.powerW,0);
  c.reset();drive(240);drive(24,{throttle:-1});
  assert.ok(c.energy<1&&c.powerW<0&&c.vel.z>1);
  c.rb.setTranslation(new V(0,10,0),true);c.read();
  const airborne=c.charge;
  drive(80,{throttle:1});assert.equal(c.contacts,0);near(c.charge,airborne);near(c.powerW,0);
  // A physical incline and tyres aligned to its normal, not a mocked pitch.
  const q=new Quaternion().setFromAxisAngle(new V(1,0,0),Math.PI/6);
  a.world.createCollider(R.ColliderDesc.cuboid(30,1,30).setTranslation(0,40,0).setRotation(q));
  a.world.step();
  c.rb.setRotation(q,true);c.rb.setTranslation(new V(0,1.94,0).applyQuaternion(q).add(new V(0,40,0)),true);
  c.rb.setLinvel(new V(),true);c.rb.setAngvel(new V(),true);c.read();
  drive(1,{throttle:1});assert.equal(c.contacts,4);
  near(-c.powerW,4*1.62*weight(c.mass)*1.225);
  console.log('0.5 s forward Wh / reverse, brake, airborne OK / 30° uphill W',round(used),round(-c.powerW));
});
bench([...platform,part('battery',0,0,2),part('stabilizer',0,1,1)],(c,drive)=>{
  drive(240);near(c.powerW,0);
  const gyro=.8*(.8+.2*weight(c.mass));
  c.energy=.5;c.rb.setLinvel(new V(0,0,-10),true);c.read();
  drive(1,{throttle:1});assert.ok(c.powerW< -gyro);
  drive(66);near(c.powerW,-gyro);drive(1);near(c.powerW,13-gyro);
  console.log('moving gyro W / net coast W after 0.55 s',round(gyro),round(c.powerW));
  c.reset();drive(240);c.energy=.5;drive(1);near(c.powerW,13);
  c.reset();c.rb.setTranslation(new V(0,5,0),true);
  c.rb.setRotation(new Quaternion().setFromAxisAngle(new V(0,0,1),.3),true);c.read();
  drive(1);near(c.powerW,-gyro);
});
bench([...platform,...pair('balloon',0,1)],(c,drive)=>{
  const load=2*1.55*(.8+.2*weight(c.mass));
  drive(30);near(c.maxEnergy-c.charge,load*.25);near(c.powerW,-load);
  drive(36,{float:false});near(c.powerW,0);near(c.maxEnergy-c.charge,load*.25);
  drive(1,{float:true});near(c.powerW,8-load);
  console.log('inflated W / folded W / net idle W',round(load),0,round(c.powerW));
});
for(const n of [1,2]){
  bench([...platform,...pair('spring',0,1).slice(0,n)],(c,drive)=>{
    drive(180);
    const events=[],emit=t=>events.push(t),cost=12*Math.sqrt(n);
    c.charge=cost-.01;
    drive(1,{spring:true},emit);assert.deepEqual(events,['low_energy']);assert.equal(c.cooldown,0);
    drive(1);c.charge=80;drive(1,{spring:true},emit);
    near(80-c.charge,cost);assert.ok(c.vel.y>10);assert.deepEqual(events,['low_energy','spring']);
    drive(20,{spring:true},emit);near(80-c.charge,cost);
    console.log('spring count / Wh',n,round(cost));
  });
}

// 6. Exhaust a real pack under load, keep demanding propulsion throughout
// recovery and inspect both the contact forces and the rendered actuators.
const hybrid=[...PRESETS[3].parts,part('spring',0,1,-1)];
bench(hybrid,(c,drive)=>{
  const model=makeCar(hybrid),bag=model.children.find(o=>o.userData.bag).userData.bag;
  const events=[],emit=t=>events.push(t),all={throttle:1,boost:true,float:true,spring:true};
  try{
    drive(180,{float:false});c.charge=.001;
    drive(1,{...all,spring:false},emit);
    assert.ok(c.depleted&&!c.boost&&!c.powered&&!c.inflated);near(c.charge,0);
    c.sync(model,STEP);assert.ok(bag.scale.y<1);
    const rotor=model.children.find(o=>o.userData.rotor).userData.rotor;
    const angle=rotor.rotation.y;
    drive(1,all,emit);
    assert.equal(c.cooldown,0);assert.ok(c.tires.every(n=>!n.motor));
    assert.ok(events.includes('low_energy')&&!events.includes('spring'));
    c.target.set(.5,.86,0);c.rb.resetTorques(false);c.stabilize();
    near(new V().copy(c.rb.userTorque()).length(),0);
    drive(238,all,emit);near(c.energy,.25*239/240);near(c.recoverySeconds,STEP);
    assert.ok(c.depleted&&!c.boost&&!c.inflated&&c.speed<.15&&c.contacts===3);
    c.sync(model,STEP);near(rotor.rotation.y,angle);
    drive(1,all,emit);
    near(c.energy,.25);near(c.recoverySeconds,0);assert.ok(!c.depleted&&c.powered&&c.inflated);
    assert.equal(events.filter(t=>t==='depleted').length,1);
    assert.equal(events.filter(t=>t==='restored').length,1);
    c.sync(model,STEP);assert.ok(bag.scale.y>1);
    c.rb.resetTorques(false);c.stabilize();
    assert.ok(new V().copy(c.rb.userTorque()).length()>1);
    console.log('emergency recovery ticks / Wh / % / idle speed m/s',240,c.charge,100*c.energy,round(c.speed));
    drive(1,{...all,spring:false});assert.ok(c.boost&&c.tires.some(n=>n.motor>0));
    drive(1,all,emit);assert.ok(events.includes('spring')&&c.vel.y>10);
  }finally{disposeTree(model);}
});
bench(platform,(c,drive)=>{
  drive(180);c.rb.setLinvel(new V(0,0,-14),true);c.read();c.energy=0;
  drive(1,{throttle:1,turn:1});
  assert.ok(c.depleted&&c.tires.every(n=>!n.motor&&!n.brake)&&c.tires.some(n=>n.steer));
  const before=c.speed;drive(12,{throttle:-1,turn:1});
  assert.ok(c.speed<before-1&&c.tires.some(n=>n.brake<0)&&c.tires.every(n=>!n.motor));
  c.recharge(.15);assert.ok(c.powered&&!c.depleted);near(c.energy,.15+.25*13/240);
  c.recharge(1);near(c.energy,1);
});

// 7. Use the production trigger volumes, cooldowns and energy integration.
function fixture(arena,kind){
  const o=layout('trials').find(o=>o.kind===kind);
  o.p.set(0,0,0);o.r.set(1,0,0);o.u.set(0,1,0);o.f.set(0,0,-1);o.q.identity();
  arena.extras.push(o);
  return o;
}
bench(platform,(c,drive,a)=>{
  c.charge=0;
  const o=fixture(a,'cell');let hits=0;
  const hit=t=>{if(t==='cell')hits++;};
  drive(1,{},hit);near(c.energy,.45);assert.ok(c.powered);near(o.until-a.time,20);
  drive(2399,{},hit);assert.equal(hits,1);
  c.energy=.1;
  drive(1,{},hit);assert.equal(hits,2);near(c.energy,.55+8*STEP/c.maxEnergy);
  console.log('cell +45%, 20 s respawn, pickups',hits);
});
bench(platform,(c,drive,a)=>{
  c.energy=.2;c.depleted=true;c.rb.setLinvel(new V(0,0,-5),true);c.read();
  fixture(a,'nitro');let hits=0;
  drive(1,{},t=>{if(t==='nitro')hits++;});
  assert.equal(hits,1);near(c.energy,.35);assert.ok(c.powered&&c.speed>45);
});
bench(hybrid,(c,drive,a)=>{
  drive(120,{float:false});c.energy=0;c.depleted=true;
  const box=fixture(a,'item');a.random=()=>.375;
  let reward,jumps=0;
  for(let i=0;i<600;i++){
    drive(1,{throttle:1,boost:true,float:true,spring:i===2||i===245||i===490},(t,d)=>{
      if(t==='item')reward=d;
      if(t==='spring')jumps++;
    });
    assert.ok(c.powered&&!c.depleted&&c.boost&&c.inflated&&c.energy===1&&c.powerW===0);
  }
  assert.equal(reward,'energy');assert.equal(jumps,3);near(c.powers.energy-box.hit,5);
  drive(1,{throttle:1,boost:true});
  assert.ok(!c.infinite&&c.energy<1&&c.powerW<0);
  console.log('infinite energy 600 ticks, free launches',jumps,'tick 601 W',round(c.powerW));
});

// Place a rigid body at a known station, then let the real Race.tick
// dispatch every pickup. The car's COM, local progress and pose agree.
function place(c,point,s,v=new V()){
  c.rb.setTranslation(point.clone().sub(c.center.clone().applyQuaternion(c.q)),true);
  c.rb.setLinvel(v,true);c.rb.setAngvel(new V(),true);c.s=s;c.read();
}
for(const [map,count] of [['parkour',27],['trials',14],['coast',6]]){
  const r=new Race(platform,map,false,'balanced',false,1324),c=r.car;
  try{
    const stations=r.arena.extras.filter(o=>o.kind==='cell');
    assert.equal(stations.length,{parkour:27,trials:9,coast:8}[map]);
    if(r.park)assert.ok(stations.length>=24&&stations.length<=30);
    if(r.trials){
      assert.ok(stations.length>=7&&stations.length<=10);
      for(const stage of [1,3,5,7,9,11,13])assert.ok(stations.some(o=>tower.stage(o.s)+1===stage));
    }
    if(map==='coast')assert.deepEqual(stations.map(o=>o.s),[65,165,255,385,460,620,740,880]);
    const o=stations[0],atCell=o.p.clone().addScaledVector(o.u,1.2);
    place(c,atCell,o.s);c.energy=.1;c.depleted=true;
    const events=[];
    r.tick({},t=>events.push(t));
    assert.ok(events.includes('cell')&&!c.depleted);near(c.energy,.55);
    if(map==='coast'){
      const scene=new Scene(),sync=festival(scene,map),camera={position:atCell};
      sync(r,camera);
      const g=scene.children[0],group=g.children[0];
      near(g.position.distanceTo(o.p),0);assert.ok(!group.visible);
      sync({arena:{extras:r.arena.extras,time:o.until}},camera);assert.ok(group.visible);
      const angle=group.children[0].rotation.y;
      sync({arena:{extras:r.arena.extras,time:o.until+.5}},camera);
      assert.notEqual(group.children[0].rotation.y,angle);disposeTree(scene);
    }
    if(r.park){
      const pad=pads[0];
      place(c,pad.c.clone().addScaledVector(pad.u,.94),pad.s,pad.f.clone().multiplyScalar(5));
      c.energy=.2;r.tick({},t=>events.push(t));assert.ok(events.includes('pad'));near(c.energy,.35);
      r.tick({});near(c.energy,.35);
    }
    const crossed=[];
    for(let i=1;i<=count;i++){
      let p,s;
      if(r.park||r.trials){
        const g=(r.park?gates:tower.gates)[i];
        p=at(g,0,1.25).addScaledVector(g.f,.35);s=g.s+.35;
      }else{
        s=r.coastGates[i-1]+.35;
        const x=roadX(s);p=new V(x,sampleWorldHeight(x,-s).height+1.25,-s);
      }
      place(c,p,s);c.energy=0;
      r.tick({},(t,d)=>{
        if(t==='checkpoint'||t==='gate'){
          assert.ok(c.powered&&!c.depleted);near(c.energy,1);crossed.push(d);
        }
      });
      assert.equal(crossed.length,i,map+' gate '+i);near(c.energy,1);
      if(r.park&&i===12){
        const coin=COINS[0];
        place(c,at(section(coin),0,coinHeight(coin)),coin);c.energy=.15;
        r.tick({},t=>events.push(t));assert.ok(events.includes('ring'));near(c.energy,.4);assert.ok(c.powered);
        r.tick({});near(c.energy,.4);
      }
    }
    assert.equal(r.faults,0);assert.equal(crossed.length,count);
    assert.deepEqual(crossed,map==='coast'?[100,200,300,500,800,950]:Array.from({length:count},(_,i)=>i+1));
    console.log(map,'full-charge gates / cells / pickups',crossed.length,stations.length,events);
  }finally{r.free();}
}
// Every rival must apply the same full charge even when it coasts through
// the gate during a blackout. Use real checkpoint volumes and Race.tick.
for(const map of ['parkour','trials','coast']){
  const r=new Race(moto,map,false,'balanced',true,1324);
  try{
    // A single driver per pass avoids starting a collision in the gate.
    for(const b of r.bots){
      if(r.trials)b.wait=0;
      const g=r.trials?tower.gates[1]:gates[1];
      const s=map==='coast'?100.5:g.s+.5;
      const x=roadX(s);
      const pos=map==='coast'?new V(x,sampleWorldHeight(x,-s).height+1.5,-s):
        at(g,0,1.5).addScaledVector(g.f,.5);
      place(b.car,pos,s);b.s=s;b.car.energy=0;b.car.depleted=true;
      if(r.park)place(r.car,at(section(s-15),0,1.5),s-15);
      r.tick({});
      assert.equal(b.cp,map==='coast'?100:1);assert.ok(b.car.powered&&!b.car.depleted);
      near(b.car.energy,1);
      b.car.rb.setEnabled(false);b.time=r.time;
    }
    console.log(map,'rivals re-powered on first gate',r.bots.length);
  }finally{r.free();}
}
console.log('V8.0 + V8.1 physics OK');

// 8. Wheel family. Isolate the tyre change on one symmetric, ballasted
// long-wheelbase chassis. No jets, gyro, balloons or aerodynamic surfaces.
const family=['small_wheel','wheel','monster_wheel'];
const fields=['radius','mass','hp','peak','brake','maxSpeed','restOff','strokeOff','kMult','gripMult','watts'];
const reference=[
  [.4,1.9,145,135,250,44,-.10,-.08,.99,1.04,.88],
  [.6,3.8,215,198,310,38,.14,.11,1.2,1.12,1.62],
  [.88,8.2,320,335,410,28,.44,.26,1.74,1.30,3.35],
  [.53,2.2,165,235,285,38,.09,.09,.96,1.22,1.18]
];
assert.deepEqual(PARTS.monster_wheel.size,[.88,.92,.96]);
assert.equal(Object.values(PARTS).filter(p=>p.wheel).length,4);
for(const [i,type] of [...family,'moto_wheel'].entries()){
  assert.ok(isWheel({type}));
  assert.deepEqual(fields.map(k=>PARTS[type][k]),reference[i]);
}
assert.ok(!isWheel({type:'frame'})&&!isWheel({type:'unknown'}));
const comparisonPlan=type=>[...[-2,-1,0,1,2].map(z=>part('frame',0,0,z)),
  ...pair('battery',0),...pair('bumper',0,1),part('seat',0,1,0),
  ...[-2,2].flatMap(z=>[...pair('frame',z),...pair(type,z,0,2)])];
const sorted=(rows,key)=>rows[0][key]<rows[1][key]&&rows[1][key]<rows[2][key];
assert.ok(sorted(family.map(t=>PARTS[t]),'ratedKg'));
const mixedPlan=comparisonPlan('monster_wheel');
mixedPlan.find(isWheel).type='small_wheel';
assert.ok(validPlan(mixedPlan)); // Old editor plans need not be random-car candidates.
const monsterRoll=Array.from({length:50},workshopRolls(0)).find(m=>m.parts.some(p=>p.type==='monster_wheel'));
assert.ok(monsterRoll&&roadworthy(monsterRoll.parts));
for(const change of ['mix','crowd','single']){
  const plan=monsterRoll.parts.map(p=>({...p}));
  if(change==='single'){
    for(const p of plan.filter(p=>p.type==='battery').slice(1))p.type='frame';
  }
  else for(const p of plan.filter(p=>isWheel(p)&&p.z===2)){
    if(change==='mix')p.type='wheel';else p.z=-1;
  }
  assert.ok(!roadworthy(plan));
}

// Check real mesh bounds at both decks and the kinematic endpoints from
// full droop through the bump stop, including opposite steering locks.
for(const {parts} of PRESETS){
  for(const floor of [.014,.04]){
    const rig=makeCar(parts);
    try{
      displayCar(rig,parts,floor);
      near(new Box3().setFromObject(rig,true).min.y,floor,1e-5);
      for(const [i,p] of parts.entries()){
        if(!isWheel(p))continue;
        const a=rig.children[i].userData,spec=PARTS[p.type];
        const box=new Box3().setFromObject(a.roll,true);
        near(box.min.y,floor);near(box.max.y-box.min.y,2*spec.radius,.01);
        if(a.moto)continue;
        near(box.max.x-box.min.x,spec.width,.06);
        assert.equal(a.shocks.length,spec.portal?2:1);
        for(const tune of Object.values(SUSPENSION))for(const f of [0,.25,.5,.75,1])for(const angle of [-.53,0,.53]){
          const travel=spec.radius-tune.rest-spec.restOff+f*(tune.stroke+spec.strokeOff);
          moveWheel(a,travel,f*3,angle,1.8);
          near(a.steer.position.y,travel);near(a.hub.position.y,travel);near(a.roll.rotation.x,1.8);
          const end=o=>new V(0,o.scale.y,0).applyQuaternion(o.quaternion).add(o.position);
          for(const bar of a.arms)near(end(bar).distanceTo(a.hub.position),0);
          near(end(a.axle).distanceTo(new V(a.outward*a.stub,travel,0).applyQuaternion(a.steer.quaternion)),0);
          for(const {coil,rod,top} of a.shocks){
            near(rod.position.clone().add(a.hub.position).distanceTo(coil.position),0);
            near(coil.position.y+coil.scale.y,top);near(rod.scale.y,coil.scale.y);
            assert.ok(coil.scale.y>0&&rod.scale.y>0);
          }
          if(a.bridge)near(a.drum.position.y+a.bridge.position.y-spec.portal.radius,
            travel-spec.portal.drop-spec.portal.radius);
        }
      }
    }finally{disposeTree(rig);}
  }
}
for(const plan of [...family.map(comparisonPlan),mixedPlan]){
  bench(plan,(c,drive)=>{
    for(const tune of Object.values(SUSPENSION)){
      c.tune=tune;c.reset();
      near(Math.min(...c.tires.map(n=>c.origin.y+n.base.y+n.travel-n.wheelSpec.radius)),0);
      let rise=0;
      for(let i=0;i<240;i++){drive(1);rise=Math.max(rise,c.vel.y);}
      assert.ok(c.grounded&&c.contacts>=2&&rise<1&&c.speed<.05&&c.up.y>.98&&!c.debris.length);
    }
  });
}
console.log('Display decks, full suspension travel, steering, mixed blueprint and all restart tunes OK');

// A 1.8 m beam fits between the 4 m track's tyres. Only the visible portal
// rollers can carry the load here. This fixture has no tower or route data.
bench(comparisonPlan('monster_wheel'),(c,drive,a)=>{
  const beam=a.world.createCollider(R.ColliderDesc.cuboid(.9,.25,50).setTranslation(0,3.75,0));
  a.world.step();
  c.rb.setTranslation(new V(0,4+c.origin.y,0),true);c.rb.setLinvel(new V(),true);c.read();
  drive(300);
  for(const n of c.tires){
    const {inset,drop,radius}=n.wheelSpec.portal;
    assert.ok(n.contact&&n.normalLoad>0&&n.hitHandle===beam.handle);
    near(Math.abs(n.point.x),2-inset,.001);
    near(n.world.y+n.travel-drop-radius,4,.001);
  }
  drive(120,{throttle:1});
  assert.ok(c.contacts===4&&c.speed>8&&c.charge<c.maxEnergy&&c.integrity===1);
  console.log('1.8 m beam · portal contact x m / 1 s speed m/s',round(c.tires[0].point.x),round(c.speed));
});

// Require an actual steady speed, not a speed cap or a transient peak.
function steady(c,drive,direction){
  let v=c.vel.dot(direction);
  for(let seconds=1;seconds<=50;seconds++){
    drive(120,{throttle:1});
    const next=c.vel.dot(direction);
    assert.ok(!c.boost&&!c.depleted&&!c.infinite&&c.contacts===4&&c.integrity===1);
    if(seconds>=8&&Math.abs(next-v)<.02){
      drive(120,{throttle:1});
      near(c.vel.dot(direction),next,.025);
      assert.ok(!c.depleted&&c.contacts===4);
      return c.vel.dot(direction);
    }
    v=next;
  }
  assert.fail('wheel speed never settled');
}
const flatRuns=family.map(type=>bench(comparisonPlan(type),(c,drive)=>{
  drive(360);
  const spec=PARTS[type],n=c.tires[0];
  const clearance=Math.min(...c.nodes.filter(n=>!n.wheel).map(n=>n.world.y-PARTS[n.p.type].size[1]/2));
  const charge=c.charge,slope=1+.45*Math.max(c.forward.y,0);
  drive(1,{throttle:1});
  const watts=(charge-c.charge)/STEP;
  near(watts,4*spec.watts*weight(c.mass)*slope);
  near(n.motor,spec.peak,.001);near(n.loadRatio,n.normalLoad/(spec.ratedKg*GRAVITY));
  drive(119,{throttle:1});
  const spin=n.spin;drive(1,{throttle:1});
  near(spin-n.spin,n.roadSpeed*STEP/(2*spec.radius));
  const vmax=steady(c,drive,new V(0,0,-1));
  assert.ok(vmax>spec.maxSpeed*.75&&vmax<spec.maxSpeed);
  drive(1,{throttle:-1});near(n.brake,-spec.brake);near(c.powerW,0);
  return {kg:c.mass,clearance,vmax,watts};
}));
assert.ok(sorted(flatRuns,'clearance')&&flatRuns[2].clearance-flatRuns[0].clearance>=.45);
assert.ok(sorted(flatRuns,'watts')&&flatRuns[2].watts>flatRuns[0].watts*4);
assert.ok(sorted(flatRuns.slice().reverse(),'vmax'));
console.log('small / all-terrain / monster · kg, clearance m, wheel-only m/s, launch W',
  flatRuns.map(row=>Object.values(row).map(round)));

for(const angle of [25,28,30]){
  const runs=family.map(type=>bench(comparisonPlan(type),(c,drive,a)=>{
    drive(360);
    const q=new Quaternion().setFromAxisAngle(new V(1,0,0),angle*Math.PI/180);
    const base=new V(0,900,0),up=new V(0,1,0).applyQuaternion(q),along=new V(0,0,-1).applyQuaternion(q);
    a.world.createCollider(R.ColliderDesc.cuboid(10,1,800).setTranslation(...base.toArray()).setRotation(q));
    a.world.step();
    // Reuse static sag, align to the physical ramp and start from zero.
    c.rb.setRotation(q,true);c.rb.setTranslation(base.addScaledVector(up,1+c.origin.y),true);
    c.rb.setLinvel(new V(),true);c.rb.setAngvel(new V(),true);c.read();
    drive(1,{throttle:1});
    near(-c.powerW,4*PARTS[type].watts*c.weightFactor*(1+.45*along.y));
    drive(119,{throttle:1});
    const accel=c.vel.dot(along),vmax=steady(c,drive,along);
    assert.ok(c.up.dot(up)>.99&&c.pos.y>base.y+15&&accel>0);
    return {accel,vmax};
  }));
  assert.ok(sorted(runs,'accel')&&sorted(runs,'vmax'));
  assert.ok(runs[2].accel>runs[0].accel*2&&runs[2].vmax>runs[0].vmax*1.2);
  console.log(angle+'° · first-second m/s², steady m/s',runs.map(row=>Object.values(row).map(round)));
}

// Same 8 m/s approach and 35% throttle on a solid 48 cm step and a
// horizontal 48 cm diameter cylinder. Repeat backwards to test both arcs.
for(const kind of ['step','log'])for(const sign of [1,-1]){
  const rows=family.map(type=>bench(comparisonPlan(type),(c,drive,a)=>{
    const step=kind==='step';
    const shape=step?R.ColliderDesc.cuboid(5,.24,1):R.ColliderDesc.cylinder(5,.24)
      .setRotation(new Quaternion().setFromAxisAngle(new V(0,0,1),Math.PI/2));
    const obstacle=a.world.createCollider(shape.setTranslation(0,.24,-sign*(step?3.55:2.79)));
    drive(300);
    const y=c.origin.y;
    c.rb.setLinvel(new V(0,0,-sign*8),true);c.read();
    let minSpeed=8,rise=0,hits=0,early=false;
    for(let i=0;i<300&&sign*c.s<10;i++){
      const leading=c.tires.filter(n=>n.front===(sign>0));
      const up=c.up.clone(),along=c.forward.clone().multiplyScalar(sign);
      const origins=leading.map(n=>n.world.clone());
      drive(1,{throttle:.35*sign},t=>{if(t==='impact')hits++;});
      // Project on the *pre-step* wheel axis. A pitched centre ray can
      // itself extend beyond the socket's vertical projection on the floor.
      for(const [j,n] of leading.entries()){
        if(!n.contact||n.hitHandle!==obstacle.handle)continue;
        const delta=n.point.clone().sub(origins[j]),offset=delta.dot(along);
        if(offset<.01)continue;
        const {radius}=PARTS[type];
        near(offset,.42*radius);
        const rise=radius-Math.sqrt(radius**2-offset**2);
        near(n.compression,Math.min(n.stroke,n.rest+delta.dot(up)-rise));
        early=true;
      }
      assert.ok(!c.depleted&&!c.boost);
      minSpeed=Math.min(minSpeed,-sign*c.vel.z);rise=Math.max(rise,c.origin.y-y);
    }
    const distance=sign*c.s;
    if(type==='small_wheel')assert.ok(!early&&distance<5&&minSpeed<1&&hits>0);
    else{
      assert.ok(early&&distance>=10&&minSpeed>5&&rise>.15&&c.up.y>.95&&c.contacts>=2);
      assert.equal(hits,0);assert.equal(c.integrity,1);assert.equal(c.debris.length,0);
    }
    return [round(distance),round(minSpeed),round(rise),hits];
  }));
  console.log('0.48 m',kind,sign>0?'forward':'reverse','· m, min m/s, rise m, impacts',rows);
}
console.log('V8.2 physics OK');
