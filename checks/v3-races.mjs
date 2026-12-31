import assert from 'node:assert/strict';
import {Race} from '../src/race.js';
import {PRESETS} from '../src/presets.js';
import {gates,passed,section,WALL,WALL_END} from '../src/track.js';
import {Vehicle} from '../src/physics.js';
import {SUSPENSION} from '../src/suspension.js';

const clamp=x=>Math.max(-1,Math.min(1,x));
assert.equal(section((WALL+WALL_END)/2).bank,Math.PI/2);
// Same start as a player, continuous clock and moving obstacles. The pilot
// only steers, brakes, uses the accelerator, elevator, balloon valve and jets.
for(const [idx,{name,parts}] of PRESETS.entries()){
  const race=new Race(parts,'parkour'),c=race.car;
  const bike=idx===2,boat=idx===3,jet=idx===4;
  const rocksLane=[9.5,9.5,9,9.5,9.95][idx],exitLane=[7.5,5.4,0,-6.6,7.5][idx];
  const checks=[],bridges=new Set(),pads=new Set();
  let wall=0,inverted=0,finish=0;
  c.float=false;
  const event=(type,data)=>{
    assert.ok(!['invalid','fall','respawn','break'].includes(type),name+' '+type+' at CP '+race.checkpoint);
    if(type==='checkpoint')checks.push(data);
    if(type==='pad')pads.add(data);
    if(type==='finish')finish++;
  };
  try{
    for(let i=0;i<8000&&!race.finished;i++){
      const cp=race.checkpoint,leavingWall=cp===3&&c.pos.x>48;
      const frame=gates[leavingWall?4:cp],delta=c.pos.clone().sub(frame.c);
      const s=frame.s+delta.dot(frame.f),x=delta.dot(frame.r),v=c.speed;
      const yaw=Math.atan2(c.forward.dot(frame.r),c.forward.dot(frame.f));
      const aim=(target,look=14,gain=1.8)=>clamp(gain*(Math.atan2(target-x,look)-yaw));
      let turn=0,throttle=1,pitch,boost=false;
      if(cp<2){
        if(jet&&s>76&&s<89)pitch=-1;
        if(s>112&&s<149&&c.contacts&&v>14)throttle=-1;
        if(s>(idx===0||jet?126:140))
          turn=aim(s<195?6.5:s<228?0:s<264?-6.5:0,Math.max(12,v*.46));
      }else if(cp===2)turn=aim(0);
      else if(cp===3){
        if(boat&&c.pos.x>54&&s>608){
          c.float=true;turn=aim(0,14,1.2);
        }else if(c.pos.x>50)turn=aim(s>(bike||jet?581:587)?rocksLane:0,bike?16:13,bike?1.5:1.8);
        else if(s<452)turn=aim(0,11,2);
      }else if(cp===4){
        if(boat){
          c.float=s<703;turn=clamp(1.3*(Math.atan2(-x-c.vel.z*1.25,28)-yaw));boost=s<750;
        }else{
          turn=aim(s<(idx===1?720:733)?rocksLane:0,Math.max(bike?16:13,v*.39),bike?1.5:1.8);
          boost=s>635&&s<692;
        }
      }else if(cp===5){
        if(s<827&&c.pos.y<98)turn=aim(0,13,1.7);
        if(c.pos.x>gates[6].c.x-21&&c.pos.y<98&&!bike){
          const dx=c.pos.z-gates[6].c.z;
          turn=clamp(1.8*(Math.atan2(exitLane-dx,12)-yaw));
        }
      }else if(s<1080)turn=aim(bike?0:boat?-7.5:7.5,14,1.9);
      race.tick({turn,throttle,pitch,boost},event);
      if(cp===2)for(const n of c.tires){
        if(n.contact&&race.arena.types.get(n.hitHandle)?.kind==='bridge')bridges.add(n.hitHandle);
      }
      if(cp===3&&c.contacts&&Math.abs(c.up.y)<.16)wall++;
      if(cp===5&&c.contacts&&c.up.y<-.94)inverted++;
    }
    assert.deepEqual(checks,[1,2,3,4,5,6,7]);
    assert.ok(race.finished&&finish===1&&!race.faults&&!c.debris.length);
    assert.ok(wall>20&&inverted>20&&bridges.size===2&&pads.size===9);
    if(bike)assert.equal(race.collected.size,6);
    console.log(name,'7/7',race.time.toFixed(2)+'s','wall/inverted steps',wall,inverted,'faults',race.faults);
  }finally{race.free();}
}

// Verify that tuning does not remove the ability to drive a vertical wall
// or an inverted loop. In these isolated runs even steering is left alone.
for(const tune of Object.keys(SUSPENSION)){
  for(const [index,{name,parts}] of PRESETS.entries())for(const cp of [3,5]){
    const c=new Vehicle(parts,undefined,cp,tune);
    try{
      c.float=false;
      let contact=0,crossed=false;
      for(let i=0;i<1500;i++){
        c.step({throttle:1},t=>assert.ok(!['invalid','break'].includes(t)));
        if(c.contacts&&(cp===3?Math.abs(c.up.y)<.16:c.up.y<-.94))contact++;
        if(passed(gates[cp+1],c.pos)){crossed=true;break;}
      }
      assert.ok(crossed&&contact>10,[index,name,tune,cp,contact,crossed].join(' '));
    }finally{c.arena.free();}
  }
  console.log(tune,'5 walls and 5 loops OK');
}
