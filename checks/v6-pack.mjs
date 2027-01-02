// Isolate the controller first, then measure both modes in the running game.
import assert from 'node:assert/strict';
import {Race} from '../src/race.js';
import {PRESETS} from '../src/presets.js';
import {pacing,pilot,cornerPlan} from '../src/ai.js';
import {LENGTH,CHECKS,LOOPS,WALLS,JUMPS} from '../src/track.js';
const round=n=>+n.toFixed(2);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const make=(cp,on=true)=>new Race(PRESETS[0].parts,'parkour',true,'balanced',on,1324,cp);
const pace=(s,lead,far=false,v=38)=>pacing({s,park:true,id:2,pace:38,far},{car:{s:s-lead,speed:v},time:0});
for(const lead of [-600,-300,-150,-65,0,75,130,140,300,600]){
  const p=pace(4750,lead,lead< -130||lead>175);
  console.log('curve lead, target m/s, chase, wait',lead,round(p.speed),round(p.chase),round(p.wait));
  if(lead>=140)assert.ok(p.speed>=6&&p.speed<=9);
  else if(lead>=75)assert.ok(p.speed>=10&&p.speed<=14);
  else if(lead<=-280)assert.ok(p.speed>=60&&p.speed<=88);
  else if(lead<=-135)assert.ok(p.speed>=64&&p.speed<=88);
}
for(const b of [...LOOPS,...WALLS,...JUMPS]){
  const s=b.s??b[0],end=b.end??b[1];
  for(const far of [true,false]){
    for(const m of [s-50,s,(s+end)/2,end]){
      const p=pace(m,340,far);
      assert.ok(p.stunt&&p.speed>=(b.s?64:b[3]));
    }
    // Neighboring jumps/loops can overlap their approach protection.
    const p=pace(end+20,340,far);
    if(!p.stunt)assert.ok(p.speed<20);
  }
}
const fade=[420,315,210,105,0].map(d=>pace(LENGTH-d-155,-155).chase);
for(const [i,f] of fade.entries())assert.ok(Math.abs(f-(1-i*.65/4))<1e-6);
console.log('420/315/210/105/0m chase fraction',fade.map(round));
const entry=cornerPlan(5760,68),hair=cornerPlan(5860,68),exit=cornerPlan(6590,68);
console.log('hairpin approach, apex, exit speed limits',...([entry,hair,exit].map(p=>round(p.speed))));
assert.ok(entry.speed<55&&hair.speed<31&&exit.speed>hair.speed&&hair.cut>0&&cornerPlan(6010,68).cut<0);
const idle=make(0);
try{
  const near=[],late=[];
  let far=0,peak=0,jet=0;
  for(let i=0;i<25*120;i++){
    idle.tick({});
    const leader=idle.standings[0];
    assert.ok(idle.car.s<1);
    if(leader===idle.player)continue;
    peak=Math.max(peak,leader.s);
    const v=leader.far?leader.speed:leader.car.speed;
    if(leader.s>180&&leader.s<220&&!leader.delay)near.push(v);
    if(i>=20*120){late.push(v);if(leader.far)far++;}
    for(const b of idle.bots)if(!b.far&&!b.delay&&b.pacing?.lead>45&&!b.pacing.stunt&&b.car.boost)jet++;
  }
  const base=mean(idle.bots.map(b=>b.pace));
  console.log('stationary 25s',JSON.stringify({nominal:round(base),leader180to220:round(mean(near)),
    final5sMean:round(mean(late)),final5sCruiseTicks:far,maxLead:round(peak),boostWhileWaiting:jet,
    lastSpeeds:idle.bots.map(b=>round(b.far?b.speed:b.car.speed)),slots:idle.bots.map(b=>round(b.slotOffset))}));
  assert.ok(near.length>100&&mean(near)<base*.45&&mean(late)<2&&peak<=260&&far>0&&jet===0);
}finally{idle.free();}

// Delayed AI switch uses the game's own staggered checkpoint grid. All seven
// models accelerate from rest, behind an already boosting player.
const chase=make(26,false);
try{
  const target=[],actual=[],nominal=[],tops=Array(7).fill(0),engaged=new Set();
  let gap=0,charge=1,force=0,playerTop=0;
  const driver={car:chase.car,id:2,park:true,pace:60,lane:0};
  for(let i=0;i<120*12&&!chase.finished;i++){
    if(i===330)chase.setAI(true);
    driver.s=chase.car.s;
    chase.tick({turn:pilot(driver).turn,throttle:1,boost:true});
    playerTop=Math.max(playerTop,chase.car.speed);
    for(const b of chase.bots){
      const p=b.pacing;
      gap=Math.max(gap,chase.car.s-b.s);
      // The back row now crosses into pursuit cruise during acceleration.
      // Record the whole pursuit but only sample jet/draft on live bodies.
      if(!b.delay&&p.lead< -30&&!p.stunt)tops[b.id]=Math.max(tops[b.id],b.far?b.speed:b.car.speed);
      if(b.far||b.delay||p.stunt||p.lead>=-30)continue;
      if(b.car.boost)engaged.add(b.id);
      const input=b.controls;
      charge=Math.max(charge,input.recharge);force=Math.max(force,input.draft);
      if(b.s>CHECKS[26]+75){
        target.push(p.speed);actual.push(b.car.speed);nominal.push(b.pace);
      }
    }
  }
  console.log('player steering + continuous W+boost, 2.75s head start',JSON.stringify({playerPeak:round(playerTop),
    base:round(mean(nominal)),target:round(mean(target)),physical:round(mean(actual)),
    sampleTicks:actual.length,peakMps:tops.map(round),maxGap:round(gap),jets:engaged.size,
    recharge:round(charge),draftMS2:round(force)}));
  assert.ok(chase.finished&&chase.player.rank===1&&engaged.size===7&&mean(target)>mean(nominal)+10);
  assert.ok(actual.length>300&&mean(tops)>42&&mean(actual)>mean(nominal)&&charge>1.4&&charge<=1.8&&force>0&&gap<280);
}finally{chase.free();}

// The player has nearly completed CP25 before enabling opponents. Each
// racer is beyond the sleep threshold and must return under its own pace.
const far=make(25,false);
try{
  const driver={car:far.car,park:true,id:2,pace:36,lane:0},wake=[],speeds=[];
  let first=0;
  for(let i=0;i<120*24&&wake.length<7;i++){
    if(!far.bots.length&&far.car.s>10685){far.setAI(true);first=mean(far.bots.map(b=>far.car.s-b.s));}
    const old=far.bots.map(b=>b.far?b.pos.clone():null);
    driver.s=far.car.s;
    far.tick(pilot(driver));
    for(const b of far.bots){
      if(b.far){
        assert.ok(!b.car.rb.isEnabled());
        if(b.speed>50)speeds.push(b.speed);
      }else if(old[b.id]){
        const move=old[b.id].distanceTo(b.pos);
        assert.ok(move<1.2&&b.car.rb.isEnabled());
        wake.push([b.id,round(far.car.s-b.s),round(move)]);
      }
    }
  }
  console.log('far chase, initial mean gap, peak speed, rejoin [id,gap,step]',round(first),
    round(Math.max(...speeds)),JSON.stringify(wake));
  assert.ok(first>360&&Math.max(...speeds)>60&&new Set(wake.map(a=>a[0])).size===7);
  assert.ok(wake.every(a=>a[1]>58&&a[1]<=61));
}finally{far.free();}

// Leave the grid occupied for a full minute. Sleeping front-runners
// must keep their separation all the way back into the contact solver.
{
  const r=make(0),driver={car:r.car,park:true,id:2,lane:0,pace:36};
  try{
    for(let k=0;k<7200;k++)r.tick({});
    const held=r.bots.filter(b=>b.far);
    const neighbours=(b,list)=>list.filter(o=>o!==b).map(o=>b.pos.distanceTo(o.pos));
    const parked=Math.min(...held.flatMap(b=>neighbours(b,held)));
    console.log('idle 60 s',held.map(b=>[b.id,Math.round(b.s)]),'parked distance',parked);
    const wake=new Set();
    let closest=Infinity,peak=0;
    r.onRivalEvent=(b,t,d)=>{
      if(t==='impact'&&d.kind==='car')peak=Math.max(peak,d.impulse);
      assert.notEqual(t,'invalid');
    };
    for(let i=0;i<3200&&wake.size<held.length;i++){
      driver.s=r.car.s;r.tick(pilot(driver));
      for(const b of held)if(!b.far&&!wake.has(b)){
        wake.add(b);
        closest=Math.min(closest,...neighbours(b,held));
      }
    }
    console.log('wake count',wake.size,'min spacing at wake',closest,'peak contact',peak);
    assert.ok(held.length>=3&&parked>7&&wake.size===held.length&&closest>7&&peak<20);
  }finally{r.free();}
}
