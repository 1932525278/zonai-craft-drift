// node checks/v6-physics.mjs — no renderer, launch velocity or forced progress.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V, Quaternion as Q} from '../vendor/three.module.min.js';
import {Vehicle,measure,GRAVITY,STEP} from '../src/physics.js';
import {Arena} from '../src/arena.js';
import {LOOPS,WALLS,LENGTH,CHECKS,TOTAL,section,gates,passed,strips,pads,JUMPS,LANES} from '../src/track.js';
import {workshopRolls,connected,roadworthy} from '../src/randomizer.js';
import {validPlan,PARTS,isWheel} from '../src/parts.js';
import {PRESETS} from '../src/presets.js';

const round=n=>+n.toFixed(2);
let length=0;
for(let s=1;s<=LENGTH;s++)length+=section(s).c.distanceTo(section(s-1).c);
assert.ok(length>=10800&&length<=11800&&LENGTH>=10000&&TOTAL>=24&&TOTAL<=28);
const widths={approach:[11,11],road:[20,24],machine:[22,26],loop:[20,22],wall:[26,28],grid:[34,36],gold:[3.8,3.8],side:[8.5,8.5],finish:[34,36]};
for(const strip of strips){
  const {left,right}=strip.rows[0],w=left.distanceTo(right),[min,max]=widths[strip.kind];
  assert.ok(w>=min-.001&&w<=max+.001,[strip.kind,w].join(' '));
}
assert.deepEqual(LANES.map(l=>l[1]),[3.8,8.5,8.5]);
assert.ok(LOOPS.length>=3&&JUMPS[0][1]-JUMPS[0][0]===45);
console.log('route',LENGTH,'m, surveyed 3D',round(length),'CP',TOTAL,'widths',Object.fromEntries(Object.keys(widths).map(k=>[k,[...new Set(strips.filter(t=>t.kind===k).map(t=>t.width))]])));
for(const l of LOOPS){
  const entry=section(l.s),top=section(l.s+l.r*Math.PI),exit=section(l.end);
  const diameter=top.c.y-entry.c.y,dx=exit.c.sub(entry.c).dot(entry.r);
  assert.ok(diameter>=64&&diameter<=80&&Math.abs(dx)>=55&&top.u.y<-.999);
  assert.ok(pads.filter(p=>p.s>l.s-90&&p.s<l.s&&p.speed>=68).length>=2);
  assert.ok(pads.some(p=>(p.s-l.s)/l.r>.26&&(p.s-l.s)/l.r<1.05&&p.speed>=68));
  console.log('loop',l.s,'radius',diameter/2,'lateral',dx);
}
const flat=new R.World(new V(0,-GRAVITY,0)),queue=new R.EventQueue(true);
flat.timestep=STEP;flat.numSolverIterations=6;flat.maxCcdSubsteps=4;
flat.createCollider(R.ColliderDesc.cuboid(300,1,300).setTranslation(0,-1,0));flat.step();
const bench={world:flat,queue,types:new Map(),map:'bench',time:0,beforeStep(){this.time+=STEP;},start:()=>({pos:new V(),angle:0})};
const arena=new Arena();
const noFailure=t=>assert.ok(!['break','invalid'].includes(t),t);
function sample(c,input,count=1,emit=noFailure){
  for(let i=0;i<count;i++){
    c.step(input,emit);
    assert.ok(Number.isFinite(c.speed+c.pos.lengthSq()+c.q.lengthSq()+c.omega.lengthSq()));
  }
}
function roadTest(model){
  const c=new Vehicle(model.parts,bench);
  let minTurn=Infinity,minSpeed=Infinity;
  for(const turn of [-1,1]){
    c.reset();sample(c,{},120);
    assert.ok(c.grounded&&c.contacts>=2&&c.up.y>.95&&Math.abs(c.vel.y)<.5,'settle '+model.seed);
    sample(c,{throttle:1,boost:true},210);
    minSpeed=Math.min(minSpeed,-c.vel.z*3.6);
    assert.ok(c.up.y>.8&&Math.abs(c.forward.x)<.15&&minSpeed>80,'thrust '+model.seed+' '+minSpeed);
    sample(c,{throttle:1,turn:turn*.62},54);
    minTurn=Math.min(minTurn,turn*c.forward.x);
    assert.ok(c.up.y>.65&&minTurn>.04,'turn '+model.seed+' '+minTurn);
  }
  c.dispose();
  const jumper=new Vehicle(model.parts,arena);
  let air=false,landing=0;
  for(let j=0;j<1550;j++){
    sample(jumper,{throttle:1,pitch:jumper.wings&&jumper.air>.15?-.62:0});
    if(jumper.s>83&&jumper.s<114&&!jumper.contacts)air=true;
    if(air&&jumper.s>=119&&jumper.contacts&&!landing)landing=jumper.s;
    if(landing&&jumper.s>=landing+12&&jumper.contacts>=2&&jumper.up.y>.75)break;
  }
  assert.ok(air&&landing>=119&&jumper.up.y>.75&&jumper.contacts>=2&&jumper.pos.y>=70&&jumper.s>=landing+12,'jump '+model.seed+' '+landing);
  jumper.dispose();
  return [round(minSpeed),round(minTurn),round(landing)];
}
const prototypes=new Set(),parts=new Set(),signatures=new Set(),rolls=[];
try{
  const next=workshopRolls(0);
  for(let i=0;i<50;i++){
    const model=next(),plan=model.parts,seed=model.seed;
    const m=measure(plan);
    assert.ok(validPlan(plan)&&connected(plan)&&roadworthy(plan));
    const tires=plan.filter(isWheel);
    assert.ok(!m.highPower&&m.batteries>=(m.weapons?2:1)&&m.batteries<=(m.weapons?3:2));
    if(m.weapons>1)assert.equal(m.batteries,3);
    assert.equal(new Set(tires.map(p=>p.type)).size,1);
    if(tires[0].type==='monster_wheel'){
      assert.ok(m.batteries>=2);assert.equal(tires.length,4);
      assert.ok(tires.every(p=>Math.abs(p.x)===2&&Math.abs(p.z)===2));
    }
    assert.ok(m.thrust/(m.mass*GRAVITY)>=.42&&Math.abs(m.moment.y)<25&&m.lift<m.mass*GRAVITY*.72);
    if(m.wings)assert.ok(m.fins&&m.col.z>m.center.z);
    prototypes.add(model.type);plan.forEach(p=>parts.add(p.type));signatures.add(JSON.stringify(plan));rolls.push(model);
    console.log('seed',seed,model.name,'km/h, min turn, landed at m',...roadTest(model));
  }
  assert.equal(signatures.size,50);assert.equal(prototypes.size,6);
  assert.equal(parts.size,22);assert.deepEqual(parts,new Set(Object.keys(PARTS)));
  console.log('50/50, types',prototypes.size,'parts',parts.size,'unique layouts',signatures.size);
  for(const l of LOOPS){
    let minContact=Infinity,minCrown=Infinity,maxEntry=0;
    const tests=[...PRESETS,...rolls];
    for(const model of tests){
      const c=new Vehicle(model.parts,arena,l.cp);
      let contact=0,entry=0,crown=0,cleared=false,inner=0;
      for(let j=0;j<2000;j++){
        sample(c,{throttle:1},1,(t,d)=>{noFailure(t);if(t==='pad'&&d>l.s&&d<l.end)inner++;});
        if(c.s>=l.s-8&&c.s<=l.s)entry=Math.max(entry,c.speed);
        if(c.contacts&&c.up.y<-.94)contact++;
        if(Math.abs(c.s-(l.s+l.end)/2)<1&&c.contacts&&c.up.y<-.94){
          crown=c.speed;
          assert.ok(Math.abs(c.pos.y-section(c.s).c.y)<3.5);
        }
        if(passed(gates[l.cp+1],c.pos)){cleared=true;break;}
      }
      if(c.lift)assert.equal(c.float,false,'run-up should reef balloons');
      assert.ok(cleared&&entry>65&&crown>Math.sqrt(GRAVITY*(l.r-2))&&contact>20&&inner>=1&&c.up.y>.85,
        JSON.stringify({seed:model.seed,name:model.name,r:l.r,contact,entry,crown,inner,cleared,s:c.s}));
      minContact=Math.min(minContact,contact);minCrown=Math.min(minCrown,crown);maxEntry=Math.max(maxEntry,entry);c.dispose();
    }
    const top=section(l.s+Math.PI*l.r),drop=new Vehicle(PRESETS[0].parts,arena,l.cp);
    drop.rb.setTranslation(top.c.clone().addScaledVector(top.u,.96),true);
    drop.rb.setRotation(new Q().setFromAxisAngle(new V(0,1,0),-top.heading).multiply(new Q().setFromAxisAngle(new V(1,0,0),Math.PI)),true);
    drop.read();drop.s=top.s;drop.target.copy(top.u);drop.lastTarget.copy(top.u);
    const y=drop.pos.y;sample(drop,{},108);
    assert.ok(y-drop.pos.y>5);
    console.log('R'+l.r,tests.length+'/'+tests.length,'min inverted contact ticks',minContact,'min crown m/s',round(minCrown),'peak approach m/s',round(maxEntry),'stationary fall m',round(y-drop.pos.y));
    drop.dispose();
  }
  for(const w of WALLS){
    const cp=CHECKS.findLastIndex(s=>s<w.s);
    assert.ok(Math.abs(Math.abs(section((w.s+w.end)/2).bank)*180/Math.PI-83)<.01);
    for(const model of PRESETS){
      const c=new Vehicle(model.parts,arena,cp);
      c.float=false;let steps=0,pass=false;
      for(let j=0;j<1900;j++){
        sample(c,{throttle:1});
        if(c.contacts&&Math.abs(c.up.y)<.28)steps++;
        if(passed(gates[cp+1],c.pos)){pass=true;break;}
      }
      assert.ok(steps>15&&pass,model.name+' wall '+cp);
      c.dispose();
    }
  }
  console.log('83 degree walls, passes',WALLS.length*PRESETS.length,'OK');
  for(const tune of ['soft','stiff']){
    for(const model of PRESETS)for(const bank of [...WALLS,...LOOPS]){
      const cp=CHECKS.findLastIndex(s=>s<bank.s),c=new Vehicle(model.parts,arena,cp,tune);
      let contact=0,pass=false;
      for(let j=0;j<2200;j++){
        sample(c,{throttle:1});
        if(c.contacts&&(bank.r?c.up.y<-.94:Math.abs(c.up.y)<.25))contact++;
        if(passed(gates[cp+1],c.pos)){pass=true;break;}
      }
      assert.ok(contact>10&&pass,tune+' '+model.name+' CP '+cp);
      c.dispose();
    }
    console.log(tune,'preset walls + loops, passes',(WALLS.length+LOOPS.length)*PRESETS.length,'OK');
  }
}finally{queue.free();flat.free();arena.free();}
