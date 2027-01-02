// This driver is deliberately limited to the controls that a player has.
// No reset, writes to the vehicle, time, inventory, RNG or checkpoint state.
import assert from 'node:assert/strict';
import {Race} from '../src/race.js';
import {PRESETS} from '../src/presets.js';
import {STEP,simulate} from '../src/physics.js';
import {climb} from '../src/climber.js';
import * as tower from '../src/trials.js';

const bike=PRESETS[5].parts;
const samples=Array.from({length:tower.LENGTH+1},(_,i)=>tower.section(i));
assert.equal(tower.TOTAL,14);assert.equal(tower.gates.length,15);
assert.equal(tower.gates[0].c.y,24);
assert.equal(tower.peak,342);
let length=0,min=Infinity,pair,grade=0;
for(let i=0;i<samples.length;i++){
  const a=samples[i].c;
  if(i){length+=a.distanceTo(samples[i-1].c);grade=Math.max(grade,a.y-samples[i-1].c.y);}
  for(let j=i+24;j<samples.length;j++){
    const b=samples[j].c,space=a.distanceTo(b)-(tower.width(i)+tower.width(j))/2;
    if(space<min){min=space;pair=[i,j];}
  }
}
assert.ok(length>=1950&&length<=2300&&grade===1&&min>3);
assert.equal(tower.width(1990),1.8);assert.equal(tower.width(10),3.4);
const gaps=tower.gaps;
assert.ok(tower.decks.every(deck=>deck.tiles.every(tile=>!gaps.some(([a,b])=>tile.s+.5>a&&tile.s+.5<b))));
// Triangle pairs on separated road sections. The separating axis test also
// catches coplanar overlap. Adjacent triangles can share a vertex or edge.
const triangles=[];
for(const deck of tower.decks){
  for(let k=0;k<deck.indices.length;k+=3){
    const v=[0,1,2].map(j=>samples[0].c.clone().fromArray(deck.vertices,deck.indices[k+j]*3));
    const e=v.map((p,j)=>v[(j+1)%3].clone().sub(p)),n=e[0].clone().cross(e[1]);
    assert.ok(n.y>0);
    const min=v[0].clone().min(v[1]).min(v[2]),max=v[0].clone().max(v[1]).max(v[2]);
    triangles.push({s:deck.tiles[Math.floor(k/6)].s,v,e,n,min,max});
  }
}
let candidates=0,overlaps=0;
for(let i=0;i<triangles.length;i++){
  const a=triangles[i];
  for(let j=i+1;j<triangles.length;j++){
    const b=triangles[j];
    if(a.s+1>=b.s||a.max.y<b.min.y||a.min.y>b.max.y||a.min.x>b.max.x||
       b.min.x>a.max.x||a.min.z>b.max.z||b.min.z>a.max.z)continue;
    candidates++;
    const axes=[a.n,b.n,...a.e.flatMap(edge=>[a.n,...b.e].map(f=>f.clone().cross(edge))),
      ...b.e.map(edge=>edge.clone().cross(b.n))];
    if(!axes.some(axis=>{
      const p=a.v.map(v=>v.dot(axis)),q=b.v.map(v=>v.dot(axis));
      return Math.max(...p)<Math.min(...q)-1e-7||Math.max(...q)<Math.min(...p)-1e-7;
    }))overlaps++;
  }
}
console.log('geometry',JSON.stringify({length:+length.toFixed(2),levels:tower.levels,grade,triangles:triangles.length,
  candidates,overlaps,minSampleMargin:+min.toFixed(3),pair}));
assert.equal(overlaps,0);

// A standing start activates a different set of bodies than riding through.
for(let k=0;k<tower.TOTAL;k++){
  const test=new Race(bike,'trials',true,'balanced',false,100,k);
  try{
    for(let j=0;j<100;j++)test.tick({throttle:1});
    assert.ok(test.car.s>tower.CHECKS[k]+4&&test.car.contacts>0);
  }finally{test.free();}
}
console.log('14/14 independent practice launches');
const race=new Race(bike,'trials',true,'balanced',false,1324);
const cp=[],events={},car=race.car;
let high=0,maxTilt=0,steering=0,gradeTicks=0,minEnergy=1;
try{
  for(let i=0;i<240/STEP&&!race.finished;i++){
    const input=climb(car);
    assert.ok(Math.abs(input.turn)<=1&&Math.abs(input.pitch)<=1&&[-1,0,1].includes(input.throttle));
    if(Math.abs(input.turn)>.1)steering++;
    race.tick(input,(type,d)=>{
      assert.notEqual(type,'invalid');
      events[type]=(events[type]||0)+1;
      if(type==='checkpoint'){
        assert.equal(car.energy,1);
        cp.push(d);
        console.log('CP',d,tower.STAGES[d],race.time.toFixed(2)+'s',car.pos.y.toFixed(2)+'m',car.contacts,'tyres');
      }
    });
    assert.ok(!car.depleted);
    minEnergy=Math.min(minEnergy,car.energy);
    high=Math.max(high,car.pos.y);
    maxTilt=Math.max(maxTilt,Math.abs(car.right.y));
    if(car.s>1398&&car.s<1439&&car.contacts)gradeTicks++;
  }
  console.log('pure input',JSON.stringify({seconds:+race.time.toFixed(3),faults:race.faults,events,
    summit:car.pos.y,high,maxTilt,steering,gradeTicks,score:race.score,attached:car.nodes.length,minPct:+(100*minEnergy).toFixed(2)}));
  assert.ok(!events.depleted&&events.cell>=7);
  assert.deepEqual(cp,tower.CHECKS.slice(1).map((_,i)=>i+1));
  assert.ok(car.pos.y>=tower.peak&&race.finished&&race.faults===0&&events.smash===3&&events.bounce===6&&
    events.finish===1&&!events.break&&gradeTicks>30&&steering>300);
}finally{race.free();}

// Separate deliberate fall by steering off the first beam.
const fall=new Race(bike,'trials',true,'balanced',undefined,1324);
try{
  assert.equal(fall.bots.length,0);
  for(let i=0;i<800&&!fall.rescue;i++)fall.tick({turn:fall.car.s>12?1:0,throttle:1});
  assert.equal(fall.rescue,30);
  let n=0;while(fall.rescue&&n<35){fall.tick({});n++;}
  assert.equal(n*STEP,.25);assert.equal(fall.faults,1);
  assert.ok(fall.car.pos.distanceTo(tower.gates[0].c)<2);
  fall.setAI(true);assert.equal(fall.bots.length,4);
  for(let i=0;i<1500;i++)fall.tick(climb(fall.car));
  const dist=fall.bots.map(b=>+b.s.toFixed(2));
  console.log('rescue',n*STEP,'s, optional rivals at',dist);
  assert.ok(fall.bots.every(b=>b.car.moto&&b.s>15));fall.setAI(false);
  assert.equal(fall.bots.length,0);
}finally{fall.free();}

const escort=new Race(bike,'trials',true,'balanced',true,1324);
try{
  escort.onRivalEvent=(_,type)=>assert.notEqual(type,'depleted');
  for(let tick=0;tick<24000&&!escort.finished;tick++)escort.tick(climb(escort.car));
  assert.ok(escort.finished&&escort.bots.every(bot=>bot.cp>=12&&Number.isFinite(bot.s)));
  console.log('four-rival finish, CP / rescues / station',escort.bots.map(b=>[b.cp,b.restarts,Math.round(b.s)]));
  // The results screen freezes the race. Continue the remaining riders only.
  for(let i=0;i<60/STEP&&escort.bots.some(b=>b.time==null);i++){
    const drivers=[];escort.time+=STEP;
    for(const b of escort.bots)b.before(escort,drivers);
    simulate(escort.arena,drivers);
    for(const b of escort.bots)b.after(escort);
  }
  assert.ok(escort.bots.every(b=>b.cp===14&&b.time!=null&&b.car.energy===1));
  console.log('riders CP / seconds / altitude / rescues',escort.bots.map(b=>[b.cp,+b.time.toFixed(3),+b.pos.y.toFixed(2),b.restarts]));
}finally{escort.free();}

// The other five garage builds use the same steering and pace controller.
// Operate their installed equipment with the player's boost, spring,
// balloon valve and elevator inputs. No start skips or alternate fixtures.
function equipment(c){
  const input=climb(c),s=c.s;
  const truck=c.tires.some(n=>n.p.type==='monster_wheel');
  if(s>=1370&&s<1435&&c.speed<32)input.boost=true;
  if(!c.narrow&&c.springs&&s>=1200&&s<1280){
    input.spring=[1226,1266].some(x=>s>x-14&&s<x-11);
    if(input.spring||c.air>.05)input.boost=c.speed<22;
  }
  if(c.lift)input.float=s>1101&&s<1128||s>=1210&&s<1226||s>=1250&&s<1266||s>=1924&&s<1939;
  // Jump the moving platforms. Heavy builds and low-slung racers need a
  // short burst on the steeper second approach to clear the sliding deck.
  if(!c.narrow&&s>=1050&&s<1200){
    if(c.wings){
      input.spring=input.spring&&s>1084;
      input.boost=s>=1101.15&&s<1112;
    }
    else if(c.fins){
      input.spring=input.spring&&(s<1084||s>1115);
      input.boost=s>=1101&&s<1115;
    }
    else if(truck){
      input.spring=input.spring&&s>1084;
      input.boost=s>=1100&&s<1118;
    }
    else if(c.bumpers)input.boost=s>=1100&&s<1115;
  }
  if(!c.wings&&c.fins&&s>1835&&s<1855)input.boost=true;
  if(c.wings&&(s>450&&s<600||s>=1500&&s<1642||s>2020)){
    input.spring=tower.fungi.some(x=>s>x&&s<x+1);
    if(c.air>0){input.turn=0;input.pitch=-1;}
  }
  if(c.wings&&s>1800&&s<1950&&c.air>0){input.turn=0;input.pitch=1;}
  // The loaded truck cannot clear the whole pendulum arc in one jump.
  // Time its approach, then launch later over the translating blocker.
  if(truck&&s>1838&&s<1855){
    const v=c.vel.dot(tower.section(s).f);
    input.throttle=v<12?1:v>13?-1:0;
  }
  if(truck&&s>1900&&s<1950)input.spring=s>1932.35&&s<1933.35;
  return input;
}
for(const {name,parts} of PRESETS.slice(0,5)){
  const test=new Race(parts,'trials',true,'balanced',false,1324);
  try{
    const gates=[];let min=1;
    for(let tick=0;tick<240/STEP&&!test.finished&&!test.faults;tick++){
      test.tick(equipment(test.car),(t,d)=>{
        if(t==='checkpoint'){gates.push(d);assert.equal(test.car.energy,1);}
        assert.ok(!['break','battery_break','invalid','depleted'].includes(t),name+' '+t);
      });
      min=Math.min(min,test.car.energy);
    }
    assert.ok(test.finished&&test.faults===0&&test.car.pos.y>=tower.peak,name+' stopped at '+test.car.s);
    assert.deepEqual(gates,cp);
    console.log(name,gates.length+'/14, faults',test.faults,test.time.toFixed(3)+'s',test.car.pos.y.toFixed(2)+'m, min',(min*100).toFixed(2)+'%');
  }finally{test.free();}
}
