// node checks/v9-highland.mjs — production Rapier, 120 Hz, no browser required.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion,Group,Raycaster} from '../vendor/three.module.min.js';
import {Arena,STEP} from '../src/arena.js';
import {Vehicle} from '../src/physics.js';
import {PRESETS} from '../src/presets.js';
import {Race} from '../src/race.js';
import {trailInput} from '../src/ai.js';
import * as H from '../src/highland.js';
import {mountains} from '../src/valley.js';
import {layout} from '../src/interactions.js';

const round=x=>+x.toFixed(3);
const near=(x,y,tol=.0001)=>assert.ok(Math.abs(x-y)<tol,x+' vs '+y+' ± '+tol);
const up=new V(0,1,0),down=new V(0,-1,0);
assert.equal(STEP,1/120);assert.equal(H.LENGTH,2400);assert.equal(H.TOTAL,10);
assert.deepEqual(H.CHECKS,Array.from({length:11},(_,i)=>i*240));
assert.deepEqual(H.CHECKS.map(H.altitude),[12,28,58,66,30,46,80,88,100,124,134]);
const terrain=H.terrain(),rocks=H.rocks();
assert.ok(H.STEP_S<=1.5&&H.columns[0]<=-65&&H.columns.at(-1)>=65);
assert.ok(rocks.list.filter(r=>r.kind==='step').length>=50);
assert.equal(layout('highland').filter(o=>o.kind==='cell').length,12);
assert.equal(layout('highland').filter(o=>o.kind==='item').length,6);
const arena=new Arena('highland');
function rayHeight(s,x=0){
  const p=H.point(s,x);p.y=180;
  const hit=arena.world.castRay(new R.Ray(p,down),200,true,R.QueryFilterFlags.ONLY_FIXED);
  assert.ok(hit&&hit.collider.shapeType()===R.ShapeType.TriMesh,'missing terrain '+s);
  return p.y-hit.timeOfImpact;
}
function topology(){
  let upM=0,downM=0,peak=-Infinity,maxGrade=0,steep=0,length=0,previous=H.point(0);
  for(let s=1;s<=H.LENGTH;s++){
    const p=H.point(s);
    length+=Math.hypot(p.x-previous.x,p.z-previous.z);previous=p;
    assert.ok(H.widthAt(s)>=20&&H.widthAt(s)<=26);
    const dy=H.altitude(s)-H.altitude(s-1);
    upM+=Math.max(0,dy);downM+=Math.max(0,-dy);
    if(s>=1200&&s<=1440){
      const grade=Math.atan(dy)*180/Math.PI;
      maxGrade=Math.max(grade,maxGrade);if(grade>=18)steep++;
    }
    peak=Math.max(peak,H.altitude(s));
    if(s%6===0){
      const y=rayHeight(s);
      near(y,H.heightAt(s),.51);
      const x=7*Math.cos(.1*s),q=H.point(s,x),local=H.locate(q.x,q.z,s-12);
      near(local.s,s,.003);near(local.x,x,.003);
    }
  }
  near(length,2400,.03);
  assert.ok(upM>=150&&downM>45&&peak>=130&&steep>25&&maxGrade<=25);
  const relief=[[0,480,595],[595,720,1044],[1044,1440,1536],[1536,1680,1800]];
  for(const [a,b,c] of relief){
    assert.ok(rayHeight(b)-rayHeight(a)>19&&rayHeight(b)-rayHeight(c)>12,'missing crest '+b);
  }
  near(rayHeight(2400),134,.015);
  const pits=H.potholes.map(({s,x})=>H.altitude(s)-rayHeight(s,x));
  assert.equal(pits.length,84);assert.ok(pits.every(d=>d>=.249&&d<=.421));
  const wave=Array.from({length:50},(_,i)=>{
    const s=300+.75*i;
    return rayHeight(s,3.75)-H.altitude(s);
  });
  const range=Math.max(...wave)-Math.min(...wave);
  assert.ok(range>.12&&wave.filter((d,i)=>d*wave[i-1]<0).length>=12);
  // Probe the actual raised facets above the underlying road triangles.
  const protrusion=kind=>rocks.list.filter(r=>r.kind===kind)
    .map(r=>rayHeight(r.s,r.x)-H.heightAt(r.s,r.x));
  const steps=protrusion('step'),stones=protrusion('gravel');
  assert.ok(steps.filter(d=>d>.20).length>=50&&stones.filter(d=>d>.025).length>300);
  const ford=[];
  for(let s=1019;s<=1064;s++){
    const p=H.point(s),sample=H.sampleSurface(p.x,p.z);
    assert.equal(sample.surface,'water');
    near(24-rayHeight(s),sample.waterDepth,.15);
    ford.push(sample.waterDepth);
  }
  assert.ok(Math.min(...ford)>.38&&Math.max(...ford)>.58&&Math.max(...ford)<=.64);
  assert.equal(H.surfaceAt(1540,0).surface,'bridge');
  for(const [a,b,l,r] of H.wetland){
    for(let s=a;s<=b;s++){
      const high=H.surfaceAt(s,r>7?-8:8);
      assert.ok(!high.depth,'no bypass at '+s);
    }
  }
  console.log('terrain',JSON.stringify({length:round(length),climb:round(upM),descent:round(downM),peak:round(peak),
    rockGrade:round(maxGrade),steepMetres:steep,triangles:(terrain.indices.length+rocks.indices.length)/3,
    depressions:pits.filter(d=>d>=.2).length,deepest:round(Math.max(...pits)),washboard:round(range),
    raisedSteps:steps.filter(d=>d>.2).length,pebbles:stones.filter(d=>d>.025).length,
    fordDepth:[Math.min(...ford),Math.max(...ford)].map(round)}));
}

function clearance(){
  const group=new Group(),ray=new Raycaster();
  mountains(group,()=>{});group.updateMatrixWorld(true);
  const ridges=group.children.filter(m=>m.name==='Jade ridge');
  assert.ok(ridges.length>90);
  for(const ridge of ridges)ridge.geometry.computeBoundingBox();
  let casts=0;
  function clear(s,p,dir,length){
    ray.set(p,dir);ray.far=length;casts++;
    assert.equal(ray.intersectObjects(ridges,false).length,0,'ridge intrudes at '+s);
  }
  for(let s=0;s<=H.LENGTH;s+=2){
    const {f,c}=H.section(s);
    for(const x of [-10,0,10])clear(s,H.point(s,x),up,35);
    clear(s,c.addScaledVector(up,1),f.negate().multiplyScalar(15).addScaledVector(up,6).normalize(),19);
  }
  console.log('Ridge clearance:',ridges.length,'peaks,',casts,'rays, 0 intrusions');
}

const types=['small_wheel','wheel','monster_wheel','moto_wheel'];
// Identical sockets, battery and single stabilizer. Only tyres are changed.
// Static placement and velocity are set once before a controlled bench run.
function bench(type,s,x,initial,seconds,throttle){
  const plan=PRESETS[0].parts.map(p=>p.type==='wheel'?{...p,type}:p);
  const car=new Vehicle(plan,arena),row=H.section(s);
  car.rb.setTranslation(H.point(s,x,car.origin.y-H.heightAt(0)),true);
  car.rb.setRotation(new Quaternion().setFromAxisAngle(up,-row.heading),true);
  car.s=s;car.read();
  for(let i=0;i<120;i++)car.step();
  car.rb.setLinvel(row.f.clone().multiplyScalar(initial),true);car.read();
  const start=car.charge;
  let maxDrag=0,maxSubmerge=0,mixed=0,grip,cost,rolling,launch,waterTicks=0,mudTicks=0;
  for(let i=0;i<Math.round(seconds/STEP);i++){
    car.step({throttle},t=>assert.ok(!['cell','item','depleted','invalid'].includes(t),t+' contaminated measurement'));
    const wheels=car.tires;
    if(i===34)({grip,driveCost:cost,rollingMult:rolling}=wheels[0]);
    if(i===59)launch=car.speed;
    maxDrag=Math.max(maxDrag,wheels.reduce((n,w)=>n+w.dragForce,0)/car.mass);
    maxSubmerge=Math.max(maxSubmerge,...wheels.map(n=>n.submerge));
    if(wheels.every(n=>n.lateral<0?n.surface==='mud':n.surface==='gravel'))mixed++;
    if(car.terrainHint==='water')waterTicks++;
    if(car.terrainHint==='mud')mudTicks++;
  }
  const result={speed:car.speed,launch,watts:(start-car.charge)/seconds,yaw:car.omega.y,grip,rolling,cost,maxDrag,maxSubmerge,mixed,waterTicks,mudTicks};
  if(s===900){
    // Continue beyond the fixed-duration comparison to the same exit line
    // for each tyre. Stay in the rut, without taking the gravel bypass.
    for(let i=0;i<15/STEP&&car.s<934;i++){
      car.step({throttle:1,turn:trailInput(car).turn});
      assert.ok(!car.depleted&&Math.abs(H.locate(car.pos.x,car.pos.z,car.s).x)<2);
    }
    assert.ok(car.s>=934,'failed to escape on '+type);
    result.exit=car.speed;
  }
  car.dispose();return result;
}
function compare(){
  const dry=[],mud=[],ford=[];
  for(const [i,type] of types.entries()){
    dry.push(bench(type,0,0,0,1.45,1));
    // The last upstream energy pickup is at s=896. Start beyond its trigger.
    mud.push(bench(type,900,0,0,1.45,1));
    ford.push(bench(type,1010,0,24,1,0));
    const m=mud[i],f=ford[i];
    near(m.grip,[.36,.74,.92,.62][i]);near(m.rolling,[2.8,1.45,1.15,1.65][i]);
    near(m.cost,[1.35,1.16,1.08,1.2][i]);near(f.grip,[.48,.78,.9,.7][i]);
    near(f.cost,[1.22,1.12,1.06,1.15][i]);
    assert.ok(m.mudTicks>160&&f.waterTicks>80);
    assert.ok(m.watts>dry[i].watts*1.04&&f.maxDrag>0&&f.speed<24);
    console.log(type,JSON.stringify({mudLaunch:round(m.launch),mudAt1_45s:round(m.speed),mudExit:round(m.exit),
      dryW:round(dry[i].watts),mudW:round(m.watts),fordAt1s:round(f.speed),maxFluidDecel:round(f.maxDrag),submerge:round(f.maxSubmerge)}));
  }
  for(const i of [1,2])for(const key of ['grip','launch','speed','exit'])assert.ok(mud[0][key]<mud[i][key]*.70,key);
  assert.ok(mud[0].watts>dry[0].watts*1.23);
  assert.ok(24-ford[0].speed>(24-ford[2].speed)*2&&ford[0].speed<ford[1].speed&&ford[1].speed<ford[2].speed);
  assert.ok(ford[0].maxSubmerge>.2&&ford[2].maxSubmerge<.05&&ford[0].maxDrag>ford[2].maxDrag*5);
  const split=bench('small_wheel',885,5.65,14,28*STEP,0);
  assert.equal(split.mixed,28);assert.ok(split.yaw>.045);
  console.log('left mud / right gravel',split.mixed,'ticks, left yaw rad/s',round(split.yaw));
}
try{topology();clearance();compare()}finally{arena.free()}

for(const preset of [2,0]){
  const model=PRESETS[preset],race=new Race(model.parts,'highland',true,'balanced',false,941),c=race.car;
  const gates=[],cells=new Set(),seen=new Set();
  let min=1,peak=0,diff=0,plus=0,minus=0;
  try{
    for(let i=0;i<120*165&&!race.finished;i++){
      const {turn,throttle}=trailInput(c);
      const before=c.energy;
      assert.ok(Math.abs(turn)<=1&&[-1,0,1].includes(throttle));
      race.tick({turn,throttle},(t,d)=>{
        assert.ok(!['invalid','depleted','fall','break'].includes(t),t+' at '+c.s);
        if(t==='checkpoint'){near(c.energy,1);gates.push(d)}
        if(t==='cell'){
          near(c.energy,Math.min(1,before+.45));assert.ok(c.energy>before);
          cells.add(race.arena.extras.find(o=>o.p===d).s);
        }
      });
      min=Math.min(c.energy,min);peak=Math.max(peak,H.altitude(c.s));
      if(c.terrainHint)seen.add(c.terrainHint);
      if(c.s>255&&c.s<466){
        const delta=c.tires[0].compression-c.tires[1].compression;
        diff=Math.max(diff,Math.abs(delta));
        if(delta>.11)plus++;if(delta<-.11)minus++;
      }
    }
    console.log(model.name,JSON.stringify({time:round(race.time),cp:race.checkpoint,peak:round(peak),minPct:round(100*min),
      score:race.score,faults:race.faults,cells:cells.size,FL_FR:round(diff),plus,minus}));
    near(peak,134,1e-6);
    assert.ok(race.finished&&race.checkpoint===10&&race.faults===0&&min>0);
    assert.ok(c.pos.y>=134&&c.pos.y<=136&&Math.abs(c.s-2400)<1);
    assert.deepEqual(gates,[1,2,3,4,5,6,7,8,9,10]);
    assert.equal(cells.size,12);assert.ok(diff>.2&&plus>20&&minus>20);
    assert.deepEqual(seen,new Set(['mud','rock','gravel','water']));
  }finally{race.free()}
}
const race=new Race(PRESETS[2].parts,'highland',true,'balanced',true,123);
try{
  let depleted=0;
  race.onRivalEvent=(bot,t)=>{if(t==='depleted')depleted++;assert.notEqual(t,'invalid')};
  assert.equal(race.bots.length,4);
  for(let i=0;i<120*280&&race.bots.some(b=>b.time==null);i++)race.tick({});
  for(const b of race.bots){
    console.log(b.name,b.model,b.cp+'/10',round(b.time),'s, restarts',b.restarts);
    assert.ok(b.cp===10&&b.time<270&&b.restarts===0&&b.car.s>=2400);
  }
  assert.equal(depleted,0);
  race.setAI(false);assert.equal(race.bots.length,0);
  for(let cp=0;cp<10;cp++){
    race.car.reset(cp);
    near(race.car.s,240*cp);near(race.car.energy,1);
  }
}finally{race.free()}
console.log('V9 highland physics OK at 120 Hz');
