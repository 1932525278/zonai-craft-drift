import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion as Q} from '../vendor/three.module.min.js';
import {Vehicle,measure,STEP,GRAVITY} from '../src/physics.js';
import {Race} from '../src/race.js';
import {part,PRESETS,copyPlan} from '../src/presets.js';
import {validPlan,PARTS,makeCar,disposeTree,overlap} from '../src/parts.js';
import {gates,section,LOOP,RADIUS} from '../src/track.js';

const [suv,rocket,moto,boat]=PRESETS.map(p=>p.parts);
assert.equal(R.version(),'0.21.0');
assert.equal(STEP,1/120);assert.equal(GRAVITY,21.5);
assert.deepEqual(Object.values(PARTS).map(p=>p.mass),[2.2,2.6,2,1.6,.65,1.6,2,1.5,1.2,1]);
const near=(a,b,tol=.0001)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const fixed=x=>+x.toFixed(3);
const valid=c=>{
  assert.ok(Number.isFinite(c.pos.lengthSq()+c.vel.lengthSq()+c.omega.lengthSq()+c.q.lengthSq()));
  assert.ok(c.speed<240&&c.omega.length()<180);
  near(c.q.length(),1);
};
function sample(plan,fn){
  assert.ok(validPlan(plan));
  const c=new Vehicle(plan);
  try{
    assert.equal(c.rb.numColliders(),plan.length);
    assert.ok(c.rb.isCcdEnabled());
    assert.equal(c.world.gravity.y,-21.5);near(c.world.timestep,STEP);
    near(c.mass,measure(plan).mass);near(c.center.distanceTo(measure(plan).center),0);
    assert.ok(c.inertia.toArray().every(n=>n>0));
    assert.ok(c.nodes.every(n=>n.col.shapeType()===R.ShapeType.Cuboid));
    return fn(c);
  }finally{c.arena.free();}
}
function steps(c,n,input={},listen=()=>{}){
  for(let i=0;i<n;i++){
    c.step(typeof input==='function'?input(i):input,(t,d)=>{assert.notEqual(t,'invalid');listen(t,d);});
    valid(c);
  }
}
for(const {parts} of PRESETS){
  const car=makeCar(parts);
  assert.equal(car.children.length,parts.length);
  car.traverse(o=>{if(o.geometry)assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));});
  disposeTree(car);
  sample(parts,c=>{
    c.float=false;steps(c,240);assert.equal(c.contacts,c.wheels);
    assert.ok(c.up.y>.99&&c.speed<.08);
    c.reset();steps(c,180,{turn:1,throttle:1});assert.ok(c.pos.x>1);
    c.reset();steps(c,170,{turn:-1,throttle:1,drift:true});assert.ok(c.drifting&&c.pos.x<0);
    c.reset();steps(c,120,{throttle:-1});assert.ok(c.pos.z>3);
  });
}
// Identical kick at the same instant on a top-heavy two-wheeler.
const high=[part('wheel',0,0,1),part('wheel',0,0,-1),part('frame',0,0,0),part('frame',0,1,0),part('seat',0,2,0)];
const kick=plan=>sample(plan,c=>{
  steps(c,80);c.rb.applyTorqueImpulse(new V(0,0,2),true);steps(c,520);return c.up.y;
});
const no=kick(high),yes=kick([...high,part('stabilizer',0,1,1)]);
console.log('Rapier',R.version(),'up.y without / with gyro',fixed(no),fixed(yes));
assert.ok(no<.3&&yes>.99);
for(const plan of [rocket,moto])sample(plan,c=>{
  steps(c,100);
  const floor=c.pos.y;let fires=0,peak=0;
  const event=t=>{if(t==='spring')fires++;};
  steps(c,1,{spring:true},event);
  const launch=c.vel.y;assert.ok(launch>14);
  for(let i=0;i<215;i++){
    steps(c,1,{spring:i%2===0},event);peak=Math.max(peak,c.pos.y-floor);
  }
  assert.equal(fires,1);assert.ok(peak>4);assert.ok(c.cooldown<=STEP+.00001);
  steps(c,3);steps(c,1,{spring:true},event);assert.equal(fires,2);
  console.log('spring m/s, m',fixed(launch),fixed(peak));
});
const core=suv.filter(p=>p.type!=='thruster');
const engine=part('thruster',2,0,0);
const boost=plan=>sample(plan,c=>{
  steps(c,60);const floor=c.pos.y;
  steps(c,180,{boost:true});return [c.omega.y,c.pos.y-floor,c.pos.x];
});
const yaw=boost([...core,engine]),even=boost([...core,engine,part('thruster',-2,0,0)]);
const vertical=boost([...core,part('thruster',0,2,0,0,1)]);
assert.ok(Math.abs(yaw[0])>.45);assert.ok(Math.abs(even[0])<.01&&Math.abs(even[2])<.1);
assert.ok(vertical[1]>5);
const rise=sample(boat,c=>{
  const start=c.pos.y;steps(c,800);assert.ok(c.pos.y-start<32&&!c.grounded);return c.pos.y-start;
});
assert.ok(rise>6);
console.log('yaw offset/symmetric rad/s, vertical jet m, four balloons m',...[yaw[0],even[0],vertical[1],rise].map(fixed));

// The force events must come from actual contact with each obstacle. The
// pendulum fixture is placed just under its path. Other tests drive from a gate.
for(const kind of ['hammer','arm','boulder'])for(const fragile of [true,false])sample(suv,c=>{
  const cp=kind==='boulder'?4:1;
  c.reset(cp);c.fragile=fragile;
  if(kind==='hammer'){
    c.rb.setTranslation(section(217).c.add(new V(0,.91,0)),true);c.read();
  }
  const mass=c.mass;let impulse=0;
  for(let j=0;j<800&&!impulse;j++)steps(c,1,{throttle:kind==='hammer'?0:1},(t,d)=>{
    if(t==='impact'&&d.kind===kind&&d.impulse>100)impulse=Math.max(impulse,d.impulse);
  });
  assert.ok(impulse>100);assert.ok(c.speed>1);
  if(fragile){
    assert.ok(c.debris.length&&c.mass<mass);
    const {rb,n}=c.debris[0];
    assert.ok(rb.isDynamic()&&rb.isCcdEnabled()&&rb.handle!==c.rb.handle);
    assert.ok(c.nodes.some(n=>n.p.type==='seat')&&n.p.type!=='seat');
    near(c.mass+PARTS[n.p.type].mass,mass);assert.equal(c.rb.numColliders(),c.nodes.length);
    const p=new V().copy(rb.translation());steps(c,12);
    assert.ok(p.distanceTo(rb.translation())>.025);
    c.reset(cp);assert.ok(!rb.isValid()&&!c.debris.length);near(c.mass,mass);
    assert.equal(c.nodes.length,suv.length);assert.equal(c.wheels,4);
  }else{assert.equal(c.debris.length,0);near(c.mass,mass);}
  console.log(kind,fragile?'break + restore':'solid','N·s',fixed(impulse));
});
sample(suv,c=>{
  c.rb.setTranslation(new V(0,135,0),true);c.read();steps(c,360);
  assert.ok(c.debris.length>0);assert.ok(c.pos.y>91);
});
// Zero speed, inverted, wheels against the actual crown. No suction.
sample(suv,c=>{
  const frame=section(LOOP+Math.PI*RADIUS);
  c.rb.setTranslation(frame.c.clone().addScaledVector(frame.u,.74),true);
  c.rb.setRotation(new Q(Math.SQRT1_2,0,Math.SQRT1_2,0),true);c.read();
  const y=c.pos.y;steps(c,1);assert.ok(c.contacts>0);
  steps(c,109);assert.ok(c.pos.y<y-6&&!c.contacts);console.log('slow crown drop m',fixed(y-c.pos.y));
});
const run=new Race(suv,'parkour');
while(run.checkpoint===0&&run.time<8)run.tick({throttle:1});
assert.equal(run.checkpoint,1);
run.car.rb.setTranslation(new V(40,41,-149),true);
run.tick({});assert.equal(run.faults,1);assert.equal(run.rescue,30);
for(let i=0;i<29;i++)run.tick({});
assert.equal(run.rescue,1);run.tick({});
assert.equal(run.rescue,0);assert.ok(run.car.pos.distanceTo(gates[1].c)<2);
run.free();
const bad=copyPlan(suv);bad.push(bad[0]);assert.ok(!validPlan(bad));
assert.ok(!validPlan([part('seat',4,0,0)])&&!validPlan([part('frame',0,0,0)]));
assert.ok(overlap(part('balloon',0,0,0),part('frame',0,1,0)));
console.log('respawn 30/120 s, blueprint checks OK');
