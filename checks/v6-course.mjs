// Real Rapier contact impulses, not ray/occupancy tests. No launch impulse.
// Reproduce a fresh run and then sweep the clock using real idle steps.
import {Quaternion,Matrix4,MathUtils} from '../vendor/three.module.min.js';
import {pilot} from '../src/ai.js';
import assert from 'node:assert/strict';
import {Arena,STEP,BALL_RADIUS,ramps,hazardPose,extents} from '../src/arena.js';
import {Race} from '../src/race.js';
import {Vehicle} from '../src/physics.js';
import {PRESETS} from '../src/presets.js';
import {CHECKS,TOTAL,LENGTH,CHUNK,ROWS,BRIDGES,LOOPS,WALLS,JUMPS,BEAMS,SLOPES,
  HAZARDS,FIXED,widthAt,SPRINT,at,section,opening,lateral,HAMMER_R,ROD} from '../src/track.js';

const round=n=>+n.toFixed(2);
assert.deepEqual([TOTAL,LENGTH,CHUNK],[27,11200,500]);
assert.deepEqual(SLOPES.map(h=>h.count),[20,22]);
assert.equal(BALL_RADIUS,2.1);
assert.equal(SPRINT.length,4);
assert.ok(ramps.length>=4&&BRIDGES.some(p=>p.axis==='roll'&&p.w===5.25));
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
  const {kind,parts,s}=r,edge=widthAt(s)/2;
  if(kind==='arm'&&!r.side){
    assert.ok(parts.length===2||parts.length===3);
    for(let i=1;i<parts.length;i++)assert.ok(parts[i].rate*parts[i-1].rate<0);
    for(let x=-edge;x<=edge;x+=.1)assert.ok(parts.some(p=>Math.abs(x-p.x)<p.half+.2));
    for(const p of parts)assert.ok(Math.abs(p.x)+Math.hypot(p.half,.59)<=edge);
  }
  if(kind==='arm'&&r.side){
    for(const p of parts){
      assert.ok(Math.abs(p.x)-1.06>=3.3&&Math.abs(p.x)+Math.hypot(2*p.half,.59)<11.8);
      assert.ok(Math.abs(p.x)+1.06<11.8-5.2);
    }
  }
  if(kind==='hammer'){
    assert.deepEqual(parts.map(p=>p.x),[-7.8,0,7.8]);
    const samples=[];
    let best=0;
    for(let i=0;i<=480;i++){
      const centers=parts.map(h=>lateral(h,i/80));
      for(const [j,x] of centers.entries()){
        const y=HAMMER_R-.12+ROD-Math.sqrt(ROD**2-(x-parts[j].x)**2);
        assert.ok(Math.abs(x)+HAMMER_R<=edge);
        samples.push([x,y]);
        if(j>0){
          const gap=x-centers[j-1]-2*HAMMER_R;
          best=Math.max(best,gap);
          assert.ok(gap>0);
        }
      }
    }
    assert.ok(best>7.2);
    // Seat-height sweep with a 0.25 m witness radius at the curb.
    for(let x=-edge;x<=edge;x+=.125)
      assert.ok(samples.some(([cx,y])=>(x-cx)**2+(y-2.1)**2<(HAMMER_R+.25)**2),s+' '+x);
  }
  if(kind==='shear'||kind==='slider'){
    const h=parts[0],motion=Array.from({length:360},(_,i)=>kind==='slider'?lateral(h,i/60):2*Math.abs(h.travel)*opening(h,i/60));
    if(kind==='slider'){
      assert.ok(2*h.half>=11&&2*h.half<=13);
      assert.ok(Math.min(...motion)-h.half<.2-edge&&Math.max(...motion)+h.half>edge-.2);
    }else assert.ok(Math.min(...motion)===0&&Math.max(...motion)>=8.5&&Math.max(...motion)<=9.5);
    for(const p of parts)assert.ok(Math.abs(p.x)+p.half+Math.abs(p.travel)<=edge);
  }
}
for(const h of FIXED){
  const yaw=h.yaw||0;
  assert.ok(Math.abs(h.x)+Math.abs(h.half*Math.cos(yaw))+Math.abs(extents(h)[2]*Math.sin(yaw))<=widthAt(h.s)/2,h.s);
}

const fixtures=[
  [200,390,'wall'],[1240,1445,'arm'],[1420,1730,'hammer'],[4690,5070,'slider'],
  [9870,10285,'shear'],[4280,4670,'boulder'],[9110,9500,'boulder']
];
function blind([s,end,kind],x,wait=0,steer=true,chord=0){
  const a=new Arena();
  try{
    const c=new Vehicle(PRESETS[0].parts,a,CHECKS.findLastIndex(n=>n<=s));
    const road=section(s);
    c.rb.setTranslation(at(road,x,c.tune.rest+.025),true);
    c.rb.setRotation(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(road.r,road.u,road.f.clone().negate())),true);
    if(chord){
      const f=section(s+chord).c.sub(road.c).projectOnPlane(road.u).normalize();
      c.rb.setRotation(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(f.clone().cross(road.u),road.u,f.negate())),true);
    }
    c.target.copy(road.u);c.lastTarget.copy(road.u);c.s=s;c.read();
    for(let i=0;i<wait;i++)c.step({});
    const contacts={};
    let moving=0;
    for(let j=0;j<1800&&c.s<end;j++){
      // On bends this controller only follows the lane centre, at full
      // throttle. No access to obstacles, phase, brakes, jets or springs.
      const aim=at(section(c.s+Math.max(10,c.speed*.46)),x,.95).sub(c.pos);
      const turn=steer?MathUtils.clamp(1.94*Math.atan2(aim.dot(c.right),Math.max(4,aim.dot(c.forward)))+.055*c.omega.dot(c.up),-1,1):0;
      c.step({throttle:1,turn},(t,d)=>{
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


// Additional literal W-only launches. On the long slider and final slope
// set the initial bearing towards the road ahead, the same for all lanes.
const starts=[[220],[1240],[1450],[4760,140],[9930],[4310],[9130,110]];
for(const [i,f] of fixtures.entries()){
  const [s,chord=0]=starts[i],xs=[-8,0,8];
  const hits=xs.map(x=>blind(f,x));
  const direct=xs.map(x=>blind([s,f[1],f[2]],x,0,false,chord));
  console.log(f[2],'x=-8/0/+8 first >20 N.s, W-only start',s,'bearing chord',chord,direct.map(round),'fixed lane start',f[0],hits.map(round));
  assert.ok([...direct,...hits].every(v=>v>20));
}
const corridor=Array.from({length:21},(_,i)=>i-10).filter(x=>blind(fixtures[0],x)>20);
assert.equal(corridor.length,21);
console.log('maze constant lane scan -10..10 by 1 m:',corridor.length+'/21');
for(const f of fixtures.slice(1)){
  const rates=[-10,-8,0,8,10].map(x=>[0,50,107,168,245].filter(wait=>blind(f,x,wait)>20).length);
  console.log('phase sweep',f[0],f[2],'x=-10/-8/0/8/10 hits in 5 launches',rates);
  assert.ok(rates.every(n=>n>0));
}
const triples=[1140,5706,6918];
for(const s of triples){
  const hits=[-8,0,8].map(x=>blind([s,s+68,'arm'],x,0,false));
  console.log('triple fan W-only',s,hits.map(round));
  assert.ok(hits.every(v=>v>20));
}
// The two parallel rows are a load-bearing obstacle. Measure the impulse
// the tyre rays actually apply to a hinged Rapier body in each lane.
for(const [start,axis] of [[1890,'roll'],[1960,'pitch']])for(const lane of [-7.5,0,7.5]){
  const a=new Arena();
  try{
    const c=new Vehicle(PRESETS[0].parts,a,4);
    c.s=start;c.rb.setTranslation(at(section(c.s),lane,c.tune.rest+.025),true);
    c.rb.setRotation(a.planks[0].q,true);
    c.target.copy(section(start).u);c.lastTarget.copy(c.target);c.read();
    let impulse=0,peak=0;
    const axes=new Set();
    for(let j=0;j<690&&c.s<start+64;j++){
      c.step({throttle:1},t=>assert.notEqual(t,'invalid'));
      for(const n of c.tires){
        if(!n.contact||n.normalLoad<=0)continue;
        const plank=a.types.get(n.hitHandle);
        if(plank?.kind!=='bridge')continue;
        impulse+=STEP*n.normalLoad;axes.add(plank.axis);
        peak=Math.max(peak,plank.q.angleTo(new Quaternion().copy(plank.rb.rotation())));
      }
    }
    console.log('paired decks W-only',axis,lane,'tyre impulse N.s',round(impulse),'max angle deg',round(peak*180/Math.PI),[...axes]);
    assert.ok(impulse>20&&peak>.004&&axes.has(axis));
  }finally{a.free();}
}

// Independent loads on both sides of each bridge. No torque injected into
// the bridge. The car pushes back on the joint via the V3 tyre contact.
const rotations=[];
for(const [i,deck] of BRIDGES.entries()){
  const a=new Arena();
  try{
    const c=new Vehicle(PRESETS[0].parts,a,4),item=a.planks[i];
    const roll=deck.axis==='roll',s=deck.s+(roll?0:11);
    c.rb.setTranslation(at(section(s),deck.x+(roll?2.7:0),c.tune.rest+.025),true);
    c.rb.setRotation(item.q,true);
    c.read();c.s=s;
    let peak=0,off=0;
    for(let j=0;j<110;j++){
      c.step({});
      const q=item.q.clone().invert().multiply(new Quaternion().copy(item.rb.rotation()));
      peak=Math.max(peak,Math.abs(roll?q.z:q.x));
      off=Math.max(off,Math.abs(roll?q.x:q.z));
    }
    assert.ok(peak>.005&&off<.003,JSON.stringify([deck,peak,off]));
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
    const row=section(slope.s),lanes=balls.map(b=>{const r=section(b.station);return b.center.clone().sub(r.c).dot(r.r);});
    assert.ok(Math.min(...lanes)<-10.49&&Math.max(...lanes)>10.49);
    assert.ok(pins.length>=6&&pins.length<=8);
    const deflections=new Set(),vel=new Map();
    for(let j=0;j<120*9;j++){
      c.step({});
      for(const b of balls){
        const speed=section(b.station).r.dot(b.rb.linvel());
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
    const {car}=run,driver={car,park:true,id:2,lane:0,pace:36};
    let sample,hits=0;
    for(let i=0;i<1800&&car.s<station+100;i++){
      driver.s=car.s;
      const input=pilot(driver);
      if(cp===17&&car.s>7100)input.throttle=1;
      run.tick(input,t=>{if(t==='impact'||t==='invalid')hits++;});
      if(!sample&&car.s>=station)sample=[car.contacts,round(car.pos.y-section(car.s).c.y),round(car.speed)];
    }
    console.log('centre route',station,'contacts/height/speed',sample,'rings',run.collected.size,'longest jump',round(run.jump));
    assert.ok(sample&&hits===0&&!run.faults);
    if(cp===1)assert.ok(!sample[0]&&sample[1]>3&&run.jump>25);
    if(cp===12)assert.ok(!sample[0]&&run.collected.has(0));
    if(cp===17)assert.ok(sample[2]>50&&run.collected.size>=10);
  }finally{run.free();}
}
