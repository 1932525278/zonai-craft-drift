import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import * as T from '../vendor/three.module.min.js';
import {PRESETS} from '../src/presets.js';
import {PARTS,makeCar,moveWheel,disposeTree} from '../src/parts.js';
import {Vehicle,STEP,GRAVITY,simulate} from '../src/physics.js';
import {Race} from '../src/race.js';
import {Arena} from '../src/arena.js';
import {layout,updateExtras,MACHINE,rewards} from '../src/interactions.js';
import {connected,workshopRolls,roadworthy} from '../src/randomizer.js';
import {climb} from '../src/climber.js';

const V=T.Vector3,round=n=>+n.toFixed(3),deg=a=>round(180*Math.asin(a)/Math.PI);
const bike=PRESETS[5].parts,car=PRESETS[0].parts;
assert.equal(PRESETS.length,6);assert.equal(Object.keys(PARTS).length,11);
assert.ok(connected(bike)&&roadworthy(bike)&&bike.every(p=>p.x===0));
const next=workshopRolls(0),rolls=Array.from({length:50},next);
const narrow=rolls.filter(m=>m.parts.some(p=>p.type==='moto_wheel'));
assert.ok(narrow.length>0&&rolls.every(m=>roadworthy(m.parts)));
console.log('random motorcycle seeds in physics suite',narrow.map(m=>m.seed));
const model=makeCar(bike),wheel=model.children.find(m=>m.userData.moto).userData;
const bounds=new T.Box3().setFromObject(wheel.roll).getSize(new V());
assert.ok(bounds.x<.4&&bounds.y>1.03&&bounds.y<1.1);
moveWheel(wheel,-.52,0,.2,1);const extended=wheel.rod.scale.y;
moveWheel(wheel,.04,2,-.1,2);
assert.ok(extended-wheel.rod.scale.y>.5&&wheel.crown.rotation.y===-.1&&wheel.arms.length===2);
console.log('wheel bounds',bounds.toArray().map(round),'fork m',extended,round(wheel.rod.scale.y));
disposeTree(model);
for(const map of ['parkour','trials'])assert.equal(new Set(layout(map).map(o=>o.kind)).size,5);

// A level instrumented test pad, production driver/tyres/airflow and solver.
// Only the fixture positions and random reward draw are controlled.
function bench(kind='',roll=0){
  const world=new R.World(new V(0,-GRAVITY,0)),queue=new R.EventQueue(true);
  world.timestep=STEP;world.maxCcdSubsteps=4;world.numSolverIterations=6;
  world.createCollider(R.ColliderDesc.cuboid(300,1,300).setTranslation(0,-1,0));world.step();
  const a={map:'bench',queue,world,types:new Map(),objects:[],extras:[],time:0,random:()=>roll,
    start:()=>({pos:new V(),angle:0}),beforeStep(cars){
      this.drivers=cars;this.time+=STEP;updateExtras(this,cars);
    },free(){queue.free();world.free();}};
  if(kind){
    const o=layout('trials').find(o=>o.kind===kind);
    o.p.set(kind==='fan'?-6:0,0,-14);o.f.set(0,0,-1);o.u.set(0,1,0);
    o.r.set(1,0,0);o.q.identity();o.w=10;o.side=kind==='fan'?-1:0;
    a.extras.push(o);
  }
  return a;
}
for(const turn of [-1,1]){
  const a=bench(),c=new Vehicle(bike,a);
  const input={throttle:1};
  for(let i=0;i<155;i++)c.step(input);
  for(let i=0;i<80;i++)c.step({...input,turn});
  const lean=deg(-c.right.y);
  console.log('turn',turn,'lean deg',lean,'heading x',round(c.forward.x),'km/h',round(c.speed*3.6));
  assert.ok(turn*lean>=12&&turn*lean<=31&&turn*c.forward.x>.1&&c.contacts>0);
  a.free();
}
for(const pitch of [-1,1]){
  const a=bench(),c=new Vehicle(bike,a);
  for(let i=0;i<125;i++)c.step({throttle:1});
  let front=0,rear=0,peak=0;
  for(let i=0;i<66;i++){
    c.step({throttle:1,pitch});
    front+=Number(c.tires[0].contact);rear+=Number(c.tires[1].contact);
    peak=Math.max(peak,pitch*deg(c.forward.y));
  }
  console.log('pitch',pitch,'peak deg',pitch*peak,'front/rear contact ticks',front,rear);
  assert.ok(peak>5&&(pitch===1?front<rear:front>rear));
  a.free();
}
for(const [i,type] of rewards.entries()){
  const a=bench('item',(i+.2)/4),c=new Vehicle(car,a);
  let event,hits=0;
  for(let j=0;j<350&&!event;j++)c.step({throttle:1,boost:true},(t,d)=>{if(t==='item'){event=d;hits++;}});
  assert.equal(event,type);
  const duration=c.powers[type]-a.time;
  assert.ok(Math.abs(duration-[4.5,4,3.5,1.6][i])<1e-6);
  console.log(type,'seconds',round(duration),'km/h',round(c.speed*3.6),'energy',round(c.energy));
  if(i===0){
    assert.ok(c.shield);
    const spawn=(kind,desc,shape,d)=>{
      const rb=a.world.createRigidBody(desc.setTranslation(...c.pos.clone().addScaledVector(c.forward,d).toArray()));
      a.world.createCollider(shape.setMass(6).setCollisionGroups(MACHINE),rb);
      a.objects.push({rb,kind,active:true});return rb;
    };
    const hammer=spawn('hammer',R.RigidBodyDesc.kinematicPositionBased(),R.ColliderDesc.ball(2.45),5.2);
    const ball=spawn('boulder',R.RigidBodyDesc.dynamic(),R.ColliderDesc.ball(1.9),4.6);
    const rival=new Vehicle(bike,a);
    rival.rb.setTranslation(c.origin.clone().addScaledVector(c.right,3.2),true);rival.read();
    const before=c.speed;
    simulate(a,[{car:c,input:{}},{car:rival,input:{}}]);
    console.log('repelled upwards m/s',...[hammer,ball,rival.rb].map(rb=>round(rb.linvel().y)));
    assert.ok(hammer.isDynamic()&&hammer.linvel().y>5&&ball.linvel().y>5&&rival.vel.y>6);
    for(let j=0;j<18;j++)c.step({throttle:1});
    assert.ok(c.speed>before*.93&&Math.abs(c.vel.y)<2&&!c.debris.length);
    for(let j=0;j<535;j++)c.step({});
    assert.ok(!c.shield);
  }
  if(i===1){
    for(let j=0;j<470;j++)c.step({boost:true});
    assert.ok(c.energy===1&&c.boost);
    for(let j=0;j<25;j++)c.step({boost:true});
    assert.ok(c.energy<1);
  }
  if(i===2)assert.ok(c.speed-c.incoming.length()>12);
  assert.equal(hits,1);a.free();
}
// Score and refresh through Race.tick and an actual CP0 pickup.
{
  const r=new Race(bike,'trials',true,'balanced',false,1324);
  let item;
  for(let j=0;j<540&&!item;j++)r.tick(climb(r.car),(t,d)=>{if(t==='item')item=d;});
  assert.equal(item,'coins');assert.equal(r.score,500);
  const box=r.arena.extras[0];assert.ok(Math.abs(box.until-r.time-20)<.0001);
  console.log('coins',r.score,'refresh',round(box.until-r.time));r.free();
}
for(const kind of ['bounce','nitro']){
  const a=bench(kind),c=new Vehicle(car,a);
  let y=null,peak=-Infinity,change;
  for(let j=0;j<460;j++){
    c.step({throttle:1},t=>{if(t===kind)y=c.pos.y;});
    if(y!=null){change??=c.vel.clone().sub(c.incoming);peak=Math.max(peak,c.pos.y-y);}
  }
  console.log(kind,'rise m',round(peak),'delta m/s',change?.toArray().map(round));
  assert.ok(kind==='bounce'?peak>=7:-change.z>14);a.free();
}
for(const plan of [car,PRESETS[4].parts,PRESETS[3].parts]){
  const trace=wind=>{
    const a=bench(wind?'fan':''),c=new Vehicle(plan,a);
    if(c.lift)c.float=false;
    let max=0;
    for(let j=0;j<221;j++){
      c.step({throttle:1});max=Math.max(max,Math.abs(c.omega.y));
    }
    const x=c.pos.x;a.free();return [x,max];
  };
  const [x,yaw]=trace(true),[x0]=trace(false);
  console.log('wind displacement m, peak yaw rad/s',round(x-x0),round(yaw));
  assert.ok(x-x0>1&&yaw>.005);
}
for(const fast of [false,true]){
  const race=new Race(bike,'trials',true,'balanced',false,42,2),c=race.car;
  const o=race.arena.extras.find(o=>o.kind==='brick');
  let dv=0;
  for(let i=0;i<1000&&!o.blocks.length;i++){
    race.tick({throttle:fast||c.speed<4?1:0});
    dv=c.incoming.length()-c.speed;
  }
  const pieces=o.blocks;
  if(fast){
    assert.equal(race.score,150);assert.equal(pieces.length,12);
    assert.equal(new Set(pieces.map(rb=>rb.handle)).size,12);
    assert.ok(pieces.every(rb=>rb.isDynamic())&&dv>1);
    for(let j=0;j<46;j++)race.tick({});
    const ranges=pieces.map(rb=>rb.translation().y);
    const spread=Math.max(...ranges)-Math.min(...ranges);
    console.log('brick bodies',pieces.length,'speed loss',round(dv),'spread m',round(spread));
    assert.ok(spread>1);
    for(let j=0;j<480;j++)race.tick({});
    assert.equal(o.blocks.length,0);
  }else{
    console.log('slow blocked at m',round(c.s),'speed',round(c.speed));
    assert.ok(c.s>320&&c.s<o.s&&c.speed<1&&!pieces.length);
  }
  race.free();
}
console.log('V7 physics OK');
