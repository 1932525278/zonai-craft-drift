import {Vector3 as V,Quaternion,Matrix4,MathUtils} from '../vendor/three.module.min.js';
import * as trials from './trials.js';
import * as highland from './highland.js';
import {climb} from './climber.js';
import {PRESETS} from './presets.js';
import {PARTS} from './parts.js';
import {acquire} from './weapons.js';
import {Vehicle,STEP,GRAVITY} from './physics.js';
import {randomCar,generator,TYPES} from './randomizer.js';
import {section,at,widthAt,headingAt,LOOPS,WALLS,BEAMS,JUMPS,SLOPES,ROWS,HAMMER_R,angle,lateral,opening,SPRINT,CHECKS,gates,passed,LENGTH,TOTAL} from './track.js';
import {roadX,roadYaw,sampleWorldHeight,SEA} from './coast.js';

const {clamp,lerp}=MathUtils;
export const AI_DIFFICULTIES={
  easy:  {name:'休闲',speed:.88,chase:.82,range:72, reserve:.35,burst:[.90,1.35],cooldown:[1.50,2.20]},
  normal:{name:'标准',speed:1,  chase:1,  range:88, reserve:.26,burst:[1.25,1.85],cooldown:[.85,1.45]},
  hard:  {name:'狂暴',speed:1.12,chase:1.2,range:108,reserve:.16,burst:[1.70,2.50],cooldown:[.35,.75]}
};
const difficulty=race=>Object.hasOwn(AI_DIFFICULTIES,race?.difficulty)?
  AI_DIFFICULTIES[race.difficulty]:AI_DIFFICULTIES.normal;
const names=['涡轮铁憨憨','云朵大盗','阿布快跑','弹簧队长','风中土豆','彩虹小满','追风团子','暴走小葵','山顶老王','闪电芒果'];
export const GRID=[[-7,0],[-11.65,-8],[-5.75,-8],[7,0],[5.65,-8]];
export const COAST_FINISH=1000;
const banked=[...WALLS,...LOOPS];
const mix=(s,a,b)=>clamp((s-a)/(b-a),0,1);
// Leave a full car width on either side of a player who is still
// standing at the checkpoint when the staggered back row starts.
const restartLanes=[-7.5,-6.9,0,6.9,7.5];
const slots=[28,8,-12,-35,-65];
const special=s=>banked.find(b=>s>b.s-90&&s<b.end+14)||
  JUMPS.find(([a,b])=>s>a-84&&s<b+16);
// Derive a vehicle's genuine cruise capability from its actual mass, wheel
// top speed and total propulsion, so light racers feel distinctly quicker
// than heavy monster trucks or armoured towers.
export function carProfile(car){
  if(!car)return {lightness:.5,maxCruise:38,chaseCap:22,draftScale:1};
  const lightness=clamp((86-car.mass)/48,0,1);
  const wheelPeak=car.tires.reduce((sum,n)=>sum+n.wheelSpec.peak,0);
  const pwr=clamp((car.thrust+wheelPeak)/(car.mass*GRAVITY),.45,1.85);
  const maxCruise=clamp(car.wheelSpeed*(.84+.18*lightness)+(pwr-1)*4.5,25,45);
  const chaseCap=lerp(15,27,lightness);
  const draftScale=clamp(48/car.mass,.36,1.05)*lerp(.6,1.05,lightness);
  return {lightness,maxCruise,chaseCap,draftScale};
}
export function pacing(bot,race){
  const {s,park,pace,id}=bot,player=race.car,lead=s-player.s;
  const level=difficulty(race);
  const prof=bot.profile??carProfile(bot.car);
  // Cross-fade a pair of roles periodically, biased by real vehicle class so
  // nimble lightweight builds naturally battle ahead of heavy juggernauts.
  const cycle=race.time/32,shift=Math.floor(cycle),a=(id+shift)%5;
  const classBias=bot.car?(prof.lightness-.5)*36:0;
  const slotOffset=lerp(slots[a],slots[(a+1)%5],MathUtils.smoothstep(cycle%1,.58,1))
    +5*Math.sin(race.time*.36+id*2)+classBias;
  const excess=lead-slotOffset;
  const fade=park ? .35+.65*clamp((LENGTH-Math.max(player.s,s))/420,0,1):1;
  const chase=(park?Math.max(mix(-lead,18,72),mix(-excess,0,68)*.88)
    :Math.max(mix(-lead,30,135),mix(-excess,0,105)*.85))*fade*level.chase;
  const wait=park?Math.max(mix(lead,28,90),mix(excess,10,92)*.84)
    :Math.max(mix(lead,40,123),mix(excess,12,132)*.82);
  const base=park?pace:(bot.car?clamp(pace*.82,21,37):29);
  const stunt=park&&special(s);
  const waitFloor=bot.car?Math.min(21,base*.74):21;
  let speed=base+chase*prof.chaseCap-wait*Math.max(0,base-waitFloor);
  if(lead>120)speed=lerp(speed,15,mix(lead,120,260));
  if(lead>260)speed=lerp(15,9,mix(lead,260,500));
  if(bot.far&&lead<-220){
    const pursuit=Math.min(88,Math.max(park?64:52,player.speed+24+id*2));
    speed=lerp(speed,Math.max(base,34)+(pursuit-Math.max(base,34))*fade,mix(-lead,220,280));
  }
  speed*=level.speed;
  // Even a casual driver needs the minimum launch speed to cross a gap.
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
    lane=clamp(bot.lane*.08,-.72,.72);
    let arrival=eta;
    if(sprint&&bot.s<9900)arrival=approachTime(9900-bot.s,v,speed)+(row.s-9900)/74;
    for(;delay<2;delay+=.05){
      const time=now+arrival+delay;
      const margin=sprint ? .17 : .21;
      if(Math.min(opening(h,time-margin),opening(h,time+margin))*Math.abs(h.travel)>half+.28+Math.abs(lane))break;
    }
    if(sprint)d=Math.min(d,9900-bot.s);
  }else if(row.kind==='slider'){
    let predicted=lateral(h,now+eta);
    while(delay<1.5&&Math.abs(predicted)<half+.4)predicted=lateral(h,now+eta+(delay+=.05));
    const dir=predicted>0?-1:1;
    lane=dir*clamp(9.4-Math.abs(predicted)*.33,7.3,8.9);
    if(d<30&&Math.abs(x)>5&&Math.abs(x-predicted)>h.half+half)lane=dir*Math.max(7,Math.abs(x));
  }else if(row.kind==='arm'){
    const triple=row.parts.length===3;
    const bend=headingAt(row.s+26)-headingAt(row.s-12);
    lane=triple?(bend<0?-4.25:4.25):0;
    if(c.springs&&!row.side&&!triple&&bot.race)lane=clamp(bot.lane,-3.2,3.2);
    if(!c.springs||c.cooldown>eta){
      // The bar is closest to edge-on at PI/2, repeating every half turn.
      for(;delay<1.8;delay+=.04){
        const open=row.parts.every(p=>{
          const a=now+eta+delay;
          const when=a;
          return Math.abs(p.x-lane)>p.half*Math.max(...[-.18,0,.18].map(dt=>
            Math.abs(Math.cos(angle(p,when+dt)))))+half+.52;
        });
        if(open)break;
      }
    }
  }else{
    let best=-Infinity;
    let centers;
    for(;delay<1.4;delay+=.05){
      centers=row.parts.map(p=>lateral(p,now+eta+delay));
      if(Math.max(centers[1]-centers[0],centers[2]-centers[1])>2*(HAMMER_R+half+.42))break;
    }
    for(let l=-8;l<=8;l+=.25){
      const space=Math.min(...centers.map(center=>Math.abs(l-center)))-HAMMER_R-half;
      const score=Math.min(space,3)-.095*Math.abs(x-l)-.022*Math.abs(bot.lane-l)
        -Math.max(0,Math.abs(x-l)-eta*12)*.7;
      if(score>best){lane=l;best=score;}
    }
  }
  if((row.kind==='hammer'||row.kind==='slider')&&d<32&&bot.gap?.s===row.s){
    lane=bot.gap.lane;delay=0;
  }else if(d>=32||bot.gap?.s!==row.s)bot.gap={s:row.s,lane};
  if(delay>0&&d>(row.kind==='arm'?18:3)){
    const approach=approachTime(d,v,speed);
    speed=Math.min(speed,Math.max(row.kind==='shear'?9:17,(d-2)/(approach+delay)));
  }
  return {lane,speed};
}

function slalom(bot,slope,x,speed){
  const {car:c,s}=bot,risks=[],road=section(s),d=s-slope.s;
  // Enter outside the centre pin, cut inside the next pair, then switch
  // shoulders. Choose a reachable line even when several balls converge.
  const dir=(bot.lane<0?-1:1)*((bot.restarts||0)%2?-1:1);
  const line=5.2*mix(d,-40,0)-5.3*mix(d,56,78)+dir*4.9*mix(d,181,209)*(1-mix(d,228,254));
  // Predict downhill encounters in the track frame, including rebounds.
  for(const b of c.arena.balls){
    if(b.slope!==slope||!b.active||b.station<s-3||b.station>s+150)continue;
    const v=b.rb.linvel(),ahead=section(b.station),p=b.center.clone().sub(ahead.c);
    const eta=(b.station-s)/Math.max(4,Math.max(23,c.speed)-ahead.f.dot(v));
    if(eta<0||eta>2.2)continue;
    risks.push([p.dot(ahead.r)+eta*ahead.r.dot(v),eta,3.9]);
  }
  for(const r of ROWS)if(r.kind==='pin'&&r.s>s-5&&r.s<s+58)
    risks.push([r.parts[0].x,(r.s-s)/Math.max(23,c.speed),5.15]);
  let best=Infinity,lane=x;
  for(let l=-8;l<=8;l++){
    let cost=Math.abs(l-x)*.13+Math.abs(l-line)*1.4;
    for(const [pos,t,w] of risks){
      const hit=x+clamp(l-x,-Math.max(.2,t)*12,Math.max(.2,t)*12);
      cost+=Math.max(0,w-Math.abs(hit-pos))**2/(.4+t)*(w>5?6:.18);
    }
    if(cost<best){best=cost;lane=l;}
  }
  return {lane:clamp(lane,x-5,x+5),speed:Math.min(speed,42),spring:best>17&&Math.abs(road.r.dot(c.forward))<.045&&Math.abs(x)<4};
}

// Peak curvature ahead sets a lateral acceleration budget. Include the
// available braking distance, so a slower sector need not cap the whole lap.
export function cornerPlan(s,nominal,small=false,mass=50){
  let speed=nominal;
  const heavyPenalty=clamp((mass-58)/45,0,1)*2.4;
  const latBudget=small?12:15.5-heavyPenalty;
  for(const d of [0,14,30,50,76,104]){
    const k=Math.abs(headingAt(s+d+13)-headingAt(s+d))/13;
    if(k<.0005)continue;
    const safe=Math.sqrt(latBudget/k+Math.max(0,d-8)*29);
    speed=Math.min(speed,safe);
  }
  const cut=clamp((headingAt(s+36)-headingAt(s+5))*5,-2.6,2.6);
  return {speed,cut};
}
export function laneFor(bot,s,speed=bot.pace){
  if(!bot.park)return {lane:[-5,3,0,-3,5][bot.id],speed};
  const chase=bot.pacing?.chase||0;
  const corner=cornerPlan(s,speed,bot.car.narrow||bot.car.wheels===3,bot.car.mass);
  corner.speed=Math.min(speed,corner.speed*(1+.095*chase));
  const plan=chooseLane(bot,s,corner.speed,corner.cut);
  const margin=Math.max(2.8,(bot.half??=widthOf(bot.car))+.35);
  const limit=Math.min(widthAt(s),widthAt(s+18))/2-margin;
  // On an open bend, pass a slower car on the side with more tarmac.
  // In a timed gap, queue behind it rather than steering around the gate.
  if(bot.race&&!bot.far&&s>145&&!banked.some(b=>s>b.s-160&&s<b.end+45)&&!special(s)&&s<9880){
    const road=section(s),x=bot.car.pos.clone().sub(road.c).dot(road.r);
    const busy=ROWS.some(r=>r.s>=s-6&&r.s<s+65)||BEAMS.some(([a,b])=>s>a-85&&s<b+8)||s>1790&&s<2110;
    const pressure=difficulty(bot.race).chase;
    for(const other of [bot.race.player,...bot.race.bots]){
      if(other===bot||other.far||other.delay||other.time!=null)continue;
      const ahead=other.car||bot.race.car,d=ahead.s-s;
      if(d<3||d>24*pressure||bot.car.speed<ahead.speed+1.5/pressure)continue;
      const frame=section(ahead.s),y=ahead.pos.clone().sub(frame.c).dot(frame.r);
      const room=bot.half+widthOf(ahead)+.45;
      if(Math.abs(x-y)>room||Math.abs(plan.lane-y)>room)continue;
      if(!busy){
        const dir=Math.abs(y)>limit-room?-Math.sign(y):x>y?1:-1;
        plan.lane=y+dir*room;
      }else if(d<14)plan.speed=Math.min(plan.speed,Math.max(13,ahead.speed+d*.5));
    }
  }
  plan.lane=clamp(plan.lane,-limit,limit);
  return plan;
}

function chooseLane(bot,s,speed,cut){
  const home=bot.lane;
  const c=bot.car,road=section(s);
  const x=bot.far?bot.cruiseLane:c.pos.clone().sub(road.c).dot(road.r);
  if(bot.race&&bot.cp>0&&s<CHECKS[bot.cp]+12&&s>=CHECKS[bot.cp]-10&&
    c.arena.time-bot.launched<3&&s<=bot.launchS+20)return {lane:restartLanes[bot.id],speed};
  if(s>10720)return {lane:bot.race?home*.78:0,speed};
  if(s<147)return {lane:bot.race?clamp(GRID[bot.id][0],-8.5,7.2):home,speed};
  if(s>1790&&s<2110){
    if(s<1869)return {lane:clamp(home*.34,-2.3,2.3),speed:Math.min(speed,30)};
    return {lane:(home<0||!home&&bot.restarts%2)?-5.5:5.5,speed:Math.min(speed,30)};
  }
  for(const [a,b] of BEAMS)if(s>a-86&&s<b+9){
    if(c.narrow||c.wheels>=4&&c.tires.every(t=>Math.abs(t.lateral)<=1)&&(!bot.race||bot.id%2===0||bot.restarts>bot.entryRepairs))
      return {lane:0,speed:Math.min(speed,38)};
    const row=ROWS.find(r=>r.side&&r.s>s-5&&r.s<b);
    const side=home<0?-1:1,lane=side*8.55;
    if(!row)return {lane,speed};
    const d=row.s-s,h=row.parts[side<0?0:1];
    let target=Math.min(34,speed);
    if(!c.springs&&d>8){
      const eta=approachTime(d,c.speed,target);
      let delay=0;
      while(delay<2.5&&angle(h,c.arena.time+eta+delay)<1.43)delay+=.05;
      target=Math.min(target,Math.max(12,d/(eta+delay)));
    }
    return {lane,speed:target,spring:d>10&&d<clamp(c.speed*.58,16,26)};
  }
  for(const slope of SLOPES)if(s>slope.s-68&&s<slope.end+5)return slalom(bot,slope,x,speed);
  const row=ROWS.find(r=>r.s>s-5&&r.s<s+96&&!r.side&&r.kind!=='pin');
  if(!row)return {lane:home*.69+cut,speed};
  const d=row.s-s;
  const recover=bot.pacing?.chase||0;
  if(row.kind==='wall')return {lane:row.sign*(row.edge+4.85)+home*.12,speed:Math.min(speed,32+recover*8)};
  if(row.kind==='island'){
    const lane=Math.abs(x)<3.3&&row.s<900?0:(x<0?-7.25:7.25);
    return {lane,speed:Math.min(speed,32+recover*7)};
  }
  if(row.kind==='funnel')return {lane:clamp(home*.45,-4,4),speed};
  const plan=movingGap(row,bot,x,d,Math.min(speed,row.s>=SPRINT[0]?45:33+recover*11));
  if(row.kind==='slider'&&d>40)plan.lane=lerp(cut,plan.lane,mix(d,95,40));
  if(row.kind==='arm'&&c.springs&&Math.abs(headingAt(row.s+26)-headingAt(row.s-12))>.21)
    plan.speed=Math.min(plan.speed,27);
  plan.spring=row.kind==='arm'&&d>10&&d<clamp(c.speed*.61,15,24)&&Math.abs(road.r.dot(c.forward))<.14;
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
  const level=difficulty(race);
  const p=race?(bot.pacing=pacing(bot,race)):{speed:bot.pace,stunt:park&&special(s),chase:0,wait:0};
  if(race)bot.slotOffset=p.slotOffset;
  const bank=park&&banked.find(b=>s>b.s-40&&s<b.end+48);
  // Replan at 20 Hz. Keep the steering servo and tyre dynamics at 120 Hz.
  if(!bot.plan||c.arena.time>=bot.nextPlan||s<bot.plannedS-2){
    bot.plan=laneFor(bot,s,p.speed);
    bot.plannedS=s;bot.nextPlan=c.arena.time+.05;
  }
  const {lane}=bot.plan,look=park?clamp(c.speed*.45,10,29):clamp(c.speed*.48,12,29);
  const target=frame(bot,s+look);
  const small=c.narrow||c.wheels===3;
  const offset=c.pos.clone().sub(target.c).dot(target.r);
  const reach=park?(small?5.2:7):(small?6.6:10);
  const aim=at(target,clamp(lane,offset-reach,offset+reach)).sub(c.pos);
  if(race)c.guideLane=clamp(bot.lane*.91,-6.6,6.6);
  const yaw=Math.atan2(aim.dot(c.right),Math.max(4,aim.dot(c.forward)));
  let turn=bank?0:clamp(yaw*(small?1.44:1.94)+c.omega.dot(c.up)*(small ? .18 : .055),-1,1);
  let speed=p.stunt?p.speed:bot.plan.speed;
  // Time the first boost strip as well as the four gates. A closed leaf
  // cannot be avoided by braking after the 72 m/s launch.
  if(park&&s>9867&&s<9900){
    const gap=9900-s,eta=c.arena.time+gap/Math.max(5,c.speed)+.94;
    const h=ROWS.find(r=>r.s===SPRINT[0]).parts[0];
    if(Math.min(opening(h,eta-.08),opening(h,eta+.08))<.69){
      speed=Math.min(speed,Math.sqrt(39*Math.max(0,gap-2)));
    }
  }
  const sprint=park&&s>=9900&&s<10244;
  const delta=speed-c.speed,hard=p.stunt||sprint;
  // Save enough for wheel drive to the next full charge and one jump.
  // At a low reserve, coast on clear straights without braking for fuel
  // on the run-up to a gap, wall or loop.
  const next=park?CHECKS[c.cp+1]:race?.coastGates.find(g=>g>s)??COAST_FINISH;
  const eta=Math.max(0,(next??s)-s)/clamp(c.speed,20,36);
  const reserve=Math.min(c.maxEnergy*.48,Math.max(c.maxEnergy*.2,c.springCost+c.cruiseW*(eta+1)));
  const coast=!hard&&!c.infinite&&c.energy<.18&&(c.speed>14||c.energy<.09)&&delta>=-3;
  // Hard braking just off a launch strip saturates the lone rear contact
  // on trikes. Let it retain lateral grip until the initial surge settles.
  const preserveGrip=c.wheels===3&&c.padTime>0&&delta<0&&!hard;
  const throttle=coast||preserveGrip||sprint&&p.lead>45?0:hard||delta>1?1:delta< -3?-1:0;
  const clear=!hard&&Math.abs(turn)<(small ? .26 : .42)&&c.grounded&&(!park||s>225);
  const prof=bot.profile??carProfile(c);
  const boost=!!(clear&&!coast&&(c.infinite||c.charge>reserve/level.chase)&&p.wait<.12&&
    !(p.lead>45)&&delta>1.8/level.chase-p.chase*1.6);
  const topDraftSpeed=c.wheelSpeed+(c.thrust>600?11:5);
  const assist=clear&&p.chase>0&&speed>Math.min(36,topDraftSpeed-2)&&c.speed<topDraftSpeed&&delta>0?
    p.chase*Math.min(8,delta*2)*prof.draftScale:0;
  let pitch;
  if(!c.grounded&&c.air>.075){
    turn=c.wings?clamp(c.right.y*1.6,-.3,.3):0;
    if(c.wings){
      // Land early enough to touch the second set of launch pads.
      const doubleJump=park&&s>7510&&s<7640;
      // Even two wings can overfly the top of the finish gate at pad speed.
      const flare=park&&s>10985;
      const trim=doubleJump||park&&s<10800 ? .77 : park ? .21 : .13;
      pitch=flare&&(s<11076||c.pos.y-section(s).c.y>14) ? -.94 : clamp(-c.forward.y*.9-c.omega.dot(c.right)*.16-trim,-.82,.45);
    }
  }
  const spring=!!(bot.plan.spring&&c.springs&&c.canAffordSpring&&c.grounded&&!c.cooldown&&c.speed>16);
  // A brief rear-tyre release as the front axle turns in. Keep both
  // tyres planted on narrow builds and end the slide before countersteer.
  const drift=!!(race&&park&&!small&&s>5800&&s<6568&&c.grounded&&c.speed>23&&
    Math.abs(turn)>.27&&Math.abs(c.omega.dot(c.up))<.24&&Math.abs(headingAt(s+28)-headingAt(s))>.36);
  // Keep the V6 pacing diagnostic. Vehicle.supply ignores this legacy hint:
  // every driver has the same idle delay and per-pack recovery rate.
  return {turn,throttle,boost,drift,spring,pitch,recharge:1+.8*p.chase,draft:assist};
}

// A separate deterministic stream keeps tactical decisions out of the
// checkpoint reward, chassis and racing-line random sequences.
export function tacticalFire(bot,race){
  const c=bot.car,t=race.time,level=difficulty(race);
  if(!c.weapons||!c.heads.length||c.driverDead||bot.far||bot.delay||bot.time!=null||!c.rb.isEnabled())return false;
  const random=bot.combatRandom??=generator(race.seed^(0x71b4+bot.id*997));
  if(bot.burstEnd&&t>=bot.burstEnd-1e-8){
    bot.nextBurst=bot.burstEnd+lerp(...level.cooldown,random());bot.burstEnd=0;
  }
  if(t<(bot.nextBurst??0))return false;
  // Wait for a stable gun platform on rough ground. Airborne boats and
  // gliders can still make diving attacks.
  const unsteady=!c.lift&&!c.wings&&
    (c.terrainHint==='rock'||(c.contacts<c.wheels&&c.air<.08)||c.debris.some(d=>d.n.wheel));
  if(!c.powered||c.energy<=level.reserve){
    if(bot.burstEnd){bot.nextBurst=t+lerp(...level.cooldown,random());bot.burstEnd=0;}
    return false;
  }
  const targets=race.bots.filter(b=>b!==bot&&!b.far&&!b.delay&&b.time==null).map(b=>b.car);
  if(!race.rescue)targets.push(race.car);
  // A heavy off-road rig can consume most of a pack climbing one stage.
  // Budget for the remaining uphill drive before committing a whole shell.
  const leg=race.highland?(highland.CHECKS[c.cp+1]-c.s)/Math.max(14,c.speed):0;
  const shellReserve=race.highland?Math.max(level.reserve*c.maxEnergy,leg*c.cruiseW):0;
  // Test the live cone of each sensor against the range of its own guns.
  // A distant contact on a short-range rear guard cannot trigger the bow guns.
  const locks=bot.locks??=new Map();
  locks.clear();
  for(const h of c.heads){
    const guns=c.guns.filter(n=>n.controllers.includes(h)&&(!unsteady||n.p.type!=='cannon'));
    if(!guns.length)continue;
    const range=Math.min(level.range,Math.max(...guns.map(n=>PARTS[n.p.type].range)));
    const lock=acquire(c,h,targets,range,true);
    if(!lock||lock.distance<=5)continue;
    const closeGun=guns.some(n=>n.p.type==='flame'&&lock.distance<PARTS.flame.range);
    for(const n of guns){
      const s=PARTS[n.p.type];
      // Use the flamethrower in its effective range. Leave room for the
      // nose to clear the blast front when only a launcher is available.
      if(lock.distance>s.range)continue;
      if(s.blast&&(closeGun||lock.distance<s.radius+1+c.speed*.2||
         !c.infinite&&c.charge-s.cost<shellReserve))continue;
      locks.set(h,lock);locks.set(n,lock);
    }
  }
  if(!locks.size)return false;
  if(!bot.burstEnd)bot.burstEnd=t+Math.ceil(lerp(...level.burst,random())/STEP)*STEP;
  return true;
}
// Submit exactly the contacts that passed the tactical checks this tick.
const fireOrder=(bot,race)=>tacticalFire(bot,race)&&bot.locks;
function rivalEvent(race,bot,type,data){
  if(type==='destroy')bot.score=(bot.score||0)+100;
  if(type==='item'||type==='smash'||type==='cell'){
    bot.score=(bot.score||0)+(type==='smash'?150:data==='coins'?500:0);
    bot.pickup={kind:type==='cell'?'arc':data==='coins'?'ring':'sparks',time:race.time};
  }
  if(['impact','break','invalid','item','smash','cell','depleted','cannon','missile','muzzle','explosion','destroy','frozen','shield_hit','lock','driver_ko'].includes(type))
    race.onRivalEvent?.(bot,type,data);
}
// Measure a lack of forward progress separately from a crawl. Combat stops
// both clocks but never delays a real fall or a missed checkpoint.
function stalled(bot,timeout,progress=1,crawlTimeout=Infinity){
  const c=bot.car;
  const dt=c.frostTime>0||c.arena.time-c.lastCombatHit<2.5?0:STEP;
  if(bot.s>bot.best+progress){bot.best=bot.s;bot.stuck=0;}
  else bot.stuck+=dt;
  bot.crawl=c.speed<3.5?(bot.crawl??0)+dt:0;
  return bot.stuck>=timeout-1e-8||bot.crawl>=crawlTimeout-1e-8;
}
class Rival{
  constructor(race,id,model,name,jitter){
    this.race=race;this.id=id;this.slotOffset=slots[id];this.model=model.name;this.name=name;this.park=race.park;
    this.lane=[-7.1,-3.7,-1.2,3.6,7.1][id];this.cp=race.checkpoint;
    this.car=new Vehicle(model.parts,race.arena,this.cp);
    this.profile=carProfile(this.car);
    this.pace=clamp(this.profile.maxCruise+jitter,24,45);
    this.entryRepairs=this.restarts=0;this.far=false;this.offset=new V();this.rotation=new Quaternion();
    this.spawn(race,true);
  }
  spawn(race,first=false){
    const c=this.car,i=this.id;
    if(!first){c.reset(this.cp);this.restarts++;}
    const [x,z]=this.park&&this.cp===0?GRID[i]:
      this.park?[restartLanes[i],i===0||i===4?-7:8]:[[-7,7,-8,0,8][i],i<2?1:-10];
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
    this.nextBurst=race.time+2.4+this.id*.22;this.burstEnd=0;
    this.plan=this.gap=null;this.best=this.s;this.stuck=this.delay=this.crawl=0;this.far=false;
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
    const limit=this.park?widthAt(this.s)/2-2.8:17;
    this.queued=false;
    this.cruiseLane=clamp(this.pos.clone().sub(road.c).dot(road.r),-limit,limit);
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
    this.best=this.s;this.stuck=this.crawl=0;this.far=false;this.plan=this.gap=null;this.pos=c.origin;this.q=c.q;
  }
  cruise(race){
    const p=this.pacing=pacing(this,race);this.slotOffset=p.slotOffset;
    // Sleeping cars still brake for bends. Gaps are timed only by physical
    // drivers; a far pursuer keeps the V5 recovery pace on clear stretches.
    const target=p.stunt||!this.park?p.speed:cornerPlan(this.s,p.speed).speed;
    // If the player is repairing, wait before the next launch rather
    // than chaining special-stage minimum speeds into a kilometre lead.
    // Stagger waiting positions by at least a car length. A long pause
    // must not leave several sleeping bodies at the same wake-up pose.
    const hold=this.park&&p.lead>425+this.id*9&&!p.stunt;
    this.speed=lerp(this.speed,hold?0:target,.022);
    // Far leaders queue like a line of cars. Allow a car-length headway
    // even when several rivals are coasting to a stop or leaving a jump.
    // This limits only cruise speed, never moves an active rigid body.
    if(hold&&this.speed<1)this.queued=true;
    if(this.queued&&!hold)for(const other of race.bots){
      if(other===this||other.time!=null||other.delay)continue;
      const gap=other.s-this.s;
      if(gap<0||gap===0&&other.id<this.id||gap>48)continue;
      const ahead=other.far?other.speed:Math.max(0,other.car.vel.dot(other.car.forward));
      const follow=Math.max(0,ahead+(gap-12)*1.35);
      this.speed=Math.min(this.speed,follow);
    }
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
    this.controls.fire=fireOrder(this,race);
    // Give repairs room on both sides. Before a bank, clear adjacent
    // lanes may accelerate immediately to reach the required entry speed.
    const ahead=race.car.s-this.s;
    if(this.park&&ahead>1&&ahead<10&&race.car.speed<8&&this.car.speed>race.car.speed&&
       this.car.pos.distanceToSquared(race.car.pos)<90&&
       (!banked.some(b=>this.s>b.s-175&&this.s<b.end)||
        Math.abs(this.car.pos.clone().sub(race.car.pos).dot(this.car.right))<3.1)){
      this.controls.throttle=-1;this.controls.boost=false;
    }
    drivers.push({car:this.car,input:this.controls,emit:(type,data)=>{
      rivalEvent(race,this,type,data);
    }});
  }
  check(race){
    const previous=this.cp;
    if(this.park){
      const g=gates[this.cp+1];
      if(g&&(this.far?this.s>=g.s:passed(g,this.car.pos))){this.cp++;this.entryRepairs=this.restarts;}
      if(!this.far)this.car.baseHeight=gates[this.cp].c.y;
    }else{
      for(const gate of race.coastGates)if(gate>this.cp&&this.s>=gate)this.cp=gate;
    }
    if(this.cp!==previous){this.car.cp=this.cp;this.car.recharge(1);}
    if(this.park?this.cp===TOTAL:this.s>=COAST_FINISH){
      this.time=race.time;
      this.car.rb.setEnabled(false);
    }
  }
  after(race){
    if(this.time!=null||this.far||this.delay)return;
    this.s=this.car.s;this.check(race);
    if(this.time!=null)return;
    const missed=this.park&&this.s>CHECKS[this.cp+1]+10;
    if(stalled(this,9,1.5,7.5)||missed||this.car.pos.y<(this.park?section(this.s).c.y-27:SEA+.35)){
      this.delay=Math.round(.25/STEP);this.car.rb.setEnabled(false);
    }
  }
  dispose(){this.car.dispose();}
}
const identity=new Quaternion();
class Climber {
  constructor(race,id,name,rnd){
    this.id=id;this.name=name;this.cp=race.checkpoint;
    this.model=['金羽攀登手','疾风骑士'][id];
    const plan=PRESETS[5].parts;
    this.car=new Vehicle(plan,race.arena,this.cp);
    this.pace=.91+rnd()*.07;this.restarts=0;this.spawn(true);
  }
  spawn(first=false){
    const c=this.car;
    if(!first){this.restarts++;c.reset(this.cp);}
    // Two separate starting bays, offset from the player's reset position.
    c.rb.setTranslation(c.origin.clone().addScaledVector(c.right,this.id?2.2:-2.2)
      .addScaledVector(c.forward,-5),true);
    c.read();this.q=c.q;this.pos=c.origin;this.best=this.s=c.s-=5;
    // Space all three riders evenly as they merge onto the single beam.
    this.wait=first?(this.id+1)*1.5:0;this.delay=this.stuck=0;
    this.nextBurst=this.burstEnd=0;
  }
  before(race,drivers){
    if(this.time!=null)return;
    if(this.delay){if(!--this.delay)this.spawn();return;}
    const c=this.car;c.fragile=race.car.fragile;
    this.wait-=STEP;
    const level=difficulty(race);
    this.controls=this.wait>0?{}:climb(c,this.pace*level.speed);
    // On a narrow beam the rider needs both tyres planted before shooting.
    if(this.wait<=0&&c.contacts===2&&!this.controls.spring)this.controls.fire=fireOrder(this,race);
    if(this.wait<=0&&c.s>=1355&&c.s<1435&&c.speed<27*level.speed&&c.energy>.35/level.chase)this.controls.boost=true;
    drivers.push({car:c,input:this.controls,emit:(t,d)=>rivalEvent(race,this,t,d)});
  }
  after(race){
    if(this.time!=null||this.delay||this.wait>0)return;
    const c=this.car;this.s=c.s;
    if(trials.passed(this.cp,c)){
      c.cp=++this.cp;c.recharge(1);
      if(this.cp===trials.TOTAL){this.time=race.time;c.rb.setEnabled(false);return;}
    }
    if(stalled(this,8.5)||trials.fallen(this.cp,c)){
      this.delay=Math.round(.25/STEP);c.rb.setEnabled(false);
    }
  }
  dispose(){this.car.dispose();}
}
// Look ahead along the contour. Use ordinary steering, gas and brakes
// throughout the valley, even for cars outside the render distance.
export function trailInput(car,lane=0,pace=1,race){
  const level=difficulty(race);
  pace*=level.speed;
  const s=car.s,row=highland.section(s),v=car.vel.dot(row.f);
  const side=car.pos.clone().sub(row.c).dot(row.r)-lane;
  const yaw=Math.atan2(car.forward.dot(row.r),car.forward.dot(row.f));
  const look=clamp(v*.57,5,14),bend=(highland.section(s+look).heading-row.heading)/look;
  const turn=clamp((4+.022*v*v)*bend-2.7*(yaw+Math.atan(side/look))+.22*car.omega.dot(row.u),-1,1);
  let speed=25*pace;
  if(s>1210&&s<1410)speed=15*pace;
  else if(s>240&&s<465||s>1920&&s<2150)speed=19*pace;
  else if(s>985&&s<1070||s>765&&s<925||s>1690&&s<1825)speed=21*pace;
  speed=Math.min(speed,Math.sqrt(6.3/Math.max(.001,Math.abs(bend))));
  // Accelerate out of a pursuer's firing lane on clear straights. Keep
  // enough energy to climb the next section.
  const escape=race&&car.arena.time-car.lastCombatHit<2.5&&car.energy>.55&&
    car.grounded&&!car.terrainHint&&Math.abs(turn)<.2&&speed>22;
  if(escape)speed+=6*level.chase;
  const coast=race&&car.energy<.18&&v>14;
  return {throttle:v<speed&&!coast?1:v>speed+1.5?-1:0,turn,boost:!!escape&&v<speed-1};
}
class TrailDriver{
  constructor(race,id,name,armed){
    this.id=id;this.name=name;this.cp=race.checkpoint;
    const plan=PRESETS[id?0:2];
    // Unarmed escorts carry a front impact guard in the weapon sockets.
    const parts=armed?plan.parts:plan.parts.map(p=>PARTS[p.type].fcs?{...p,type:'frame'}:
      PARTS[p.type].weapon?{...p,type:'bumper'}:p);
    this.car=new Vehicle(parts,race.arena,this.cp,race.car.tune);
    this.model=plan.name;this.lane=id?3.5:-5.3;this.restarts=0;
    this.spawn(true);
  }
  spawn(first=false){
    const c=this.car;
    if(!first){c.reset(this.cp);this.restarts++;}
    const start=highland.CHECKS[this.cp];
    const s=start-6-this.id*5,lane=this.id?6:-6.5;
    const clearance=c.origin.y-highland.heightAt(start);
    c.rb.setTranslation(highland.point(s,lane,clearance),true);
    c.read();this.pos=c.origin;this.q=c.q;this.s=this.best=c.s=s;
    this.delay=this.stuck=0;
    // Give the staggered grid the same launch clearance as the road racers.
    this.nextBurst=c.arena.time+2.4+this.id*.22;this.burstEnd=0;
  }
  before(race,drivers){
    if(this.time!=null)return;
    if(this.delay){if(!--this.delay)this.spawn();return;}
    const c=this.car;
    c.fragile=race.car.fragile;
    let lane=lerp(this.id?6:-6.5,this.lane,MathUtils.smoothstep(c.s,10,62));
    // The rock steps flank the centre line. With an exposed hub, merge
    // towards the smoother middle before the ascent and fan out at the top.
    if(c.debris.some(d=>d.n.wheel))
      lane*=1-MathUtils.smoothstep(c.s,1170,1230)*(1-MathUtils.smoothstep(c.s,1405,1465));
    // Light all-terrain cruiser carries higher flat speed; heavy monster truck
    // runs slower on smooth flats yet claws steadily through mud and rocks.
    this.controls=trailInput(c,lane,this.id?1.08:.93,race);
    this.controls.fire=fireOrder(this,race);
    drivers.push({car:c,input:this.controls,emit:(t,d)=>rivalEvent(race,this,t,d)});
  }
  after(race){
    if(this.time!=null||this.delay)return;
    const c=this.car;this.s=c.s;
    if(highland.passed(this.cp,c)){
      c.cp=++this.cp;c.recharge(1);
      if(this.cp===highland.TOTAL){this.time=race.time;c.rb.setEnabled(false);return;}
    }
    if(stalled(this,10)||highland.fallen(this.cp,c)){
      this.delay=Math.round(.35/STEP);c.rb.setEnabled(false);
    }
  }
  dispose(){this.car.dispose();}
}
export function fleet(race,seed){
  const rnd=generator(seed),pick=list=>list.splice(Math.floor(rnd()*list.length),1)[0];
  const types=TYPES.map((_,i)=>i),pool=[...names];
  const escort=generator(seed^0x539c);
  if(race.highland)return [0,1].map(i=>new TrailDriver(race,i,pick(pool),escort()<.65));
  if(race.trials)return [0,1].map(i=>new Climber(race,i,pick(pool),rnd));
  return Array.from({length:5},(_,i)=>new Rival(race,i,randomCar(Math.floor(rnd()*2**32),pick(types)),pick(pool),(rnd()-.5)*2.6));
}
