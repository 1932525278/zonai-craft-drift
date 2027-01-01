import {Vector3 as V,Quaternion,Matrix4,MathUtils} from '../vendor/three.module.min.js';
import {Vehicle,STEP} from './physics.js';
import {randomCar,generator,TYPES} from './randomizer.js';
import {section,at,LOOPS,WALLS,BEAMS,JUMPS,SLOPES,HAZARDS,CHECKS,gates,passed,LENGTH,TOTAL} from './track.js';
import {roadX,roadYaw,sampleWorldHeight,SEA} from './coast.js';

const {clamp,lerp}=MathUtils;
const names=['涡轮铁憨憨','云朵大盗','阿布快跑','弹簧队长','风中土豆','彩虹小满','追风团子','暴走小葵','山顶老王','闪电芒果'];
export const GRID=[[-18,-2],[-12,2],[-6,-2],[6,2],[13,-2]];
export const COAST_FINISH=1000;
const banked=[...WALLS,...LOOPS];
const mix=(s,a,b)=>clamp((s-a)/(b-a),0,1);
function laneFor(bot,s){
  if(!bot.park)return [-5,3,0,-3,5][bot.id];
  const x=bot.lane;
  for(const [a,b] of BEAMS)if(s>a-130&&s<b+75){
    const lane=bot.car.narrow?0:x<0?-12:12;
    return lerp(x,lane,Math.min(mix(s,a-130,a-15),mix(s,b+75,b)));
  }
  if(s<330)return lerp(GRID[bot.id][0],x,mix(s,180,330));
  if(s>1790&&s<2130)return Math.sign(x)*Math.max(5,Math.abs(x));
  for(const slope of SLOPES)if(s>slope.s-100&&s<slope.end+60)return Math.sign(x)*(16+bot.id*.22);
  for(const h of HAZARDS){
    if(!h.x||s<h.s-75||s>h.s+16)continue;
    // Far side is outside the reach of the arm.
    return lerp(x,-Math.sign(h.x)*12,mix(s,h.s-75,h.s-20));
  }
  return x;
}
function frame(bot,s){
  if(bot.park)return section(s);
  const x=roadX(s),h=-roadYaw(s);
  return {s,c:new V(x,sampleWorldHeight(x,-s).height,-s),u:new V(0,1,0),r:new V(Math.cos(h),0,Math.sin(h)),
    f:new V(Math.sin(h),0,-Math.cos(h)),bowl:0};
}
export function pilot(bot){
  const {car:c,park,s}=bot;
  const look=clamp(c.speed*.46,12,29),target=frame(bot,s+look);
  const lane=laneFor(bot,s+look),aim=at(target,lane).sub(c.pos);
  const bank=park&&banked.find(b=>s>b.s-40&&s<b.end+68);
  c.guideLane=clamp(bot.lane*.73,-8,8);
  const yaw=Math.atan2(aim.dot(c.right),Math.max(4,aim.dot(c.forward)));
  let turn=bank?0:clamp(yaw*(c.narrow?1.55:1.94),-1,1);
  let speed=park?bot.pace:29;
  if(park){
    if(s>5800&&s<6580)speed=30;
    if(s>1250&&s<1750||s>6600&&s<7000)speed=32;
    if(s>1800&&s<2120)speed=30;
  }
  const jump=park&&JUMPS.find(([a,b])=>s>a-90&&s<b+80);
  const sprint=park&&(bank||jump||s>9870);
  const throttle=!sprint&&c.speed>speed+4?-1:1;
  const boost=!!(c.contacts&&!sprint&&Math.abs(turn)<.38&&c.speed<speed-2&&(!park||s>260));
  let pitch;
  if(!c.grounded&&c.air>.075){
    turn=c.wings?clamp(c.right.y*1.6,-.3,.3):0;
    if(c.wings)pitch=clamp(-c.forward.y*.9-c.omega.dot(c.right)*.16-.13,-.58,.45);
  }
  const spring=park&&c.springs&&c.grounded&&HAZARDS.some(h=>h.x&&h.s>s+8&&h.s<s+19&&
    Math.abs(c.pos.clone().sub(section(h.s).c).dot(section(h.s).r)-h.x)<12);
  return {turn,throttle,boost,spring,pitch};
}

class Rival{
  constructor(race,id,model,name,pace){
    this.id=id;this.model=model.name;this.name=name;this.pace=pace;this.park=race.park;
    this.lane=[-12.4,-7,-2.7,5.8,12][id];this.cp=race.checkpoint;
    this.car=new Vehicle(model.parts,race.arena,this.cp);
    this.restarts=0;this.far=false;this.offset=new V();this.rotation=new Quaternion();
    this.spawn(race,true);
  }
  spawn(race,first=false){
    const c=this.car,i=this.id;
    if(!first){c.reset(this.cp);this.restarts++;}
    const [x,z]=this.park&&this.cp===0?GRID[i]:
      this.park?[this.lane,i%2?5:-8]:[[-7,7,-8,0,8][i],i<2?1:-10];
    const {pos}=race.arena.start(this.cp);
    const p=c.origin.clone().addScaledVector(c.right,x).addScaledVector(c.forward,z);
    if(!this.park)p.y+=sampleWorldHeight(p.x,p.z).height-pos.y;
    else if(gates[this.cp].bank){
      const row=section(CHECKS[this.cp]+z);
      p.copy(at(row,x,c.tune.rest+.025));
      c.rb.setRotation(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(row.r,row.u,row.f.clone().negate())),true);
      c.target.copy(row.u);c.lastTarget.copy(row.u);
    }
    c.rb.setTranslation(p,true);c.read();c.fragile=race.car.fragile;
    this.s=c.s=this.park?Math.max(0,CHECKS[this.cp]+z):-p.z;
    this.best=this.s;this.stuck=this.delay=0;this.far=false;
    this.pos=c.origin;this.q=c.q;
  }
  // Kinematic view of a sleeping vehicle. Carry the last physical offset and
  // orientation into cruise and decay them, including the vertical jump arc.
  cruisePose(){
    const row=frame(this,this.s),lane=this.cruiseLane;
    const base=at(row,lane,this.car.tune.rest-.11);
    const forward=frame(this,this.s+.7).c.sub(row.c).normalize();
    if(this.park)for(const [a,b,grade] of JUMPS)if(this.s>=a&&this.s<b){
      const t=(this.s-a)/(b-a),end=section(b).c.y;
      const launch=section(a).c.y;
      base.y=lerp(launch,end,t)+.93+4*t*(1-t)*grade*(b-a)*.4;
      forward.copy(row.f);forward.y=(end-launch)/(b-a)+1.6*grade*(1-2*t);forward.normalize();
    }
    const right=forward.clone().cross(row.u).normalize();
    const up=right.clone().cross(forward);
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right,up,forward.clone().negate()));
    return {base,q,forward};
  }
  sleep(){
    this.cruiseLane=laneFor(this,this.s);
    const {car:c}=this,{base,q}=this.cruisePose();
    this.offset.copy(c.origin).sub(base);this.rotation.copy(c.q).multiply(q.invert());
    this.pos=c.origin.clone();this.q=c.q.clone();this.speed=clamp(c.speed,18,70);
    c.rb.setEnabled(false);
    for(const d of c.debris)d.rb.setEnabled(false);
    this.far=true;
  }
  wake(){
    const {car:c}=this,{forward}=this.cruisePose();
    c.rb.setTranslation(this.pos,true);c.rb.setRotation(this.q,true);
    c.rb.setLinvel(forward.multiplyScalar(this.speed),true);c.rb.setAngvel(new V(),true);
    c.rb.setEnabled(true);
    for(const d of c.debris)d.rb.setEnabled(true);
    c.read();c.target.copy(c.up);c.lastTarget.copy(c.up);
    c.s=this.s;c.cp=this.cp;c.air=0;c.jumpStart=null;c.steer=0;c.lastPad=null;
    this.best=this.s;this.stuck=0;this.far=false;this.pos=c.origin;this.q=c.q;
  }
  cruise(race){
    const lead=this.s-race.car.s;
    const bank=this.park&&banked.find(b=>this.s>=b.s-80&&this.s<b.end);
    const pace=bank?62:this.pace+clamp(-lead*.014,-12,14);
    this.speed=lerp(this.speed,pace,.022);
    this.s=Math.min(this.park?LENGTH:COAST_FINISH,this.s+STEP*this.speed);
    this.cruiseLane+=clamp(laneFor(this,this.s+18)-this.cruiseLane,-9*STEP,9*STEP);
    const {base,q}=this.cruisePose();
    this.offset.multiplyScalar(.974);this.rotation.slerp(identity,.026);
    this.pos.copy(base).add(this.offset);this.q.copy(q).premultiply(this.rotation);
    this.check(race);
  }
  before(race,drivers){
    if(this.time!=null)return;
    if(this.delay){
      if(!--this.delay)this.spawn(race);
      return;
    }
    const dist=this.pos.distanceToSquared(race.car.pos);
    if(!this.far&&dist>360**2)this.sleep();
    else if(this.far&&dist<=340**2)this.wake();
    if(this.far){this.cruise(race);return;}
    this.car.fragile=race.car.fragile;
    drivers.push({car:this.car,input:pilot(this),emit:(type,data)=>{
      if(type==='impact'||type==='break'||type==='invalid')race.onRivalEvent?.(this,type,data);
    }});
  }
  check(race){
    if(this.park){
      const g=gates[this.cp+1];
      if(g&&(this.far?this.s>=g.s:passed(g,this.car.pos)))this.cp++;
      if(!this.far){this.car.cp=this.cp;this.car.baseHeight=gates[this.cp].c.y;}
    }else{
      for(const gate of race.coastGates)if(gate>this.cp&&this.s>=gate)this.cp=gate;
    }
    if(this.park?this.cp===TOTAL:this.s>=COAST_FINISH){
      this.time=race.time;
      this.car.rb.setEnabled(false);
    }
  }
  after(race){
    if(this.time!=null||this.far||this.delay)return;
    this.s=this.car.s;this.check(race);
    if(this.time!=null)return;
    if(this.s>this.best+1.5){this.best=this.s;this.stuck=0;}
    else this.stuck+=STEP;
    const missed=this.park&&this.s>CHECKS[this.cp+1]+10;
    if(this.stuck>=3.2||missed||this.car.pos.y<(this.park?section(this.s).c.y-27:SEA+.35)){
      this.delay=Math.round(.25/STEP);this.car.rb.setEnabled(false);
    }
  }
  dispose(){this.car.dispose();}
}
const identity=new Quaternion();
export function fleet(race,seed){
  const rnd=generator(seed),pick=list=>list.splice(Math.floor(rnd()*list.length),1)[0];
  const types=TYPES.map((_,i)=>i),pool=[...names];
  return Array.from({length:5},(_,i)=>new Rival(race,i,randomCar(Math.floor(rnd()*2**32),pick(types)),pick(pool),35+6*rnd()));
}
