// Real Rapier contact impulses, not ray/occupancy tests. No launch impulse.
// Reproduce a fresh run and then sweep the clock using real idle steps.
import assert from 'node:assert/strict';
import {Arena,STEP,BALL_RADIUS,ramps,hazardPose} from '../src/arena.js';
import {Race} from '../src/race.js';
import {Vehicle} from '../src/physics.js';
import {PRESETS} from '../src/presets.js';
import {CHECKS,TOTAL,LENGTH,CHUNK,ROWS,BRIDGES,LOOPS,WALLS,JUMPS,BEAMS,SLOPES,
  HAZARDS,SPRINT,at,section,opening,lateral,HAMMER_R,ROD} from '../src/track.js';

const round=n=>+n.toFixed(2);
assert.deepEqual([TOTAL,LENGTH,CHUNK],[27,11200,500]);
assert.deepEqual(SLOPES.map(h=>h.count),[22,24]);
assert.equal(BALL_RADIUS,2.4);
assert.equal(SPRINT.length,4);
assert.ok(ramps.length>=4&&BRIDGES.some(p=>p.axis==='roll'&&p.w===9));
const summary=[];
for(let cp=0;cp<TOTAL;cp++){
  const here=s=>s>=CHECKS[cp]&&s<CHECKS[cp+1];
  const list=new Set(ROWS.filter(r=>here(r.s)).map(r=>r.kind));
  for(const [parts,key] of [[LOOPS,'loop'],[WALLS,'bank'],[JUMPS,'jump'],[BEAMS,'beam'],[BRIDGES,'seesaw']])
    if(parts.some(p=>here(p.s??p[0])))list.add(key);
  assert.ok(list.size,'empty segment '+cp);
  summary.push(cp+'='+[...list].join('/'));
}
console.log('course',summary.join(' '));
for(const r of ROWS){
  const {kind,parts}=r;
  if(kind==='arm'&&!r.side){
    assert.ok(parts.length===2||parts.length===3);
    for(let i=1;i<parts.length;i++)assert.ok(parts[i].rate*parts[i-1].rate<0);
    for(let x=-20;x<=20;x+=.25)assert.ok(parts.some(p=>Math.abs(x-p.x)<p.half));
  }
  if(kind==='hammer'){
    assert.equal(parts.length,3);
    assert.ok(HAMMER_R>=3.2&&HAMMER_R<=3.6);
    // Check that a sphere actually sweeps down to seat height across
    // the full surface. Lateral reach at maximum swing alone is insufficient.
    const samples=parts.flatMap(p=>Array.from({length:240},(_,i)=>{
      const x=lateral(p,i/48),dy=ROD-Math.sqrt(ROD**2-(x-p.x)**2);
      return [x,dy+HAMMER_R-.12];
    }));
    for(let x=-20;x<=20;x+=.25)
      assert.ok(samples.some(([cx,y])=>(x-cx)**2+(y-2.1)**2<HAMMER_R**2),r.s+' '+x);
  }
  if(kind==='shear'||kind==='slider'){
    const h=parts[0],motion=Array.from({length:360},(_,i)=>kind==='slider'?lateral(h,i/60):11.3*opening(h,i/60));
    if(kind==='slider')assert.ok(Math.min(...motion)<-10.98&&Math.max(...motion)>10.98);
    else assert.ok(Math.min(...motion)===0&&Math.max(...motion)>=11);
  }
}
const fixtures=[
  [200,390,'wall'],[1240,1445,'arm'],[1420,1730,'hammer'],[4690,5070,'slider'],
  [9870,10285,'shear'],[4280,4670,'boulder'],[9110,9500,'boulder']
];
function blind([s,end,kind],x,wait=0){
  const a=new Arena();
  try{
    const c=new Vehicle(PRESETS[0].parts,a,CHECKS.findLastIndex(n=>n<=s));
    c.rb.setTranslation(at(section(s),x,c.tune.rest+.025),true);c.s=s;c.read();
    for(let i=0;i<wait;i++)c.step({});
    const contacts={};
    let moving=0;
    for(let j=0;j<1800&&c.s<end;j++){
      c.step({throttle:1},(t,d)=>{
        assert.notEqual(t,'invalid');
        if(t==='impact')contacts[d.kind]=Math.max(contacts[d.kind]||0,d.impulse);
      });
      moving=Math.max(moving,c.speed);
      if(contacts[kind]>20||kind==='boulder'&&contacts.pin>20||c.pos.y<section(c.s).c.y-20)break;
    }
    assert.ok(moving>15);
    return Math.max(contacts[kind]??0,kind==='boulder'?contacts.pin??0:0);
  }finally{a.free();}
}
for(const f of fixtures){
  const hits=[-14,0,14].map(x=>blind(f,x));
  console.log('W',f[0],f[2],'-14/0/+14 first impulse >20 N.s',hits.map(round));
  assert.ok(hits.every(i=>i>20));
}
const straight=Array.from({length:39},(_,i)=>i-19).filter(x=>blind(fixtures[0],x)>20);
assert.equal(straight.length,39);
console.log('S wall static corridor scan -19..19 m, 1 m spacing:',straight.length+'/39');
for(const f of fixtures.slice(1)){
  const rates=[-18,-14,0,14,18].map(x=>[0,50,107,168,245].filter(wait=>blind(f,x,wait)>20).length);
  console.log('phase sweep',f[0],f[2],'x=-18/-14/0/14/18 hits in 5 launches',rates);
  assert.ok(rates.every(n=>n>0));
}
// Independent loads on both sides of each bridge. No torque injected into
// the bridge. The car pushes back on the joint via the V3 tyre contact.
const rotations=[];
for(const [i,deck] of BRIDGES.entries()){
  const a=new Arena();
  try{
    const c=new Vehicle(PRESETS[0].parts,a,4),item=a.planks[i];
    const roll=deck.axis==='roll',s=deck.s+(roll?0:11);
    c.rb.setTranslation(at(section(s),deck.x+(roll?5.8:0),c.tune.rest+.025),true);
    c.read();c.s=s;
    let peak=0,off=0;
    for(let j=0;j<110;j++){
      c.step({});
      const q=item.rb.rotation();
      peak=Math.max(peak,Math.abs(roll?q.z:q.x));
      off=Math.max(off,Math.abs(roll?q.x:q.z));
    }
    assert.ok(peak>.005&&off<.003);
    rotations.push([deck.axis,round(2*Math.asin(peak)*180/Math.PI)]);
  }finally{a.free();}
}
console.log('loaded hinge degrees',JSON.stringify(rotations));
for(const slope of SLOPES){
  const a=new Arena();
  try{
    const c=new Vehicle(PRESETS[0].parts,a,CHECKS.findLastIndex(m=>m<slope.s));
    const balls=a.balls.filter(b=>b.slope===slope);
    const pins=ROWS.filter(r=>r.kind==='pin'&&r.s>=slope.s&&r.s<slope.end);
    const row=section(slope.s),lanes=balls.map(b=>b.center.clone().sub(row.c).dot(row.r));
    assert.ok(Math.min(...lanes)<-17.99&&Math.max(...lanes)>17.99);
    assert.ok(pins.length>=6&&pins.length<=10);
    const deflections=new Set(),vel=new Map();
    for(let j=0;j<120*9;j++){
      c.step({});
      for(const b of balls){
        const speed=row.r.dot(b.rb.linvel());
        if(Math.abs(speed-(vel.get(b)??speed))>2&&pins.some(p=>b.center.distanceTo(hazardPose(p.parts[0],0).pivot)<5.7))
          deflections.add(b.i);
        vel.set(b,speed);
      }
    }
    console.log('slope',slope.s,'active',balls.filter(b=>b.active).length,'pins',pins.length,
      'distinct balls changing lateral speed >2 m/s near pin',deflections.size);
    assert.ok(deflections.size>0&&balls.every(b=>b.active));
  }finally{a.free();}
}
const a=new Arena();
try{
  const h=a.hazards.find(o=>o.kind==='shear'),point=section(h.h.s).c.clone();
  for(const d of [361,359,361,359]){
    const pos=point.clone();pos.y+=d;
    a.beforeStep([{pos}]);a.world.step();
    assert.equal(h.rb.isEnabled(),d<360);
    if(d<360)assert.ok(hazardPose(h.h,a.time).pivot.distanceTo(h.rb.translation())<.002);
  }
  assert.equal(a.hazards.length,HAZARDS.length);
  console.log('activation 359/361 m, phase on re-entry OK. Bodies',a.objects.length,'timestep',STEP);
}finally{a.free();}

// Real tyre input on the centre jump, aerial ring and gold-bridge pads.
for(const [cp,station] of [[1,452],[12,5350],[17,7130]]){
  const run=new Race(PRESETS[0].parts,'parkour',true,'balanced',false,1324,cp);
  try{
    const {car}=run;
    let sample,hits=0;
    for(let i=0;i<1800&&car.s<station+100;i++){
      run.tick({throttle:1},t=>{if(t==='impact'||t==='invalid')hits++;});
      if(!sample&&car.s>=station)sample=[car.contacts,round(car.pos.y-section(car.s).c.y),round(car.speed)];
    }
    assert.ok(sample&&hits===0&&!run.faults);
    if(cp===1)assert.ok(!sample[0]&&sample[1]>3&&run.jump>30);
    if(cp===12)assert.ok(!sample[0]&&run.collected.has(0));
    if(cp===17)assert.ok(sample[2]>50&&run.collected.size>=10);
    console.log('centre route',station,'contacts/height/speed',sample,'rings',run.collected.size);
  }finally{run.free();}
}
