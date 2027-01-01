import assert from 'node:assert/strict';
import {Vector3 as V} from '../vendor/three.module.min.js';
import {Race} from '../src/race.js';
import {pilot} from '../src/ai.js';
import {PRESETS} from '../src/presets.js';
import {STEP} from '../src/physics.js';
import {roadworthy} from '../src/randomizer.js';
import {CHECKS,TOTAL,section,LOOPS,gates} from '../src/track.js';
const suv=PRESETS[0].parts;
function run(map,cp,fn,seed=1324){
  const race=new Race(suv,map,true,'balanced',true,seed,cp);
  try{
    const {bots,car,arena}=race;
    assert.equal(bots.length,5);assert.equal(race.standings.length,6);
    assert.equal(new Set(bots.map(b=>JSON.stringify(b.car.plan))).size,5);
    assert.equal(new Set(bots.map(b=>b.name)).size,5);
    for(const b of bots)assert.ok(roadworthy(b.car.plan)&&b.car.world===car.world&&b.car.rb.isEnabled());
    race.onRivalEvent=(_,t)=>assert.notEqual(t,'invalid');
    fn(race,bots,car,arena);
  }finally{race.free();}
}
run('parkour',0,(race,bots,c,a)=>{
  const ranks=new Set([race.player.rank]);
  const grid=bots.map(b=>Math.round(b.pos.x));
  assert.equal(new Set([...grid,0]).size,6);assert.ok(grid.every(x=>Math.abs(x)<24));
  for(let i=0;i<480;i++){
    race.tick(i<100?{}:{throttle:1,boost:true});ranks.add(race.player.rank);
    assert.ok(Math.abs(a.time-(i+1)*STEP)<1e-7);
    const sorted=[c.s,...bots.map(b=>b.s)].sort((x,y)=>y-x);
    assert.equal(race.standings[race.player.rank-1],race.player);
    assert.ok(Math.abs(sorted[race.player.rank-1]-c.s)<1);
  }
  console.log('grid',grid,'rank changes',Array.from(ranks),'after 4s m',bots.map(b=>b.s.toFixed(1)));
  assert.ok(ranks.size>=2&&bots.every(b=>b.s>45&&!b.far&&!b.restarts));
  assert.ok(a.objects.every(o=>!o.active&&!o.rb.isEnabled()));
  const size=a.types.size;
  race.setAI(false);assert.equal(race.standings.length,1);
  assert.ok(a.types.size<size);race.setAI(true);
  assert.equal(race.standings.length,6);
  const playerY=c.rb.translation().y;
  c.rb.setTranslation(new V(c.pos.x,playerY-60,c.pos.z),true);c.read();
  race.tick({});assert.equal(race.rescue,30);
  for(let i=0;i<30;i++)race.tick({});
  assert.ok(!race.rescue&&c.pos.distanceTo(gates[0].c)<2);
  console.log('toggle and player fall recovery 0.25 s OK');
});
// Controlled impact on the grid. Set the initial relative velocity once,
// then require two real contact events and transfer of momentum.
run('parkour',0,(race,bots,c)=>{
  const b=bots[0],r=b.car;
  r.rb.setTranslation(new V(0,r.origin.y,-8),true);r.read();b.s=r.s=8;
  c.rb.setLinvel(new V(0,0,-31),true);c.read();
  let a=0,d=0;
  race.onRivalEvent=(bot,t,e)=>{if(bot===b&&t==='impact'&&e.kind==='car')d=Math.max(d,e.impulse);};
  for(let i=0;i<24;i++)race.tick({},(t,e)=>{if(t==='impact'&&e.kind==='car')a=Math.max(a,e.impulse);});
  assert.ok(a>10&&d>10&&r.speed>6&&c.speed<27);
  console.log('contact peak impulses N s',a.toFixed(2),d.toFixed(2),'post m/s',c.speed.toFixed(2),r.speed.toFixed(2));
  r.rb.setTranslation(new V(0,15,-12),true);r.read();
  for(let i=0;i<32;i++)race.tick({});
  assert.ok(b.restarts===1&&r.pos.y>90&&b.cp===0);
  r.rb.setEnabledTranslations(false,false,false,true);
  for(let i=0;i<440;i++)race.tick({});
  assert.ok(b.restarts>=2);
  console.log('AI fall and stationary recovery OK');
});
run('parkour',0,(race,bots,c)=>{
  // V5 now waits for the player. Only actual leaders reach cruise in 25 s.
  for(let i=0;i<3000;i++)race.tick({});
  const b=bots.find(bot=>bot.far&&bot.cp>=1);
  assert.ok(b&&!b.car.rb.isEnabled());
  const start=b.pos.clone(),held=b.car.rb.translation();
  for(let i=0;i<120;i++)race.tick({});
  const metres=b.pos.distanceTo(start);
  assert.ok(metres>8&&metres<19&&b.pos.distanceTo(held)>20);
  const prev=b.pos.clone(),s=b.s;
  // Bring the observer within the wake threshold without moving the rival.
  const near=section(s-290);
  c.rb.setTranslation(near.c.clone().add(new V(0,1,0)),true);c.read();c.s=near.s;
  race.tick({});
  assert.ok(!b.far&&b.car.rb.isEnabled()&&b.pos.distanceTo(prev)<1.4&&b.car.speed>8);
  console.log('LOD, sleeping travel m',metres.toFixed(2),'wake step m',b.pos.distanceTo(prev).toFixed(3));
});
run('coast',0,(race,bots)=>{
  for(let i=0;i<660;i++)race.tick({throttle:1});
  console.log('coast 5.5s m',bots.map(b=>Math.round(b.s)));
  assert.ok(bots.every(b=>b.s>15&&Number.isFinite(b.car.speed)));
});
for(const loop of LOOPS)run('parkour',loop.cp,(race,bots)=>{
  const upside=new Set();
  for(let i=0;i<1700;i++){
    race.tick({});
    for(const b of bots)if(!b.far&&b.car.contacts&&b.car.up.y<-.94)upside.add(b.id);
    if(bots.every(b=>b.cp>loop.cp))break;
  }
  console.log('AI at R'+loop.r,'inverted',upside.size,'exit stations',bots.map(b=>Math.round(b.s)));
  assert.ok(upside.size>=4&&bots.every(b=>b.s>loop.end));
});
run('parkour',4,(race,bots,c,a)=>{
  const touched=new Set();
  for(let i=0;i<1300;i++){
    race.tick({throttle:1});
    for(const o of a.planks)if(Math.abs(o.rb.rotation().x)>.004)touched.add(o.rb.handle);
    for(const o of a.objects)if(o.active)assert.ok([c,...bots.filter(b=>!b.far).map(b=>b.car)].some(v=>v.pos.distanceTo(o.center)<362));
  }
  console.log('hinges moved',touched.size,'/',a.planks.length);
  assert.ok(touched.size>=3);
  const clock=race.time,cp=race.checkpoint;
  race.rebuild(PRESETS[2].parts);
  assert.equal(race.time,clock);assert.equal(race.checkpoint,cp);
  assert.ok(race.car.pos.distanceTo(gates[cp].c)<2);assert.equal(bots,race.bots);
});
if(process.argv.includes('--quick'))process.exit(0);
// Entire six-car game with normal inputs. The test driver may press R to
// repair a wreck. Never change world poses, speeds, checkpoints or clocks.
run('parkour',0,(race,bots,car,a)=>{
  let high=0,slow=0,peak=0,manual=0,finish=0,active=0;
  const podium=new Set(),gatesSeen=[],impacts={},inverted=new Set();
  race.onRivalEvent=(bot,t,e)=>{
    assert.notEqual(t,'invalid');
    const key=t==='impact'?e.kind:t;impacts[key]=(impacts[key]||0)+1;
  };
  for(let i=0;i<680*120&&!race.finished;i++){
    const s=car.s;
    const control=pilot({car,s,park:true,pace:36,id:2,lane:0,restarts:race.faults});
    race.tick(control,(t,d)=>{
      assert.notEqual(t,'invalid');
      if(t==='checkpoint')gatesSeen.push(d);
      if(t==='finish')finish++;
    });
    if(car.up.y<-.94&&car.contacts)inverted.add(race.checkpoint);
    if(s>9850&&s<10300)peak=Math.max(peak,car.speed*3.6);
    if(s>high+3||race.rescue){high=race.rescue?CHECKS[race.checkpoint]:s;slow=0;}
    else if(++slow>=600){race.reset(true);manual++;high=car.s;slow=0;}
    if(i%120===0){
      podium.add(race.player.rank);active=Math.max(active,a.objects.filter(o=>o.active).length);
      if(i%4800===0)console.log('time',i/120,'CP',race.checkpoint,'m',Math.round(car.s),'repairs',manual);
    }
  }
  console.log('race',race.time.toFixed(2),'s','faults',race.faults,'repairs',manual,'peaks',Math.round(peak),'km/h','active',active,'/',a.objects.length,'inverted',Array.from(inverted),'ranks',Array.from(podium),'impacts',impacts);
  assert.ok(race.finished&&finish===1&&race.standings.length===6);
  assert.deepEqual(gatesSeen,CHECKS.slice(1).map((_,i)=>i+1));
  assert.ok(LOOPS.every(l=>inverted.has(l.cp))&&peak>260&&race.checkpoint===TOTAL);
  assert.ok(impacts.car>0&&impacts.break>0&&(impacts.arm||impacts.hammer||impacts.boulder));
  console.log('continuous six-car race OK',race.standings.map(d=>[d.rank,d.name,Math.round(d.s)]));
});
