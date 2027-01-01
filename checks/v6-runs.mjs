// Usage: node checks/v6-runs.mjs [0..5|pack] [seed]
// Through the finish this driver only submits normal controls, G and R.
// Count real passes separately from UI notices. Never count a rescue as a pass.
import assert from 'node:assert/strict';
import {Race} from '../src/race.js';
import {pilot} from '../src/ai.js';
import {STEP,simulate} from '../src/physics.js';
import {PRESETS} from '../src/presets.js';
import {CHECKS,LOOPS,SPRINT,TOTAL,widthAt,section} from '../src/track.js';
const round=n=>+n.toFixed(2);
const finite=c=>Number.isFinite(c.pos.lengthSq()+c.vel.lengthSq()+c.speed+c.q.lengthSq()+c.s+c.omega.lengthSq());
function run(index,pack=false,seed=1324){
  const race=new Race(PRESETS[index].parts,'parkour',true,'balanced',pack,seed);
  const {car,bots,arena}=race;
  const driver={car,park:true,pace:36,id:2,lane:0};
  let high=0,last=0,repair=0,springs=0,turns=0,active=0,finish=0;
  let near=0,close=0,wheel=0,samples=0,passes=0,lost=0,contact=0;
  const falls=Array(5).fill(0),missed=Array(5).fill(0),hairpinExits=new Set();
  let lastToast=-Infinity,gap=Infinity;
  const speed=[],seen=[],inverted=new Set(),ranks=new Set(),notices={},kinds={},gaps=[];
  let drifts=0;
  const record=(t,d)=>{
    assert.notEqual(t,'invalid');
    if(t==='checkpoint'){
      seen.push(d);
      if(pack&&process.env.TRACE)console.log('CP',d,bots.map(b=>Math.round(b.s-car.s)).join(' '));
    }
    if(t==='finish')finish++;
    if(t==='spring')springs++;
    if(t==='impact')kinds[d.kind]=(kinds[d.kind]||0)+1;
    if(t==='duel'){
      gap=Math.min(gap,race.time-lastToast);
      assert.ok(gap>=3.5-1e-6);
      lastToast=race.time;
      notices[d.kind]=(notices[d.kind]||0)+1;
    }
  };
  race.onRivalEvent=(_,t,data)=>{
    assert.notEqual(t,'invalid');
    if(t==='impact'&&data.kind==='car')contact++;
  };
  try{
    for(let i=0;i<620*120&&!race.finished;i++){
      if(car.lift&&car.float)car.float=false; // same valve as G
      driver.s=car.s;driver.restarts=race.faults;
      const {turn,throttle,pitch,boost,spring,recharge,draft}=pilot(driver);
      assert.ok(Math.abs(turn)<=1&&Math.abs(throttle)<=1&&recharge===1&&draft===0);
      if(Math.abs(turn)>.18)turns++;
      const was=race.player.rank,previous=car.s;
      race.tick({turn,throttle,pitch,boost,spring},record);
      assert.ok(finite(car));
      if(car.contacts&&car.up.y<-.94&&LOOPS.some(l=>Math.abs(car.s-(l.s+l.end)/2)<5))inverted.add(race.checkpoint);
      for(const [k,s] of SPRINT.entries())if(previous<s&&car.s>=s)speed[k]=round(car.speed*3.6);
      for(const b of bots){
        if(!b.far&&b.car.drifting)drifts++;
        if(b.delay===30){
          if(b.s>CHECKS[b.cp+1]+10)missed[b.id]++;
          else if(b.car.pos.y<section(b.s).c.y-27)falls[b.id]++;
        }
        if(b.plan&&!b.far&&!b.delay&&b.time==null){
          assert.ok(Math.abs(b.plan.lane)<=widthAt(b.plannedS)/2-2.8+1e-5);
          if(b.s>=6568&&b.s<=6590)hairpinExits.add(b.id);
        }
        const d=b.s-car.s,old=gaps[b.id];
        assert.ok(finite(b.car)&&Number.isFinite(b.s+b.pos.lengthSq()+b.q.lengthSq()));
        gaps[b.id]=!b.far&&!b.delay&&!race.rescue&&b.time==null?d:null;
        if(i<360||gaps[b.id]==null||old==null||Math.abs(d-old)>1||Math.abs(d)>1||
          car.speed<5||b.car.speed<5||b.pos.distanceTo(car.pos)>25)continue;
        if(old>0&&d<=0&&race.player.rank<was)passes++;
        if(old<=0&&d>0&&race.player.rank>was)lost++;
      }
      if(i%12===0){
        ranks.add(race.player.rank);
        const within=dist=>bots.filter(b=>!b.far&&!b.delay&&b.time==null&&
          Math.abs(b.s-car.s)<=dist&&b.pos.distanceTo(car.pos)<=dist).length;
        samples++;if(within(100)>=2)near++;
        if(within(50)>=2)close++;if(within(25))wheel++;
        const awake=arena.objects.filter(o=>o.active);
        active=Math.max(active,awake.length);
        for(const o of awake){
          assert.ok(o.rb.isEnabled());
          assert.ok([car,...bots.filter(b=>!b.far).map(b=>b.car)].some(c=>c.pos.distanceTo(o.center)<362),
            JSON.stringify([i,o.kind,o.station,o.center,car.s,car.pos.distanceTo(o.center)]));
        }
      }
      if(race.rescue){high=CHECKS[race.checkpoint];last=i;}
      else if(car.s>high+1.5){high=car.s;last=i;}
      else if(i-last>450){
        race.reset(true);repair++;last=i;high=car.s;gaps.fill(null);
      }
    }
    const label=pack?'pack '+seed:PRESETS[index].name;
    console.log(label,JSON.stringify({seconds:round(race.time),cp:seen.length,finish,inverted:[...inverted],
      turns,springs,manualR:repair,falls:race.faults-repair,gateKmh:speed,awakeMax:active,objects:arena.objects.length,hits:kinds}));
    assert.ok(race.finished&&finish===1&&race.checkpoint===TOTAL&&turns>500);
    assert.deepEqual(seen,CHECKS.slice(1).map((_,i)=>i+1));
    assert.ok(LOOPS.every(l=>inverted.has(l.cp))&&speed.length===4&&Math.max(...speed)>250&&(pack||speed.every(v=>v>250)));
    assert.ok(race.faults<=(pack?18:10));
    if(pack){
      const packInfo={passes,lost,drifts,contacts:contact,ranks:[...ranks],notices,minInterval:round(gap),samples,
        physicalHairpinExits:hairpinExits.size,aiFalls:falls,missedGates:missed,two100mPct:round(near/samples*100),two50mPct:round(close/samples*100),
        one25mPct:round(wheel/samples*100),atPlayerFinish:bots.map(b=>Math.round(b.s))};
      console.log('competition',JSON.stringify(packInfo));
      // V4 freezes the board at player finish. Continue ONLY the five rivals
      // in this test world, using the same solver, to detect permanent stalls.
      for(let i=0;i<90*120&&bots.some(b=>b.time==null);i++){
        race.time+=STEP;
        const drivers=[];
        for(const b of bots)b.before(race,drivers);
        simulate(arena,drivers);
        for(const b of bots){b.after(race);assert.ok(finite(b.car));}
      }
      console.log('post-podium continuation [cp, seconds, rescues]',JSON.stringify(bots.map(b=>[b.cp,b.time&&round(b.time),b.restarts])));
      assert.ok(bots.every(b=>b.cp===TOTAL&&b.time!=null));
      assert.ok(drifts>0&&hairpinExits.size>0);
      assert.ok(near>samples/2&&passes>=2&&lost>=2&&ranks.size>=3&&contact>0);
      assert.ok(notices.pass&&notices.passed&&gap>=3.5-1e-6);
    }
  }finally{race.free();}
}
const [selection,seed]=process.argv.slice(2);
if(selection==null){
  for(let k=0;k<PRESETS.length;k++)run(k);
  run(0,true,1324);run(0,true,905317);
}else if(selection==='pack')run(0,true,Number(seed||1324));
else run(Number(selection));
