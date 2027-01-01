import {Vector3 as V,Quaternion,Matrix4,MathUtils} from '../vendor/three.module.min.js';
import {Vehicle,STEP} from './physics.js';
import {randomCar,generator,TYPES} from './randomizer.js';
import {section,at,LOOPS,WALLS,BEAMS,JUMPS,SLOPES,ROWS,HAMMER_R,angle,lateral,opening,SPRINT,CHECKS,gates,passed,LENGTH,TOTAL} from './track.js';
import {roadX,roadYaw,sampleWorldHeight,SEA} from './coast.js';

const {clamp,lerp}=MathUtils;
const names=['涡轮铁憨憨','云朵大盗','阿布快跑','弹簧队长','风中土豆','彩虹小满','追风团子','暴走小葵','山顶老王','闪电芒果'];
export const GRID=[[-18,-2],[-13.35,2],[-5.3,-2],[5.3,2],[13.4,-2]];
export const COAST_FINISH=1000;
const banked=[...WALLS,...LOOPS];
const mix=(s,a,b)=>clamp((s-a)/(b-a),0,1);
// Leave a full car width on either side of a player who is still
// standing at the checkpoint when the staggered back row starts.
const restartLanes=[-15.3,-10.4,-5.8,6.4,13.1];
const slots=[28,8,-12,-35,-65];
const special=s=>banked.find(b=>s>b.s-90&&s<b.end+14)||
  JUMPS.find(([a,b])=>s>a-84&&s<b+16);
export function pacing(bot,race){
  const {s,park,pace,id}=bot,player=race.car,lead=s-player.s;
  // Cross-fade a pair of roles periodically. The five drivers keep their
  // own engine, lane and cornering preferences throughout the swap.
  const cycle=race.time/32,shift=Math.floor(cycle),a=(id+shift)%5;
  const slotOffset=lerp(slots[a],slots[(a+1)%5],MathUtils.smoothstep(cycle%1,.58,1))
    +5*Math.sin(race.time*.36+id*2);
  const excess=lead-slotOffset;
  const fade=park ? .35+.65*clamp((LENGTH-Math.max(player.s,s))/420,0,1):1;
  const chase=Math.max(mix(-lead,30,135),mix(-excess,0,105)*.85)*fade;
  const wait=Math.max(mix(lead,40,123),mix(excess,12,132)*.82);
  const base=park?pace:29;
  const stunt=park&&special(s);
  let speed=base+chase*22-wait*(base-21);
  if(lead>120)speed=lerp(speed,15,mix(lead,120,260));
  if(lead>260)speed=lerp(15,9,mix(lead,260,500));
  if(bot.far&&lead<-220){
    const pursuit=Math.min(88,Math.max(52,player.speed+24+id*2));
    speed=lerp(speed,base+(pursuit-base)*fade,mix(-lead,220,280));
  }
  if(stunt)speed=Math.max(speed,stunt.s?64:stunt[3]);
  return {slotOffset,lead,excess,fade,chase,wait,speed,stunt};
}

const widthOf=c=>Math.max(...c.plan.map(p=>Math.abs(p.x)))+.6;
function approachTime(distance,v,target){
  if(distance<=0)return 0;
  const accel=target>=v?14:-22;
  const t=(target-v)/accel;
  const range=(target+v)*t/2;
  return distance>range?t+(distance-range)/Math.max(4,target):
    2*distance/Math.max(.1,v+Math.sqrt(Math.max(0,v*v+2*distance*accel)));
}
// Pick an opening at the estimated contact time, not the current photograph.
// If the row is closing, reduce speed on approach to catch the next window.
function movingGap(row,bot,x,d,speed){
  const {car:c}=bot,h=row.parts[0],now=c.arena.time;
  const half=bot.half??=widthOf(c);
  const v=bot.far?bot.speed:c.speed;
  const eta=approachTime(d,v,speed),sprint=row.s>=SPRINT[0];
  let lane=0,delay=0;
  if(row.kind==='shear'){
    lane=clamp(bot.lane*.18,-1.75,1.75);
    let arrival=eta;
    if(sprint&&bot.s<9900)arrival=approachTime(9900-bot.s,v,speed)+(row.s-9900)/74;
    for(;delay<2;delay+=.05){
      const time=now+arrival+delay;
      const margin=sprint ? .17 : .21;
      if(Math.min(opening(h,time-margin),opening(h,time+margin))*5.65>half+.45+Math.abs(lane))break;
    }
    if(sprint)d=Math.min(d,9900-bot.s);
  }else if(row.kind==='slider'){
    const predicted=lateral(h,now+eta);
    const dir=predicted>0?-1:1;
    lane=dir*clamp(15.4-Math.abs(predicted)*.34,10.5,15.4);
    if(d<32&&Math.abs(x)>7&&Math.abs(x-predicted)>h.half+half)lane=x;
  }else if(row.kind==='arm'){
    const triple=row.parts.length===3;
    lane=row.side?Math.sign(bot.lane)*7.65:triple?(x<0?-6.8:6.8):0;
    if(c.springs&&!row.side&&!triple&&bot.race)lane=clamp(bot.lane,-7,7);
    if(!c.springs||c.cooldown>eta){
      // The bar is closest to edge-on at PI/2, repeating every half turn.
      for(;delay<1.8;delay+=.04){
        const open=row.parts.every(p=>{
          const a=now+eta+delay;
          const when=a+Math.sign(lane-p.x)*Math.sin(angle(p,a))*p.half/Math.max(24,v);
          return Math.abs(p.x-lane)>p.half*Math.max(...[-.15,0,.15].map(dt=>
            Math.abs(Math.cos(angle(p,when+dt)))))+half+.85;
        });
        if(open)break;
      }
    }
  }else{
    let best=-Infinity;
    const centers=row.parts.map(p=>lateral(p,now+eta));
    for(let l=-16;l<=16;l+=.5){
      const space=Math.min(...centers.map(center=>Math.abs(l-center)))-HAMMER_R-half;
      const score=Math.min(space,3)-.16*Math.abs(x-l)-.035*Math.abs(bot.lane-l)
        -Math.max(0,Math.abs(x-l)-eta*12)*.7;
      if(score>best){lane=l;best=score;}
    }
  }
  if(delay>0&&d>(row.kind==='arm'?18:3)){
    const approach=approachTime(d,v,speed);
    speed=Math.min(speed,Math.max(4,(d-2)/(approach+delay)));
  }
  return {lane,speed};
}

function slalom(bot,slope,x,speed){
  const {car:c,s}=bot,risks=[],road=section(s),d=s-slope.s;
  // Enter outside the centre pin, cut inside the next pair, then switch
  // shoulders. Choose a reachable line even when several balls converge.
  const dir=(bot.lane<0?-1:1)*((bot.restarts||0)%2?-1:1);
  const line=dir*(7.4-7.4*mix(d,59,96)-7.4*mix(d,138,178)+7.4*mix(d,205,241))
    -5.3*mix(d,230,260);
  // Predict downhill encounters in the track frame, including rebounds.
  for(const b of c.arena.balls){
    if(b.slope!==slope||!b.active||b.station<s-3||b.station>s+150)continue;
    const v=b.rb.linvel(),p=b.center.clone().sub(road.c);
    const eta=p.dot(road.f)/Math.max(4,Math.max(23,c.speed)-road.f.dot(v));
    if(eta<0||eta>2.2)continue;
    risks.push([p.dot(road.r)+eta*road.r.dot(v),eta,4.9]);
  }
  for(const r of ROWS)if(r.kind==='pin'&&r.s>s-5&&r.s<s+58)
    risks.push([r.parts[0].x,(r.s-s)/Math.max(23,c.speed),6.15]);
  let best=Infinity,lane=x;
  for(let l=-13;l<=13;l++){
    let cost=Math.abs(l-x)*.13+Math.abs(l-line)*1.4;
    for(const [pos,t,w] of risks){
      const hit=x+clamp(l-x,-Math.max(.2,t)*12,Math.max(.2,t)*12);
      cost+=Math.max(0,w-Math.abs(hit-pos))**2/(.4+t)*(w>5?6:.28);
    }
    if(cost<best){best=cost;lane=l;}
  }
  return {lane:clamp(lane,x-5,x+5),speed:Math.min(speed,42),spring:best>16&&Math.abs(road.r.dot(c.forward))<.055&&Math.abs(x)<10};
}

export function laneFor(bot,s,speed=bot.pace){
  const home=bot.lane;
  if(!bot.park)return {lane:[-5,3,0,-3,5][bot.id],speed};
  const c=bot.car,road=section(s);
  const x=bot.far?bot.cruiseLane:c.pos.clone().sub(road.c).dot(road.r);
  if(bot.race&&bot.cp>0&&s<CHECKS[bot.cp]+12&&s>=CHECKS[bot.cp]-10&&
    c.arena.time-bot.launched<3&&s<=bot.launchS+20)return {lane:restartLanes[bot.id],speed};
  if(s>10720&&bot.race){
    // Six staggered approaches share the take-off. Leave room for the
    // widest wing at the centre, without converging into one queue.
    const lane=[-12.4,-6.3,0,6.3,12.4][bot.id];
    return {lane,speed};
  }
  if(s<148)return {lane:bot.race?GRID[bot.id][0]:home,speed};
  if(c.wings&&s>359&&s<675)return {lane:10.5,speed:Math.min(33,speed)};
  if(!c.wings&&s>458&&s<675)return {lane:-10,speed:Math.min(34,speed)};
  if(s>1790&&s<2110)return {lane:x<0?-10:10,speed:Math.min(speed,32)};
  for(const [a,b] of BEAMS)if(s>a-98&&s<b+15){
    if(c.narrow||!bot.race||bot.id%2===0||bot.restarts>bot.entryRepairs)
      return {lane:0,speed:Math.min(speed,38)};
    const row=ROWS.find(r=>r.side&&r.s>s-5&&r.s<b);
    if(!row)return {lane:Math.sign(home)*7.65,speed};
    const d=row.s-s,plan=movingGap(row,bot,x,d,Math.min(37,speed));
    plan.spring=d>10&&d<clamp(c.speed*.58,16,26);
    return plan;
  }
  for(const slope of SLOPES)if(s>slope.s-68&&s<slope.end+5)return slalom(bot,slope,x,speed);
  const row=ROWS.find(r=>r.s>s-5&&r.s<s+108&&!r.side&&r.kind!=='pin');
  if(!row)return {lane:home*.82,speed};
  const d=row.s-s;
  if(row.kind==='wall')return {lane:row.sign*(row.edge+6.2+home*.1),speed:Math.min(speed,32+(bot.pacing?.chase||0)*6)};
  if(row.kind==='island'){
    const lane=Math.abs(x)<4?0:(x<0?-11:11);
    return {lane,speed:Math.min(speed,36)};
  }
  if(row.kind==='funnel')return {lane:clamp(home*.45,-5,5),speed};
  const plan=movingGap(row,bot,x,d,Math.min(speed,row.s>=SPRINT[0]?45:35+(bot.pacing?.chase||0)*8));
  plan.spring=row.kind==='arm'&&d>10&&d<clamp(c.speed*.61,15,27);
  return plan;
}
function frame(bot,s){
  if(bot.park)return section(s);
  const x=roadX(s),h=-roadYaw(s);
  return {s,c:new V(x,sampleWorldHeight(x,-s).height,-s),u:new V(0,1,0),r:new V(Math.cos(h),0,Math.sin(h)),
    f:new V(Math.sin(h),0,-Math.cos(h)),bowl:0};
}
export function pilot(bot){
  const {car:c,park,s,race}=bot;
  const p=race?(bot.pacing=pacing(bot,race)):{speed:bot.pace,stunt:park&&special(s),chase:0,wait:0};
  if(race)bot.slotOffset=p.slotOffset;
  const bank=park&&banked.find(b=>s>b.s-40&&s<b.end+48);
  const bend=park&&s>5800&&s<6580;
  // Replan at 20 Hz. Keep the steering servo and tyre dynamics at 120 Hz.
  if(!bot.plan||c.arena.time>=bot.nextPlan||s<bot.plannedS-2){
    bot.plan=laneFor(bot,s,bend?Math.min(29,p.speed):p.speed);
    bot.plannedS=s;bot.nextPlan=c.arena.time+.05;
  }
  const {lane}=bot.plan,look=clamp(c.speed*.48,12,29);
  const target=frame(bot,s+look);
  const small=c.narrow||c.wheels===3;
  const offset=c.pos.clone().sub(target.c).dot(target.r);
  const reach=small?6.6:10;
  const aim=at(target,clamp(lane,offset-reach,offset+reach)).sub(c.pos);
  if(race)c.guideLane=clamp(bot.lane*.73,-8,8);
  const yaw=Math.atan2(aim.dot(c.right),Math.max(4,aim.dot(c.forward)));
  let turn=bank?0:clamp(yaw*(small?1.44:1.94)+c.omega.dot(c.up)*(small ? .18 : .055),-1,1);
  const speed=p.stunt?p.speed:bot.plan.speed;
  const sprint=park&&s>=9900&&s<10244;
  const delta=speed-c.speed,hard=p.stunt||sprint;
  // The launch strips supply the speed for the four linked gates.
  // A leader coasts between them, resuming normal braking after the last.
  const throttle=sprint&&p.lead>45?0:hard||delta>1?1:delta< -3?-1:0;
  const clear=!hard&&Math.abs(turn)<(small ? .26 : .42)&&c.grounded&&(!park||s>225);
  const boost=!!(clear&&p.wait<.12&&!(p.lead>45)&&delta>1.8-p.chase*1.6);
  const assist=clear&&p.chase>0&&speed>36&&delta>0?p.chase*Math.min(8,delta*2):0;
  let pitch;
  if(!c.grounded&&c.air>.075){
    turn=c.wings?clamp(c.right.y*1.6,-.3,.3):0;
    if(c.wings){
      // Land early enough to touch the second set of launch pads.
      const doubleJump=park&&s>7510&&s<7640;
      // A four-wing build can otherwise overfly the top of the finish gate.
      const flare=park&&s>10985&&c.wings>=4;
      const trim=doubleJump ? .56 : .13;
      pitch=flare&&(s<11076||c.pos.y-section(s).c.y>14) ? -.94 : clamp(-c.forward.y*.9-c.omega.dot(c.right)*.16-trim,-.82,.45);
    }
  }
  const spring=!!(bot.plan.spring&&c.springs&&c.grounded&&!c.cooldown&&c.speed>16);
  return {turn,throttle,boost,spring,pitch,recharge:1+.8*p.chase,draft:assist};
}

class Rival{
  constructor(race,id,model,name,pace){
    this.race=race;this.id=id;this.slotOffset=slots[id];this.model=model.name;this.name=name;this.pace=pace;this.park=race.park;
    this.lane=[-12.4,-7,-2.7,5.8,12][id];this.cp=race.checkpoint;
    this.car=new Vehicle(model.parts,race.arena,this.cp);
    this.entryRepairs=this.restarts=0;this.far=false;this.offset=new V();this.rotation=new Quaternion();
    this.spawn(race,true);
  }
  spawn(race,first=false){
    const c=this.car,i=this.id;
    if(!first){c.reset(this.cp);this.restarts++;}
    const [x,z]=this.park&&this.cp===0?GRID[i]:
      this.park?[restartLanes[i],i%2?5:-8]:[[-7,7,-8,0,8][i],i<2?1:-10];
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
    this.launched=race.arena.time;this.launchS=this.s;
    this.plan=null;this.best=this.s;this.stuck=this.delay=this.crawl=0;this.far=false;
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
    const road=frame(this,this.s);
    this.cruiseLane=clamp(this.pos.clone().sub(road.c).dot(road.r),-17,17);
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
    const p=this.pacing=pacing(this,race);this.slotOffset=p.slotOffset;
    this.speed=lerp(this.speed,p.speed,.022);
    this.s=Math.min(this.park?LENGTH:COAST_FINISH,this.s+STEP*this.speed);
    if(!this.plan||race.time>=this.nextPlan){
      this.plan=laneFor(this,this.s,p.speed);this.nextPlan=race.time+.08;
    }
    this.cruiseLane+=clamp(this.plan.lane-this.cruiseLane,-11*STEP,11*STEP);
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
    if(!this.far&&(dist>360**2||Math.abs(this.s-race.car.s)>360))this.sleep();
    else if(this.far&&dist<=310**2&&Math.abs(this.s-race.car.s)<=310)this.wake();
    if(this.far){this.cruise(race);return;}
    this.car.fragile=race.car.fragile;
    this.controls=pilot(this);
    drivers.push({car:this.car,input:this.controls,emit:(type,data)=>{
      if(type==='impact'||type==='break'||type==='invalid')race.onRivalEvent?.(this,type,data);
    }});
  }
  check(race){
    if(this.park){
      const g=gates[this.cp+1];
      if(g&&(this.far?this.s>=g.s:passed(g,this.car.pos))){this.cp++;this.entryRepairs=this.restarts;}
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
    if(this.car.speed<3.5)this.crawl+=STEP;else this.crawl=0;
    const missed=this.park&&this.s>CHECKS[this.cp+1]+10;
    if(this.stuck>=3.2||this.crawl>3||missed||this.car.pos.y<(this.park?section(this.s).c.y-27:SEA+.35)){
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
