import assert from 'node:assert/strict';
import {Vehicle} from '../src/physics.js';
import {Race} from '../src/race.js';
import {PRESETS} from '../src/presets.js';
import {gates,passed,LOOP,RADIUS,section,surfaces,lip} from '../src/track.js';
import {roadX} from '../src/coast.js';
const clamp=x=>Math.min(1,Math.max(-1,x)),fixed=n=>+n.toFixed(2);
const valid=c=>{
  assert.ok(Number.isFinite(c.pos.lengthSq()+c.omega.lengthSq()+c.vel.lengthSq()+c.q.lengthSq()));
  assert.ok(c.speed<240&&c.omega.length()<180&&Math.abs(c.q.length()-1)<1e-4);
};
for(const mesh of [...surfaces,lip]){
  assert.ok(mesh.vertices.every(Number.isFinite));
  assert.ok(mesh.indices.every(i=>i<mesh.vertices.length/3));
}
// Each vehicle starts at the real checkpoint with zero velocity. Throttle,
// steering, timing and boost are the only controls. No pose or velocity writes.
function stage(parts,cp,rocket=false){
  const c=new Vehicle(parts,undefined,cp),start=gates[cp];
  c.float=false;
  const wait=cp===1&&(c.wheels===3||c.springs&&!c.wings&&c.wheels===4)?50:0;
  const result={pads:0,jump:0,tilt:[0,0],wall:0,inverted:0,maxY:0,speed:0};
  try{
    for(let i=0;i<1500;i++){
      let turn=0;
      const delta=c.pos.clone().sub(start.c),s=start.s+delta.dot(start.f);
      if([1,4,6].includes(cp)){
        const target=cp===1?(s<197?5.88:s<230?0:-5.88):cp===4?(s>729?1:9.3):7.5;
        const angle=Math.atan2(c.forward.dot(start.r),c.forward.dot(start.f));
        const trike=cp===4&&c.wheels===3;
        turn=clamp((trike?1.7:2)*(Math.atan2(target-delta.dot(start.r),Math.max(8,c.speed*(trike ? .5:.39)))-angle));
      }
      c.step({turn,throttle:i<wait?0:1,boost:rocket||cp===4&&s>640&&s<705},(t,d)=>{
        if(t==='pad')result.pads++;
        if(t==='land')result.jump=Math.max(result.jump,d);
        if(t==='impact'&&d.kind!=='bridge')assert.ok(d.impulse<8);
        assert.ok(!['break','invalid'].includes(t),t);
      });
      valid(c);
      if(cp===2)c.arena.planks.forEach(({rb,hinge},j)=>{
        assert.ok(rb.isDynamic()&&hinge.limitsEnabled());
        result.tilt[j]=Math.max(result.tilt[j],2*Math.asin(Math.abs(rb.rotation().x))*180/Math.PI);
      });
      if(cp===3&&c.contacts&&Math.abs(c.up.y)<.16)result.wall++;
      if(cp===5&&c.contacts&&c.up.y<-.94)result.inverted++;
      result.maxY=Math.max(result.maxY,c.pos.y);result.speed=Math.max(result.speed,c.speed*3.6);
      if(passed(gates[cp+1],c.pos)){
        // A glider can still be airborne when it crosses the gate. Record
        // the lower bound here, and the touchdown distance in v3-physics.
        if(c.wings&&(cp===0||cp===6)){
          assert.ok(c.jumpStart&&c.air>1);
          result.airborne=true;result.jump=c.pos.clone().sub(c.jumpStart).dot(start.f);
        }
        return result;
      }
    }
    assert.fail('Stalled at CP '+cp);
  }finally{c.arena.free();}
}
for(const {parts,name} of PRESETS){
  const [cliff,sweep,deck,wall,rocks,loop,end]=Array.from({length:7},(_,i)=>stage(parts,i));
  assert.ok(cliff.pads===2&&cliff.jump>35);
  assert.ok(deck.tilt.every(x=>x>1&&x<8.5));
  assert.ok(wall.wall>20&&wall.pads===2&&wall.speed>200);
  assert.ok(loop.inverted>10&&loop.pads===3&&loop.maxY>section(LOOP).c.y+RADIUS*1.85);
  assert.ok(end.jump>32&&end.pads===2);
  assert.ok(stage(parts,5,true).inverted>10);
  console.log(name,'7/7; gap m',fixed(cliff.jump)+(cliff.airborne?'+':''),'bridge deg',deck.tilt.map(fixed),
    'wall contact steps',wall.wall,'inverted steps',loop.inverted,'crown Y',fixed(loop.maxY),'final m',fixed(end.jump)+(end.airborne?'+':''));
}
// One uninterrupted Race object. Only use the garage after crossing a gate.
// Each swap retains the actual world, elapsed time, points and moving obstacles.
const route=[0,3,0,0,3,1,2];
const run=new Race(PRESETS[0].parts,'parkour'),seen=[],pads=[];
let victories=0;
const event=(t,d)=>{
  if(t==='checkpoint')seen.push(d);
  if(t==='finish')victories++;
  if(t==='pad')pads.push(d);
  assert.ok(!['fall','invalid','break'].includes(t),t);
};
for(const [cp,idx] of route.entries()){
  const before=[run.arena,run.time,run.score,run.checkpoint,run.faults];
  if(cp)run.rebuild(PRESETS[idx].parts);
  assert.deepEqual(before,[run.arena,run.time,run.score,run.checkpoint,run.faults]);
  assert.ok(run.car.pos.distanceTo(gates[cp].c)<2);
  for(let i=0;i<1300&&run.checkpoint===cp;i++){
    run.tick({throttle:idx===3?0:1,boost:idx===3&&i>=160},event);valid(run.car);
  }
  assert.equal(run.checkpoint,cp+1);
}
run.tick({},event);
assert.ok(run.finished&&victories===1&&run.collected.size===6&&run.faults===0);
assert.deepEqual(seen,[1,2,3,4,5,6,7]);assert.equal(pads.length,9);
console.log('Sequential Race',seen.join('→'),fixed(run.time)+'s',run.score,'points, 6 rings, 9 boosts, 0 faults');
run.free();
for(const {parts,name} of PRESETS){
  const race=new Race(parts,'coast'),c=race.car;
  let jumps=0,hits=0;c.float=false;
  for(let i=0;i<7000&&race.distance<956;i++){
    const look=c.grounded?(c.wings?14:15):23,s=-c.pos.z;
    const diff=Math.atan2(roadX(s+look)-c.pos.x,look)-Math.atan2(c.forward.x,-c.forward.z);
    const turn=clamp((c.wheels===3||c.wings?2:1.75)*Math.atan2(Math.sin(diff),Math.cos(diff)));
    race.tick({turn,throttle:1},(t,d)=>{
      if(t==='land'&&d>10)jumps++;
      if(t==='box')hits++;
      assert.ok(!['water','break','invalid'].includes(t),t);
    });
    valid(c);
  }
  assert.ok(race.distance>=950&&race.checkpoint===950&&hits>0&&jumps>=4);
  console.log('Coast',name,fixed(race.distance),'m,',hits,'crates,',jumps,'jumps');
  race.free();
}
const stress=new Race(PRESETS[1].parts,'parkour');
for(let i=0;i<35000;i++){
  stress.tick({throttle:Math.sin(i*.0024)>.1?1:-1,turn:Math.sin(i*.007),boost:i%500<390,drift:i%300<125,spring:i%409===0},
    t=>assert.notEqual(t,'invalid'));
  valid(stress.car);
  if(i%1700===0)stress.reset();
}
stress.free();console.log('35000 mixed ticks OK');
