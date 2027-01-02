// V12 regression checks use the live layouts, controllers and Rapier bodies.
import assert from 'node:assert/strict';
import {MathUtils} from '../vendor/three.module.min.js';
import {Arena,baseFrame,STEP} from '../src/arena.js';
import {Vehicle,simulate} from '../src/physics.js';
import {Race} from '../src/race.js';
import {PRESETS} from '../src/presets.js';
import {TYPES,roadworthy} from '../src/randomizer.js';
import {AI_DIFFICULTIES,GRID,rivalCount,pacing,pilot,trailInput} from '../src/ai.js';
import {climb} from '../src/climber.js';
import {roadX,sampleWorldHeight} from '../src/coast.js';
import {ROWS,FIXED,widthAt,at,section,CHECKS,HAMMER_R,opening,lateral,SPRINT,SPRINT_SPEED} from '../src/track.js';

const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const mean=a=>a.reduce((sum,x)=>sum+x,0)/a.length;
const rows=kind=>ROWS.filter(r=>r.kind===kind);
const rowAt=s=>ROWS.find(r=>r.s===s);
const make=(map,seed=1324,fragile=false,cp=0)=>new Race(
  PRESETS[map==='trials'?5:map==='highland'?2:0].parts,map,fragile,'balanced',true,seed,cp);

// Check each row, including the signed rotations of the counter-rotating fans.
for(const [kind,factor,old] of [
  ['slider',.72,[1.22,1.16,1.3,1.35,1.14]],
  ['hammer',.74,[1.52,1.65,1.73,1.79]],
  ['arm',.70,[1.86,2.12,2.08,-2.24,-2.2,2.32,2.5,-2.64,2.27,-2.58,2.27,-2.58]]
]){
  const list=rows(kind);
  assert.equal(list.length,old.length);
  for(const [i,{s,parts,side}] of list.entries())for(const [j,h] of parts.entries()){
    near(h.rate,old[i]*factor*(kind==='arm'&&j%2?-1:1));
    if(kind==='slider'){
      near(h.half,4.6);near(h.travel,widthAt(s)/2-4.75);
      assert.ok(h.travel+h.half<widthAt(s)/2);
    }
    if(kind==='arm'){
      near(h.half,side?3.05:widthAt(s)/(2*parts.length)-.55);
      if(side)near(Math.abs(h.armOffset),h.half);
    }
  }
}
near(HAMMER_R,2.05);
for(const {s,parts} of rows('shear')){
  const edge=widthAt(s)/2,[left,right]=parts;
  const peak=(Math.PI/2-left.phase)/left.rate;
  near(left.rate,SPRINT.includes(s)?1.28:1.2);
  near(lateral(right,peak)-right.half-lateral(left,peak)-left.half,11.1);
  for(const h of parts){
    near(Math.abs(h.travel),5.55);
    const sleeve=FIXED.find(p=>p.s===s&&p.kind==='sleeve'&&p.x*h.x>0);
    near(Math.abs(sleeve.x)-sleeve.half,2*h.half);
    near(Math.abs(sleeve.x)+sleeve.half,edge-.1);
    let open=0,closed=0;
    for(let i=0;i<360;i++){
      const t=i*Math.PI/180/h.rate;
      assert.ok(Math.abs(lateral(h,t))+h.half<edge);
      if(opening(h,t)===1)open++;
      if(opening(h,t)===0)closed++;
    }
    assert.ok(open>180&&closed>0);
  }
}
assert.equal(SPRINT.length,4);near(SPRINT_SPEED,75);
for(let t=0;t<5;t+=.04)for(const s of SPRINT)
  near(opening(rowAt(s).parts[0],t+(s-SPRINT[0])/SPRINT_SPEED),opening(rowAt(SPRINT[0]).parts[0],t));
for(const {s,edge} of rows('wall'))near(edge,s===5928||s===6034 ? .25 : .35);
for(const [start,gap] of [[1792,8.4],[2188,9],[3038,9],[5212,9],[6410,9.2],[7460,10.2],[8704,9],[10825,10.5]]){
  for(const s of [start,start+10])near(-rowAt(s).edge,gap);
}

// Launch each unmodified preset 13 m upstream of an open passage. After the
// initial pose and velocity the vehicle crosses under tyre and steering input.
const arena=new Arena('parkour');
try{
  for(const {kind,h,rb} of arena.hazards){
    const col=rb.collider(0);
    if(kind==='hammer')near(col.radius(),HAMMER_R);
    else near(col.halfExtents().x,h.half);
  }
  const passages=[[278,5.8],[5928,5.6],[1792,0],[974,0],[1174,-4.25,Math.PI/2+.145],
    [7155,-8.55],[1480,-2.7],[4788,-4.5],[2800,0],[9968,0]];
  for(const [s,x,phase=Math.PI/2] of passages){
    const row=rowAt(s),h=row.parts[0];
    for(const {parts,name} of PRESETS){
      const start=s-13,frame=section(start),speed=26;
      const car=new Vehicle(parts,arena,CHECKS.findLastIndex(m=>m<=start));
      car.rb.setTranslation(at(frame,x,car.tune.rest+.08),true);
      car.rb.setRotation(baseFrame(frame).q,true);
      car.s=start;car.read();
      car.target.copy(car.up);car.lastTarget.copy(car.up);
      car.rb.setLinvel(car.forward.clone().multiplyScalar(speed),true);car.read();
      arena.time=h.rate?(phase+Math.PI*2-h.phase)/h.rate-(s-start)/speed:0;
      for(let i=0;i<1.5/STEP&&car.s<s+9;i++){
        const aim=at(section(car.s+11),x,1).sub(car.pos);
        const turn=MathUtils.clamp(1.9*Math.atan2(aim.dot(car.right),aim.dot(car.forward))+.055*car.omega.dot(car.up),-1,1);
        car.step({turn,throttle:car.speed<speed?1:0},(t,d)=>{
          assert.ok(t!=='invalid'&&t!=='break'&&!(t==='impact'&&d.kind===row.kind),name+' '+row.kind+' at '+s);
        });
      }
      assert.ok(car.s>=s+9&&car.pos.y>section(car.s).c.y,name+' failed to clear '+s);
      car.dispose();
    }
  }
  console.log('Physical gap passes',passages.length*PRESETS.length,'including truck and armoured car');
}finally{arena.free()}

// Time the real launch strip and carry the same run through all four gates.
for(const {name,parts} of PRESETS){
  const r=new Race(parts,'parkour',false,'balanced',false,1324,24);
  const driver={car:r.car,id:2,park:true,lane:0,pace:38};
  let pads=0;
  try{
    while(r.time<13&&!r.faults&&r.checkpoint===24){
      driver.s=r.car.s;
      r.tick(pilot(driver),(type,data)=>{
        if(type==='pad')pads++;
        if(type==='impact')assert.notEqual(data.kind,'shear',name);
      });
    }
    assert.ok(r.checkpoint===25&&!r.faults&&pads>=4,name+' sprint at '+r.car.s);
  }finally{r.free()}
}
console.log('Four-gate sprint cleared by all',PRESETS.length,'presets');

function checkGrid(r,count){
  assert.equal(rivalCount(r.map),count);
  assert.equal(r.bots.length,count);assert.equal(r.standings.length,count+1);
  assert.equal(new Set(r.bots.map(b=>b.name)).size,count);
  assert.deepEqual(r.standings.map(b=>b.rank),Array.from({length:count+1},(_,i)=>i+1));
  if(count===7){
    const types=r.bots.map(b=>TYPES.find(t=>b.model.endsWith(t)));
    assert.ok(types.every(Boolean)&&r.bots.every(b=>roadworthy(b.car.plan)));
    assert.equal(new Set(types.slice(0,6)).size,6);
  }else if(r.trials){
    assert.ok(r.bots.every(b=>b.car.moto));
    r.bots.forEach((b,i)=>near(b.wait,(i+1)*1.15));
  }else{
    assert.equal(r.bots.filter(b=>b.model===PRESETS[2].name).length,2);
    assert.equal(new Set(r.bots.map(b=>b.lane)).size,4);
  }
  r.arena.world.propagateModifiedBodyPositionsToColliders();
  const cars=[r.car,...r.bots.map(b=>b.car)];
  for(const [i,c] of cars.entries())for(const other of cars.slice(i+1)){
    for(const a of c.nodes)for(const b of other.nodes)
      assert.ok(!a.col.intersectsShape(b.col.shape,b.col.translation(),b.col.rotation()),r.map+' spawn overlap');
  }
  let contacts=0;
  r.onRivalEvent=(_,type,d)=>{if(type==='impact'&&d.kind==='car')contacts++;};
  for(let i=0;i<.75/STEP;i++)r.tick({throttle:1});
  assert.equal(contacts,0,r.map+' launch contact');
}
assert.equal(GRID.length,7);
for(const [x,z] of GRID)assert.ok(Math.abs(x)+3.6<18&&z-4.5>=-16&&z+3.6<=12);
const names=new Set();
for(const map of ['parkour','coast','trials','highland'])for(const seed of [42,1324]){
  const r=make(map,seed);
  try{
    checkGrid(r,r.park||map==='coast'?7:4);
    for(const b of r.bots)names.add(b.name);
  }finally{r.free()}
}
assert.ok(names.size>=12);
console.log('Four grids, clean launches, unique names and ranks OK');

assert.deepEqual(Object.values(AI_DIFFICULTIES).map(l=>[l.speed,l.chase,l.slotBias]),
  [[.86,.85,-6],[.95,1,0],[1.03,1.18,8]]);
const slots=[34,21,10,-2,-14,-27,-42];
for(const [id,slot] of slots.entries())for(const park of [true,false]){
  const bot={id,park,s:4750,pace:38};
  const curve=(lead,v=24,difficulty='normal')=>pacing({...bot,far:lead< -130},
    {time:0,difficulty,car:{s:bot.s-lead,speed:v}});
  for(const [level,{slotBias}] of Object.entries(AI_DIFFICULTIES))
    near(curve(0,24,level).slotOffset,slot+5*Math.sin(id*2)+slotBias);
  assert.ok(curve(19).wait>0&&curve(-17).chase>0);
  assert.ok(curve(30,0).speed<=12&&curve(30).speed>curve(30,0).speed);
  assert.ok(curve(30).speed<=24*.94+4&&curve(76).speed>=10&&curve(76).speed<=14);
  assert.ok(curve(141).speed>=6&&curve(141).speed<=9);
  assert.ok(curve(-180,40).speed>=70);
}

// Advance real controllers and the shared physics world with a reference
// driver. This also lets the four escorts cross after the results screen.
function rivalsOnly(r){
  const drivers=[];
  r.time+=STEP;
  for(const b of r.bots)b.before(r,drivers);
  simulate(r.arena,drivers);
  for(const b of r.bots)b.after(r);
}

// Only the reference car is scripted. A non-colliding pacer holds exactly
// 24 or 40 m/s even over launch strips. No rival position or speed is set.
function paceRun(map,speed,start,seconds){
  const r=make(map,234),c=r.car;
  const closest=r.bots.map(()=>Infinity),peakSpeed=r.bots.map(()=>0);
  let peak=0,multi=0,frontRear=0,nearby=0,best=0;
  try{
    c.rb.setEnabled(false);
    r.onRivalEvent=(_,t)=>assert.notEqual(t,'invalid');
    for(let i=0;i<seconds/STEP;i++){
      c.s=start+speed*i*STEP;c.speed=speed;
      if(r.park)c.pos.copy(at(section(c.s),0,1));
      else{
        const x=roadX(c.s);
        c.pos.set(x,sampleWorldHeight(x,-c.s).height+1,-c.s);
      }
      rivalsOnly(r);
      let front=0,rear=0;
      for(const b of r.bots){
        const gap=b.s-c.s;
        assert.ok(Number.isFinite(gap));
        peak=Math.max(peak,gap);
        peakSpeed[b.id]=Math.max(peakSpeed[b.id],b.far?b.speed:b.car.speed);
        if(b.far||b.delay)continue;
        closest[b.id]=Math.min(closest[b.id],Math.abs(gap));
        if(Math.abs(gap)<=70){if(gap>0)front++;else rear++;}
      }
      best=Math.max(best,front+rear);
      if(front+rear>=4)multi++;
      if(front&&rear)frontRear++;
      nearby+=front+rear;
    }
    const ratio=STEP/seconds;
    if(start){
      // Even with a 200 m head start, all seven must catch the moving
      // target and transfer back to real tyres within firing distance.
      assert.ok(closest.every(d=>d<=70)&&peakSpeed.every(v=>v>=60)&&best>=5);
    }else{
      assert.ok(peak<110&&multi*ratio>.75&&frontRear*ratio>.5&&nearby*ratio>4.5);
    }
    console.log(map,speed,'m/s',JSON.stringify({peak:Math.round(peak),best,nearby:+(nearby*ratio).toFixed(2),
      fourPlus:Math.round(100*multi*ratio),bothSides:Math.round(100*frontRear*ratio),closest:closest.map(Math.round),
      peakSpeed:peakSpeed.map(Math.round),last:r.bots.map(b=>Math.round(b.s-c.s))}));
  }finally{r.free()}
}
for(const map of ['parkour','coast']){
  paceRun(map,24,0,30);
  paceRun(map,40,200,16);
}

// Leave the actual player parked. On either map the lead is bounded even
// after the first launch, and the front of the convoy comes to rest.
for(const map of ['parkour','coast']){
  const r=make(map);
  try{
    let peak=0;
    for(let i=0;i<30/STEP;i++){
      r.tick({});
      assert.ok(Math.abs(r.car.s)<1);
      peak=Math.max(peak,...r.bots.map(b=>b.s-r.car.s));
    }
    const leader=r.standings[0];
    assert.ok(peak>=190&&peak<=260&&leader.far&&leader.speed<2);
    assert.ok(r.bots.filter(b=>b.queued).length>=4);
    console.log(map,'stationary 30s, max lead',peak.toFixed(1),'m');
  }finally{r.free()}
}

// Drive with the complete grid on a wall, a giant loop and a cliff jump.
// Clearing a segment via a reset or a sleeping stand-in would mask a miss.
for(const cp of [5,9,12]){
  const r=make('parkour',1324,false,cp);
  const driver={car:r.car,id:2,park:true,lane:0,pace:36};
  try{
    while(r.time<18&&r.bots.some(b=>b.cp===cp)){
      driver.s=r.car.s;
      r.tick(pilot(driver));
      for(const b of r.bots)if(b.cp===cp)assert.ok(!b.far&&!b.delay&&!b.restarts);
    }
    assert.ok(r.bots.every(b=>b.cp>cp));
    console.log('CP',cp,'all seven cleared with live physics');
  }finally{r.free()}
}

for(const map of ['highland','trials']){
  // The valley uses the durable setting to isolate handling from KOs.
  // V9 separately runs all four fragile rigs against a parked player.
  const r=make(map,1324,map==='trials');
  try{
    let samples=0,close=0;
    const margins=r.bots.map(()=>0);
    r.onRivalEvent=(_,t)=>assert.ok(!['invalid','depleted'].includes(t),map+' '+t);
    while(r.time<165&&!r.finished){
      r.tick(r.trials?climb(r.car):trailInput(r.car));
      for(const b of r.bots){
        const gap=Math.abs(b.s-r.car.s);
        margins[b.id]+=gap;
        if(gap<90)close++;
      }
      samples++;
    }
    assert.ok(r.finished&&r.faults===0);
    const distances=margins.map(m=>m/samples);
    assert.ok(Math.max(...distances)<90&&mean(distances)<60&&close/(4*samples)>.8);
    r.car.rb.setEnabled(false);
    while(r.time<180&&r.bots.some(b=>b.time==null))rivalsOnly(r);
    assert.ok(r.bots.every(b=>b.cp===r.total&&b.restarts===0&&Math.abs(b.time-r.player.time)<12));
    console.log(map,'mean absolute gaps',distances.map(Math.round),'m, finishes',r.bots.map(b=>+b.time.toFixed(1)));
  }finally{r.free()}
}
console.log('V12 pack and gap checks OK');
